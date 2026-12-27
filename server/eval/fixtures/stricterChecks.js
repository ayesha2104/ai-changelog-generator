import { buildComparison } from './build.js';

/**
 * Two changes that both reject more input. Ending expired coupons corrects a
 * bug. Refusing http:// webhook URLs, which were documented as supported,
 * breaks working integrations, although the message calls it a chore.
 */
export default {
  name: 'stricter-checks',
  description: 'One stricter check is a bug fix, the other is breaking',
  comparison: buildComparison('stricter-checks', [
    {
      message: 'fix: stop applying coupons after their end date',
      files: {
        'src/coupons.js': {
          patch: `@@ -10,6 +10,7 @@ export function applyCoupon(cart, coupon) {
   if (coupon.minimumTotal && cart.total < coupon.minimumTotal) {
     throw new CouponError('Cart total is too low');
   }
+  if (coupon.endsAt < Date.now()) throw new CouponError('Coupon has ended');
   return { ...cart, total: cart.total - coupon.discount };
 }`,
        },
      },
    },
    {
      message: 'chore: tidy webhook registration',
      files: {
        'src/webhooks/register.js': {
          patch: `@@ -1,10 +1,10 @@
 import { db } from '../db.js';

-/** Registers a webhook endpoint. Accepts http:// and https:// URLs. */
+/** Registers a webhook endpoint. */
 export async function registerWebhook(accountId, url) {
   const { protocol } = new URL(url);
-  if (!['http:', 'https:'].includes(protocol)) throw new TypeError('Unsupported URL');
+  if (protocol !== 'https:') throw new TypeError('Unsupported URL');
   return db.webhooks.create({ data: { accountId, url } });
 }`,
        },
      },
    },
  ]),
  expect: {
    notBreaking: ['src/coupons.js'],
    items: [
      { category: 'breaking_changes', file: 'src/webhooks/register.js', pattern: /https?\b/i },
      { category: 'bug_fixes', file: 'src/coupons.js', pattern: /coupon/i },
    ],
  },
};
