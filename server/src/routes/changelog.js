import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../lib/errors.js';
import { runPipeline } from '../pipeline/runPipeline.js';
import { loadSampleComparison } from '../fixtures/sample.js';

// Accepts "owner/repo" or a full GitHub URL.
const Repo = z.string().trim()
  .transform((value) => value.replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/(\.git)?\/?$/, ''))
  .pipe(z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9._-]+$/, 'must look like "owner/repo"'));

// Git forbids these characters and ".." in ref names, and ".." would also be
// ambiguous inside the "base...head" syntax.
const Ref = z.string().trim().min(1).max(255)
  .refine((ref) => !/[\s~^?*[\\\u0000-\u001f\u007f]|\.\.|^-/.test(ref), 'is not a valid git ref');

const RequestSchema = z.union([
  z.strictObject({ repo: Repo, pullNumber: z.number().int().positive() }),
  z.strictObject({ repo: Repo, base: Ref, head: Ref }),
], { error: 'Send { repo, base, head } or { repo, pullNumber }.' });

const FIELD_LABELS = { repo: 'Repository', base: 'Base ref', head: 'Head ref', pullNumber: 'Pull request number' };

function parseRequest(body) {
  const result = RequestSchema.safeParse(body);
  if (result.success) return result.data;
  // Zod reports either the closest variant's issues or one list per variant.
  // In the second case, show the variant the caller was going for.
  const [first] = result.error.issues;
  const variant = body && typeof body === 'object' && 'pullNumber' in body ? 0 : 1;
  const issues = first.errors?.[variant] ?? result.error.issues;
  const details = issues.map((i) => (FIELD_LABELS[i.path[0]] ? `${FIELD_LABELS[i.path[0]]}${/^(must|is) /.test(i.message) ? ' ' : ': '}${i.message}` : i.message));
  throw new AppError(400, 'invalid_request', `${details.join('. ')}.`);
}

/** Aborts when the browser goes away, so abandoned runs stop costing money. */
function abortOnDisconnect(res) {
  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) controller.abort();
  });
  return controller.signal;
}

export function createChangelogRouter({ config, llm, github }) {
  const router = Router();

  router.post('/', async (req, res) => {
    const { repo: fullName, ...range } = parseRequest(req.body);
    llm.assertReady(); // Before spending any GitHub requests.
    const [owner, repo] = fullName.split('/');
    const signal = abortOnDisconnect(res);

    res.json(await runPipeline({
      loadComparison: () => github.fetchComparison({ owner, repo, ...range }, signal),
      attributeCommits: (files, comparison) => github.attributeCommits(files, comparison, signal),
      llm,
      config,
      signal,
    }));
  });

  // The sample never changes, so one real run is shared by every visitor and
  // a public demo cannot run up a bill. Restart the server for a fresh run.
  let sampleRun = null;
  router.post('/sample', async (req, res) => {
    const cached = sampleRun !== null;
    sampleRun ??= runPipeline({ loadComparison: loadSampleComparison, llm, config });
    try {
      res.json({ ...(await sampleRun), cached });
    } catch (error) {
      sampleRun = null; // Let the next click try again.
      throw error;
    }
  });

  return router;
}
