import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startDevServer } from './run.mjs';

// Entry point for `npm run dev` in `@devmentor/app`. Composition only — no branches.
const root = fileURLToPath(new URL('../../', import.meta.url));
const requireFromApp = createRequire(new URL('../../packages/app/package.json', import.meta.url));

startDevServer(process.argv.slice(2), {
  root,
  exists: existsSync,
  loadEnvFile: (path) => process.loadEnvFile(path),
  resolveNextBin: () => requireFromApp.resolve('next/dist/bin/next'),
  spawn,
  nodePath: process.execPath,
  setExitCode: (code) => {
    process.exitCode = code;
  },
});
