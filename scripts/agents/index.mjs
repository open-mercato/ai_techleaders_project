import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { runCheck } from './check.mjs';

// Entry point for `npm run check:agents`. Tracked and untracked-but-not-ignored files are
// listed through git so node_modules and build output are never walked.
export const nodeEffects = {
  listAgentFiles: () =>
    execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'AGENTS.md', '**/AGENTS.md'], {
      encoding: 'utf8',
    })
      .split('\n')
      .filter(Boolean),
  read: (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null),
  exists: (path) => existsSync(path),
  log: (line) => console.log(line),
};

process.exitCode = runCheck(nodeEffects);
