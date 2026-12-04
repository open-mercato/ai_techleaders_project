import { join } from 'node:path';

/**
 * Start `next dev` for `@devmentor/app` with the repository-root `.env` loaded.
 *
 * Next reads env files only from its own project directory, `packages/app`, so on its own
 * it never sees the root `.env` that `npm run setup` writes — `SESSION_SECRET`,
 * `OPERATOR_EMAILS` and a non-default `DB_PORT` were silently ignored (lesson
 * 2026-11-05). `node --env-file` cannot fix that: Next re-spawns itself and forwards
 * execArgv through `NODE_OPTIONS`, where Node rejects `--env-file`. Loading the file into
 * this process and starting Next as a child, which inherits the environment, works.
 *
 * `process.loadEnvFile` uses Node's own parser — the JSON in `PLATFORM_PRICE_BOUNDS`
 * survives — and never overrides a variable already set in the environment. Only the dev
 * server does this: `npm run start` and the integration harness keep their own
 * environment, so a developer's `.env` cannot leak into a test run.
 *
 * @typedef {object} DevEffects
 * @property {string} root repository root
 * @property {(path: string) => boolean} exists
 * @property {(path: string) => void} loadEnvFile
 * @property {() => string} resolveNextBin absolute path to `next/dist/bin/next`
 * @property {(command: string, args: string[], options: {cwd: string, stdio: 'inherit'}) => {on: (event: 'exit', listener: (code: number|null, signal: string|null) => void) => void}} spawn
 * @property {string} nodePath the running Node executable
 * @property {(code: number) => void} setExitCode
 */

/**
 * @param {string[]} args extra CLI arguments for `next dev`, e.g. `--port 3001`
 * @param {DevEffects} effects
 * @returns {{envLoaded: boolean}}
 */
export function startDevServer(args, effects) {
  const envPath = join(effects.root, '.env');
  const envLoaded = effects.exists(envPath);

  if (envLoaded) {
    effects.loadEnvFile(envPath);
  }

  const child = effects.spawn(effects.nodePath, [effects.resolveNextBin(), 'dev', ...args], {
    cwd: join(effects.root, 'packages/app'),
    stdio: 'inherit',
  });

  // A signal-killed child (Ctrl+C) has no exit code; report it as a failure so a script
  // chaining on `npm run dev` does not mistake an interrupted server for a clean exit.
  child.on('exit', (code, signal) => {
    effects.setExitCode(code ?? (signal === null ? 0 : 1));
  });

  return { envLoaded };
}
