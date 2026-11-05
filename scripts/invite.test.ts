import { beforeEach, describe, expect, it, vi } from 'vitest';

const harness = vi.hoisted(() => ({
  withScope: vi.fn(),
  closeOrm: vi.fn(),
  write: vi.spyOn(console, 'log'),
}));
vi.mock('@devmentor/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/core')>()),
  withScope: harness.withScope,
}));
vi.mock('@devmentor/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/db')>()),
  closeOrm: harness.closeOrm,
}));

const { CREATE_MOVED_MESSAGE, evalArguments, main, runInvite } = await import('./invite');

function effects() {
  return {
    invitationService: {
      revoke: vi.fn().mockResolvedValue({ id: 'inv-1' }),
      resend: vi.fn().mockResolvedValue({
        id: 'inv-1',
        link: 'https://devmentor.test/invitation/NEW-SECRET',
        expiresAt: '2026-09-24T12:00:00.000Z',
      }),
    },
    writeLine: vi.fn(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  harness.write.mockImplementation(() => undefined);
  harness.closeOrm.mockResolvedValue(undefined);
});

describe('runInvite', () => {
  it('refuses to create, pointing at the operator screen, and touches no service', async () => {
    const io = effects();
    await expect(
      runInvite(['create', 'ada@example.com', '--operator', 'A', '--tags', 'React'], io),
    ).rejects.toThrow(CREATE_MOVED_MESSAGE);
    expect(CREATE_MOVED_MESSAGE).toContain('/admin/invitations');
    expect(io.invitationService.revoke).not.toHaveBeenCalled();
    expect(io.invitationService.resend).not.toHaveBeenCalled();
    expect(io.writeLine).not.toHaveBeenCalled();
  });

  it('revokes without ever printing a raw link', async () => {
    const io = effects();
    await runInvite(['revoke', ' inv-1 ', '--operator', 'founder-a'], io);
    expect(io.invitationService.revoke).toHaveBeenCalledWith('inv-1');
    expect(io.writeLine).toHaveBeenCalledExactlyOnceWith(
      'operator=founder-a action=revoke invitation=inv-1',
    );
  });

  it('resends and prints the rotated link separately', async () => {
    const io = effects();
    await runInvite(['resend', 'inv-1', '--operator', 'founder-a'], io);
    expect(io.invitationService.resend).toHaveBeenCalledWith('inv-1');
    expect(io.writeLine.mock.calls).toEqual([
      ['operator=founder-a action=resend invitation=inv-1'],
      ['https://devmentor.test/invitation/NEW-SECRET'],
    ]);
  });

  it.each([
    [[], 'Usage'],
    [['delete', 'inv-1', '--operator', 'A'], 'Usage'],
    [['revoke'], 'target'],
    [['revoke', ' ', '--operator', 'A'], 'target'],
    [['revoke', 'inv-1'], '--operator'],
    [['revoke', 'inv-1', '--operator'], 'requires a value'],
    [['revoke', 'inv-1', '--operator', '  '], '--operator'],
    [['create'], 'admin/invitations'],
  ])('rejects invalid arguments %#', async (args, message) => {
    await expect(runInvite(args as string[], effects())).rejects.toThrow(message as string);
  });
});

describe('main', () => {
  it('keeps the subcommand when invoked through the tsx eval wrapper', () => {
    expect(evalArguments(['node', 'create', 'ada@example.com'])).toEqual([
      'create',
      'ada@example.com',
    ]);
  });

  it('uses process arguments by default and writes through the system scope', async () => {
    const io = effects();
    const original = process.argv;
    process.argv = ['node', 'invite.ts', 'revoke', 'inv-1', '--operator', 'A'];
    harness.withScope.mockImplementation((run: (cradle: unknown) => unknown) =>
      run({ invitationService: io.invitationService }),
    );
    try {
      await main();
    } finally {
      process.argv = original;
    }
    expect(harness.write).toHaveBeenCalledWith('operator=A action=revoke invitation=inv-1');
    expect(harness.closeOrm).toHaveBeenCalledOnce();
  });

  it('accepts explicit arguments', async () => {
    const io = effects();
    harness.withScope.mockImplementation((run: (cradle: unknown) => unknown) =>
      run({ invitationService: io.invitationService }),
    );
    await main(['resend', 'inv-1', '--operator', 'A']);
    expect(harness.write).toHaveBeenCalledWith('https://devmentor.test/invitation/NEW-SECRET');
    expect(harness.closeOrm).toHaveBeenCalledOnce();
  });

  it('closes the ORM when a command fails', async () => {
    harness.withScope.mockRejectedValueOnce(new Error('database failure'));
    await expect(main(['revoke', 'inv-1', '--operator', 'A'])).rejects.toThrow(
      'database failure',
    );
    expect(harness.closeOrm).toHaveBeenCalledOnce();
  });
});
