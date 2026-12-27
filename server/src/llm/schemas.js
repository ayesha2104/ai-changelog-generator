/**
 * Zod contracts for everything the model returns. Strict objects reject
 * unknown keys, so a manipulated response cannot carry extra fields through.
 */
import { z } from 'zod';

export const CATEGORIES = ['breaking_changes', 'new_features', 'bug_fixes', 'performance_and_refactors'];

export const FileSummarySchema = z.strictObject({
  technical_change: z.string().trim().min(1).max(1500),
  intent: z.string().trim().min(1).max(600),
  change_type: z.enum(['feature', 'fix', 'performance', 'refactor', 'docs', 'test', 'chore']),
  alters_public_api: z.boolean(),
  alters_schema: z.boolean(),
  is_breaking: z.boolean(),
  breaking_reason: z.string().trim().max(600).nullable(),
});

const CitationSchema = z.strictObject({
  commit_sha: z.string(),
  file_path: z.string(),
});

const ChangeItemSchema = z.strictObject({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(800),
  // An empty array passes here on purpose: the grounding step then rejects
  // that one bullet and records why, instead of failing the whole response.
  citations: z.array(CitationSchema),
});

const items = z.array(ChangeItemSchema);

export const ChangelogSchema = z.strictObject({
  breaking_changes: items,
  new_features: items,
  bug_fixes: items,
  performance_and_refactors: items,
});
