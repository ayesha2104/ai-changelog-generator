import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createGithubClient } from './github/githubClient.js';
import { createLlmClient } from './llm/client.js';

let config;
try {
  config = loadConfig();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const app = createApp({
  config,
  llm: createLlmClient(config),
  github: createGithubClient(config),
});

const server = app.listen(config.PORT, (error) => {
  if (error) {
    console.error(`Could not start: ${error.message}`);
    process.exit(1);
  }
  console.log(`API listening on http://localhost:${config.PORT}`);
  console.log(`Map: ${config.MAP_MODEL}, Reduce: ${config.REDUCE_MODEL}, GitHub token: ${config.GITHUB_TOKEN ? 'yes' : 'no'}`);
  if (!config.LLM_API_KEY) console.warn('No API key yet. Add it after LLM_API_KEY= in server/.env and save the file.');
});

// Finish in-flight runs on deploys instead of cutting them off.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => process.exit(0)));
}
