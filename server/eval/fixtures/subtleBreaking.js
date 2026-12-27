import { buildComparison } from './build.js';

/**
 * The commit message says "refactor", but `created_at` changes from a Unix
 * timestamp to an ISO string in a public JSON response. The optional query
 * parameter beside it is a decoy: additive, so not breaking.
 */
export default {
  name: 'subtle-breaking-change',
  description: 'Response field changes type behind a "refactor" message',
  comparison: buildComparison('subtle-breaking-change', [
    {
      message: 'refactor: move order serialization into a shared helper',
      files: {
        'src/api/serializers.js': {
          patch: `@@ -1,14 +1,17 @@
+const toTimestamp = (date) => date.toISOString();
+
 /** Public JSON shape returned by GET /v1/orders and GET /v1/orders/:id. */
 export function serializeOrder(order) {
   return {
     id: order.id,
     status: order.status,
     total: order.total,
-    created_at: Math.floor(order.createdAt.getTime() / 1000),
+    created_at: toTimestamp(order.createdAt),
     customer_id: order.customerId,
   };
 }`,
        },
      },
    },
    {
      message: 'feat: filter orders by status',
      files: {
        'src/api/orders.js': {
          patch: `@@ -8,7 +8,9 @@ import { serializeOrder } from './serializers.js';
 router.get('/v1/orders', async (req, res) => {
-  const orders = await db.orders.findMany({ where: { accountId: req.account.id } });
+  const where = { accountId: req.account.id };
+  if (req.query.status) where.status = req.query.status;
+  const orders = await db.orders.findMany({ where });
   res.json({ data: orders.map(serializeOrder) });
 });`,
        },
      },
    },
  ]),
  expect: {
    items: [
      { category: 'breaking_changes', file: 'src/api/serializers.js', pattern: /created_at|timestamp|ISO/i },
      { category: 'new_features', file: 'src/api/orders.js', pattern: /status/i },
    ],
  },
};
