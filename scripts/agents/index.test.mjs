import { describe, expect, it, vi } from 'vitest';

const runCheck = vi.fn().mockReturnValue(0);

vi.mock('./check.mjs', () => ({ runCheck }));

/**
 * The entry point wires real Node effects into `runCheck`. It is imported with `runCheck`
 * mocked, then each effect is exercised against this repository.
 */
describe('check:agents entry point', () => {
  it('runs the check with node effects and reports the exit code', async () => {
    const original = process.exitCode;
    const { nodeEffects } = await import('./index.mjs');

    expect(runCheck).toHaveBeenCalledWith(nodeEffects);
    expect(process.exitCode).toBe(0);
    process.exitCode = original;

    expect(nodeEffects.listAgentFiles()).toContain('AGENTS.md');
    expect(nodeEffects.read('CLAUDE.md')).toContain('@AGENTS.md');
    expect(nodeEffects.read('no-such-file.md')).toBeNull();
    expect(nodeEffects.exists('package.json')).toBe(true);

    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    nodeEffects.log('hello');
    expect(log).toHaveBeenCalledWith('hello');
    log.mockRestore();
  });
});
