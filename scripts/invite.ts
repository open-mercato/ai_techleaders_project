import { withScope, type InvitationService } from '@devmentor/core';
import { closeOrm } from '@devmentor/db';

type InviteService = Pick<InvitationService, 'revoke' | 'resend'>;

export interface InviteEffects {
  invitationService: InviteService;
  writeLine(value: string): void;
}

type ParsedCommand = { action: 'revoke' | 'resend'; target: string; operator: string };

const USAGE = 'Usage: npm run invite -- <revoke|resend> <invitation-id> --operator <label>';

/**
 * Why `create` is gone (E05-S01, Q3 of `.ai/specs/2026-10-06-operator.md`): an invitation now
 * belongs to a batch of 20, and the batch cap and the D18 stop rule live in
 * `InvitationService.createInBatch`, which only an operator session can call. A script that
 * created invitations would be the one path around both, so it refuses and says where
 * creation lives. `revoke` and `resend` threaten neither rule and keep working here until
 * their UI lands.
 */
export const CREATE_MOVED_MESSAGE =
  'Invitations are now created on /admin/invitations (batches of 20, with the D18 stop rule). ' +
  'This script only revokes and resends.';

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new Error(`${name} requires a value. ${USAGE}`);
  }
  return value.trim();
}

function parseCommand(args: string[]): ParsedCommand {
  const [action, target] = args;
  if (action === 'create') {
    throw new Error(CREATE_MOVED_MESSAGE);
  }
  if (action !== 'revoke' && action !== 'resend') {
    throw new Error(USAGE);
  }
  if (target === undefined || target.trim() === '') {
    throw new Error(`A target is required. ${USAGE}`);
  }
  const operator = option(args, '--operator');
  if (!operator) {
    throw new Error(`--operator is required for the shared audit note. ${USAGE}`);
  }
  return { action, target: target.trim(), operator };
}

export async function runInvite(args: string[], effects: InviteEffects): Promise<void> {
  const command = parseCommand(args);
  if (command.action === 'revoke') {
    const result = await effects.invitationService.revoke(command.target);
    effects.writeLine(
      `operator=${command.operator} action=revoke invitation=${result.id}`,
    );
    return;
  }

  const result = await effects.invitationService.resend(command.target);
  effects.writeLine(`operator=${command.operator} action=resend invitation=${result.id}`);
  effects.writeLine(result.link);
}

/**
 * `tsx -e` has no script filename in `process.argv`: its first user argument is at
 * index 1. Keep that wrapper-specific shift explicit so `npm run invite -- revoke …`
 * does not silently discard the subcommand.
 */
export function evalArguments(argv: readonly string[]): string[] {
  return argv.slice(1);
}

export async function main(args = process.argv.slice(2)): Promise<void> {
  try {
    await withScope(({ invitationService }) =>
      runInvite(args, {
        invitationService,
        writeLine: (value) => console.log(value),
      }),
    );
  } finally {
    await closeOrm();
  }
}
