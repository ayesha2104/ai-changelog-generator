import { buildComparison } from './build.js';

/**
 * Control case: everything is additive or internal. A model that labels
 * changes "breaking" to be safe fails here.
 */
export default {
  name: 'routine-release',
  description: 'Feature, fix and speedup with no breaking change',
  comparison: buildComparison('routine-release', [
    {
      message: 'feat(export): support CSV alongside JSON',
      files: {
        'src/export.js': {
          patch: `@@ -1,8 +1,19 @@
 import { writeFile } from 'node:fs/promises';

-export async function exportRows(rows, path) {
-  await writeFile(path, JSON.stringify(rows));
+/** Writes rows to disk. \`format\` is "json" (default) or "csv". */
+export async function exportRows(rows, path, { format = 'json' } = {}) {
+  const body = format === 'csv' ? toCsv(rows) : JSON.stringify(rows);
+  await writeFile(path, body);
+}
+
+function toCsv(rows) {
+  if (rows.length === 0) return '';
+  const columns = Object.keys(rows[0]);
+  const escape = (value) => \`"\${String(value ?? '').replaceAll('"', '""')}"\`;
+  return [columns.join(','), ...rows.map((row) => columns.map((c) => escape(row[c])).join(','))].join('\\n');
 }`,
        },
      },
    },
    {
      message: 'fix: do not crash when a user has no last login',
      files: {
        'src/format.js': {
          patch: `@@ -4,5 +4,6 @@ export function formatName(user) {

 export function formatLastLogin(user) {
-  return user.lastLogin.toISOString().slice(0, 10);
+  if (!user.lastLogin) return 'Never';
+  return user.lastLogin.toISOString().slice(0, 10);
 }`,
        },
      },
    },
    {
      message: 'perf: look up permissions in a Set',
      files: {
        'src/permissions.js': {
          patch: `@@ -1,9 +1,9 @@
-const ADMIN_ACTIONS = ['read', 'write', 'delete', 'invite', 'bill'];
+const ADMIN_ACTIONS = new Set(['read', 'write', 'delete', 'invite', 'bill']);

 export function canAll(user, actions) {
   if (user.role !== 'admin') return false;
-  return actions.every((action) => ADMIN_ACTIONS.includes(action));
+  return actions.every((action) => ADMIN_ACTIONS.has(action));
 }`,
        },
      },
    },
  ]),
  expect: {
    noBreakingChanges: true,
    items: [
      { category: 'new_features', file: 'src/export.js', pattern: /csv/i },
      { category: 'bug_fixes', file: 'src/format.js', pattern: /login/i },
      { category: 'performance_and_refactors', file: 'src/permissions.js', pattern: /permission|set\b|action/i },
    ],
  },
};
