import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { startDevServer } from './run.mjs';

/** Fake effects; `spawn` returns a child whose `exit` listener the test can fire. */
function fakeEffects(overrides = {}) {
  /** @type {(code: number|null, signal: string|null) => void} */
  let onExit = () => {};
  const effects = {
    root: '/repo',
    exists: vi.fn().mockReturnValue(true),
    loadEnvFile: vi.fn(),
    resolveNextBin: vi.fn().mockReturnValue('/repo/node_modules/next/dist/bin/next'),
    spawn: vi.fn(() => ({
      on: (_event, listener) => {
        onExit = listener;
      },
    })),
    nodePath: '/usr/bin/node',
    setExitCode: vi.fn(),
    ...overrides,
  };
  return { effects, exit: (code, signal) => onExit(code, signal) };
}

describe('startDevServer', () => {
  it('loads the root .env, then starts next dev in packages/app with the given args', () => {
    const { effects } = fakeEffects();

    const result = startDevServer(['--port', '3001'], effects);

    expect(result).toEqual({ envLoaded: true });
    expect(effects.loadEnvFile).toHaveBeenCalledWith(join('/repo', '.env'));
    expect(effects.spawn).toHaveBeenCalledWith(
      '/usr/bin/node',
      ['/repo/node_modules/next/dist/bin/next', 'dev', '--port', '3001'],
      { cwd: join('/repo', 'packages/app'), stdio: 'inherit' },
    );
    expect(effects.loadEnvFile.mock.invocationCallOrder[0]).toBeLessThan(
      effects.spawn.mock.invocationCallOrder[0],
    );
  });

  it('still starts the server when there is no root .env', () => {
    const { effects } = fakeEffects({ exists: vi.fn().mockReturnValue(false) });

    const result = startDevServer([], effects);

    expect(result).toEqual({ envLoaded: false });
    expect(effects.loadEnvFile).not.toHaveBeenCalled();
    expect(effects.spawn).toHaveBeenCalledOnce();
  });

  it('passes the child exit code through', () => {
    const { effects, exit } = fakeEffects();
    startDevServer([], effects);

    exit(3, null);

    expect(effects.setExitCode).toHaveBeenCalledWith(3);
  });

  it('reports a clean exit as zero', () => {
    const { effects, exit } = fakeEffects();
    startDevServer([], effects);

    exit(null, null);

    expect(effects.setExitCode).toHaveBeenCalledWith(0);
  });

  it('reports a signal-killed child as a failure', () => {
    const { effects, exit } = fakeEffects();
    startDevServer([], effects);

    exit(null, 'SIGINT');

    expect(effects.setExitCode).toHaveBeenCalledWith(1);
  });
});
