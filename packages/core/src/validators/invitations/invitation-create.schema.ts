import { z } from 'zod';
import { StackTags } from '../../domain/vocabularies/stack-tags';
import { emailSchema } from '../auth/fields';

/**
 * The operator's new-invitation body (E05-S01). Parsed by `POST /api/operator/invitations`
 * and again in the browser by the `/admin/invitations` form, so it imports nothing beyond
 * zod and the stack vocabulary.
 *
 * `stackTags` is a non-empty subset of the four R16 technologies, each at most once. The
 * address is validated here and normalised by the service, which owns what counts as the
 * same person.
 */
/** The four R16 technologies, for the form's choice list (browser-safe: no `db` import). */
export const INVITATION_STACK_TAG_OPTIONS = StackTags.values;

export const invitationCreateSchema = z.object({
  batchId: z.uuid('Choose the batch to invite into.'),
  email: emailSchema,
  stackTags: z
    .array(StackTags.schema)
    .min(1, 'Choose at least one technology.')
    .max(4)
    .refine((tags) => new Set(tags).size === tags.length, 'Choose each technology only once.'),
});

export type InvitationCreateBody = z.infer<typeof invitationCreateSchema>;

/** `GET /api/operator/invitations?batch=<id>`: the batch whose report is asked for. */
export const invitationReportQuerySchema = z.object({ batch: z.uuid() });
