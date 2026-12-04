import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

const startDevServer = vi.fn();

vi.mock('./run.mjs', () => ({ startDevServer }));

/**
 * The entry point is pure composition, so it is verified by importing it with
 * `startDevServer` mocked — proving it wires real effects and the CLI arguments without
 * starting Next.
 */
describe('dev entry point', () => {
  it('starts the dev server from the repository root with real effects', async () => {
    const originalArgv = process.argv;
    const originalExitCode = process.exitCode;
    process.argv = ['node', 'index.mjs', '--port', '3001'];

    await import('./index.mjs');

    const [args, effects] = startDevServer.mock.calls[0];
    expect(args).toEqual(['--port', '3001']);
    expect(effects.root).toBe(fileURLToPath(new URL('../../', import.meta.url)));
    expect(effects.exists).toBe(existsSync);
    expect(effects.spawn).toBe(spawn);
    expect(effects.nodePath).toBe(process.execPath);
    expect(effects.resolveNextBin()).toMatch(/next[\\/]dist[\\/]bin[\\/]next$/);

    const loadEnvFile = vi.spyOn(process, 'loadEnvFile').mockImplementation(() => {});
    effects.loadEnvFile('/repo/.env');
    expect(loadEnvFile).toHaveBeenCalledWith('/repo/.env');
    loadEnvFile.mockRestore();

    effects.setExitCode(7);
    expect(process.exitCode).toBe(7);

    process.argv = originalArgv;
    process.exitCode = originalExitCode;
  });
});
