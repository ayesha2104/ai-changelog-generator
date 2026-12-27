# AI Changelog Generator

Turns the diff between two git refs, or a pull request, into release notes. Every line cites the commits and files
behind it, and lines whose evidence cannot be verified are rejected.

![The dashboard showing a sample release. A breaking change is listed first, with the diff that proves it open below.](docs/dashboard.png)

*The built-in sample, generated with DeepSeek. The commit message says "refactor", but the diff shows a breaking change.*

## Run it

Needs Node 22.12 or newer.

```sh
npm run setup                         # installs everything
cp server/.env.example server/.env    # then paste your key after LLM_API_KEY=
npm run dev                           # starts the API and the UI
```

Open http://localhost:5173. The server restarts by itself when `.env` changes.

No API key yet? Use `npm run dev:mock`. It returns canned replies, so
only the sample shows a changelog.

`GITHUB_TOKEN` is optional for public repos, but anonymous GitHub access is limited to 60 requests an hour, and a run
uses about one request per analyzed file.

## How it works

```
GitHub compare -> filter noise -> attribute commits -> Map (per file) -> Reduce -> verify citations -> UI
```

| Step | File in `server/src` | What it does |
| --- | --- | --- |
| Ingest | `github/githubClient.js` | Loads commits and files, and finds which commits touched each file |
| Filter | `pipeline/diffParser.js` | Drops lockfiles, assets, generated code and whitespace-only hunks. Shortens long diffs but keeps signatures |
| Map | `pipeline/mapSummarizer.js` | Summarizes each file with a fast model, 5 at a time |
| Reduce | `pipeline/reduceChangelog.js` | Writes the categorized changelog and verifies every citation |
| Telemetry | `pipeline/telemetry.js` | Tokens, cost and latency per phase |

### Design decisions

- **Citations are checked in code.** A citation counts only if the commit is in the range, the file was analyzed, and
  that commit touched that file. This proves the evidence exists. It does not prove the sentence describes it
  correctly, which is what the evals measure.
- **Schemas are enforced on the server.** DeepSeek has JSON mode but no `json_schema` output, so replies are validated
  with Zod, and errors go back to the model for up to three attempts.
- **Prompt injection is handled in layers.** The model has no tools, untrusted text is wrapped in tags it cannot
  close, output must match a strict schema, and model-written links are made inert. A heuristic scan also reports
  suspicious text, but nothing depends on it.
- **Missed breaks are surfaced.** If Map flags a breaking change that Reduce leaves out, the run shows a warning.

### Known limits

- GitHub lists at most 300 files per comparison and omits very large diffs. Skipped files are always reported.
- Runs analyze up to `MAX_FILES` files (120 by default), with source files ahead of tests and docs.
- Cost uses the prices in `server/src/llm/pricing.js`. Chinese public holidays are billed off-peak but not modeled, so
  cost reads high on those days.

## Test and evaluate

```sh
npm test --prefix server                  # no key needed
npm run eval --prefix server              # calls the real model
npm run eval --prefix server -- --runs 5  # repeat, because models vary
```

The eval runs four fixtures with known answers: a routine release, a breaking change hidden behind a "refactor"
message, a prompt injection in a commit message, and two stricter checks of which only one is breaking. It exits 1 if any check fails, so it can gate prompt changes in CI.

## Change models

Set `LLM_BASE_URL`, `LLM_API_KEY`, `MAP_MODEL` and `REDUCE_MODEL` in `server/.env`. The provider must support the OpenAI
chat completions format, JSON mode and `reasoning_effort`. Add the model to `pricing.js` to see its cost.

## Deploy

Express serves the UI once it is built, so one Node service is enough:

```sh
npm run build --prefix client
npm start --prefix server
```

Behind a proxy, set `TRUST_PROXY_HOPS=1` so rate limits apply per visitor. The sample result is cached, so repeat clicks
on a public demo cost nothing.
