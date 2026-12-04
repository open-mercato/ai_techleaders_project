export { getEnv, type AppEnv } from './config/env';
export { createLogger, type Logger } from './logger';
export {
  assertProductionSecrets,
  getContainer,
  withScope,
  withRequestScope,
  withCookieScope,
  type Cradle,
} from './container/index';
export {
  SessionService,
  SESSION_COOKIE_NAME,
  type IssuedSession,
  type SessionClaims,
  type SessionUser,
} from './services/auth/session.service';
// The OAuth `state` cookie, shared by the two halves of the GitHub flow: the start route
// mints and sets it, the callback route reads, compares and clears it.
export {
  OAUTH_STATE_COOKIE_NAME,
  OAUTH_STATE_TTL_SECONDS,
  issueOauthStateCookie,
  clearOauthStateCookie,
  readOauthStateCookie,
} from './services/auth/oauth-state';
// Email verification. `VERIFY_EMAIL_PATH` is exported for the same reason as
// `GITHUB_CALLBACK_PATH`: `core` builds the link that goes in the mail and `app` mounts the
// route it lands on, so the path is named once rather than copied into both.
export {
  EmailVerificationService,
  VERIFY_EMAIL_PATH,
  type SendVerificationLinkInput,
  type VerificationRecipient,
  type VerifiedAccount,
} from './services/auth/email-verification.service';
export { PasswordService, type PasswordWork } from './services/auth/password.service';
export {
  TokenService,
  type OpaqueTokenPair,
  type PurposeTokenClaims,
  type SignPurposeTokenInput,
  type TokenPurpose,
  type VerifyPurposeTokenInput,
} from './services/auth/token.service';
// `INVALID_CREDENTIALS_MESSAGE` is exported for the reason `RATE_LIMITED_MESSAGE` is: the
// integration scenario asserts the rendered refusal, and a hand-copied string there would
// pass while the app said something else. The other three refusal messages stay inside
// `services/auth/` — their tests import them from the module — because they reach a caller
// through the error envelope and nothing across a package boundary compares against them.
export {
  UserService,
  INVALID_CREDENTIALS_MESSAGE,
  type AuthenticateWithPasswordInput,
  type GithubIdentityInput,
  type RegisterWithPasswordInput,
  type RegistrationOutcome,
  type SignedInUser,
  type UserDto,
} from './services/auth/user.service';
export {
  BATCH_FULL_MESSAGE,
  BATCH_ZERO_CLOSED_MESSAGE,
  TEST_BATCH_RESEND_MESSAGE,
  D18_REQUIRED_PUBLISHERS,
  INVITATION_BATCH_SIZE,
  INVITATIONS_STOPPED_MESSAGE,
  InvitationService,
  INVALID_INVITATION_MESSAGE,
  type AcceptedInvitation,
  type BatchCounts,
  type BatchOverview,
  type BatchReport,
  type BatchSummary,
  type CreatedBatchInvitation,
  type CreatedInvitation,
  type InvitationReportRow,
  type InvitationState,
  type InvitationsStop,
  type OpenedBatch,
  type PublishVerdict,
  type InvitationCreateInput,
  type InvitationPublicDto,
  type InvitationViewer,
  type ResentInvitation,
} from './services/invitations/invitation.service';
export {
  MentorProfileService,
  MAX_LISTED_MENTORS,
  MAX_SLUG_ATTEMPTS,
  toOwnerDto,
  toPublicDto,
  type MentorListingDto,
  type MentorProfileOwnerDto,
  type OperatorSettingsDto,
  type OutOfBoundsMentorDto,
  type MentorProfilePublicDto,
  type MentorPricesDto,
} from './services/mentors/mentor-profile.service';
export {
  SlotService,
  type SlotOwnerBookingDto,
  type SlotOwnerDto,
  type SlotPublicDto,
} from './services/availability/slot.service';
export {
  BookingService,
  BOOKING_HOLD_MINUTES,
  FREE_CANCELLATION_HOURS,
  LEAD_TIME_MESSAGE,
  NOT_CANCELLABLE_MESSAGE,
  SESSION_STARTED_MESSAGE,
  MENTOR_NOT_BOOKABLE_MESSAGE,
  MIN_LEAD_MINUTES,
  SLOT_TAKEN_MESSAGE,
  medianOf,
  toBookingDto,
  weekStartOf,
  type BookingDto,
  type BookingMetrics,
  type CancelledBookingDto,
  type PaidSessionWeek,
  type SessionListItemDto,
} from './services/bookings/booking.service';
export {
  PaymentService,
  HOLD_EXPIRED_MESSAGE,
  NOT_PAYABLE_MESSAGE,
  checkoutReturnUrls,
  type StartedCheckout,
  type WebhookOutcome,
} from './services/payments/payment.service';
export {
  PayoutService,
  toPayoutDto,
  type PayoutDto,
  type PayoutRunSummary,
} from './services/payments/payout.service';
export {
  NOTE_ANSWER_FIRST_MESSAGE,
  NOTE_AWAITING_MESSAGE,
  NOTE_CHANGED_MESSAGE,
  NOTE_DECIDED_MESSAGE,
  NOTE_MENTOR_ONLY_MESSAGE,
  NOTE_NOTHING_TO_SEND_MESSAGE,
  SessionNoteService,
  type NoteDeclineCountDto,
  type NoteVersionDto,
  type NoteViewDto,
} from './services/notes/session-note.service';
export {
  MAX_SESSION_MESSAGES,
  SESSION_ENDED_MESSAGE,
  SESSION_FULL_MESSAGE,
  SESSION_NOT_A_PARTY_MESSAGE,
  SESSION_NOT_FOUND_MESSAGE,
  SESSION_NOT_STARTED_MESSAGE,
  TextSessionService,
  sessionWindow,
  type SessionAnswerDto,
  type SessionMessageDto,
  type SessionViewDto,
  type OperatorTranscriptDto,
  type SessionWindow,
  type SessionWindowState,
} from './services/sessions/text-session.service';
export { mentorOfferReady, mentorPagePublishable } from './services/mentors/readiness';
export {
  mentorProfileUpdateSchema,
  type MentorProfileUpdateInput,
} from './validators/mentors/mentor-profile-update.schema';
export {
  exactMajorDecimalString,
  mentorPricesUpdateSchema,
  type MentorPricesUpdateInput,
} from './validators/mentors/mentor-prices-update.schema';
export {
  slotCreateSchema,
  type SlotCreateInput,
} from './validators/availability/slot-create.schema';
export {
  bookingCreateSchema,
  type BookingCreateInput,
} from './validators/bookings/booking-create.schema';
export {
  notificationReadSchema,
  type NotificationReadInput,
} from './validators/notifications/notification-read.schema';
export {
  invitationCreateSchema,
  invitationReportQuerySchema,
  type InvitationCreateBody,
} from './validators/invitations/invitation-create.schema';
export { noteDraftSchema, type NoteDraftInput } from './validators/notes/note-draft.schema';
export {
  noteDeclineSchema,
  type NoteDeclineInput,
} from './validators/notes/note-decline.schema';
export {
  answerUpdateSchema,
  type AnswerUpdateInput,
} from './validators/sessions/answer-update.schema';
export {
  messageCreateSchema,
  type MessageCreateInput,
} from './validators/sessions/message-create.schema';
export {
  MAX_SLUG_LENGTH,
  RESERVED_SLUGS,
  slugify,
  uniqueSlug,
} from './domain/slug';
export {
  defineReadiness,
  type Readiness,
  type ReadinessItem,
  type ReadinessRequirement,
} from './domain/readiness';
// `userCreateSchema` and `UserCreateInput` are deliberately absent: `POST /api/users` is
// gone, and `UserService.create` now names its two writable fields itself rather than
// depending on a schema to strip everything else. See BACKWARD_COMPATIBILITY.md §2.
// The two shared auth bodies. Each is parsed twice — by the route through `apiHandler` and
// by `CrudForm` in the browser — which is what the `./validators/*` subpath is for: `ui`
// depends on `zod` directly so a schema can cross that boundary without `ui` importing
// `core`. Additive, unlike the removal above. The field rules they share live in
// `validators/auth/fields.ts` and are deliberately not exported: the contract is the two
// bodies, not the pieces they are built from.
export { registerSchema, type RegisterInput } from './validators/auth/register.schema';
export { loginSchema, type LoginInput } from './validators/auth/login.schema';
// The GitHub OAuth seam. The **port** is exported; the two adapters deliberately are not.
// `container.ts` is the only thing allowed to choose between them, and a module that
// cannot be imported cannot be constructed by a route that thinks it knows better.
export {
  GITHUB_CALLBACK_PATH,
  type AuthorizeUrlInput,
  type GithubIdentity,
  type GithubIdentityPort,
} from './services/auth/github-identity.port';
// The outbound-email seam, on the same terms: the **port** is exported and neither adapter
// is, so the only thing that can choose between them is `container.ts`. `MAIL_SENT_MESSAGE`
// is exported for one reader only — `waitForMail` in `tests/integration/mail.ts` matches
// captured log lines on it, and a hand-copied string there would drift into a scenario that
// waits ten seconds for mail that was sent.
export { MAIL_SENT_MESSAGE } from './services/notifications/adapters/log-mailer';
export {
  NotificationService,
  toNotificationDto,
  type NotificationDto,
} from './services/notifications/notification.service';
// The payment seam, on the same terms as the other two: the **port** is exported and
// neither adapter is, so `container.ts` is the only thing that can choose between them.
export type {
  CheckoutSession,
  CheckoutSessionRequest,
  GatewayEvent,
  PaymentGateway,
  Refund,
  RefundRequest,
} from './services/payments/payment-gateway.port';
export type { Mailer, MailMessage } from './services/notifications/mailer.port';
export { EventBus, type EventHandler, type EventId, type EventMap } from './events/index';
export { systemClock, type Clock } from './time/clock';
export { defineVocabulary, type VocabularyOption } from './domain/vocabulary';
export { StackTags, type StackTag } from './domain/vocabularies/stack-tags';
export {
  SessionLengths,
  sessionLengthMinutes,
  type SessionLength,
  type SessionLengthMinutes,
} from './domain/vocabularies/session-lengths';
export {
  parseMajorAmount,
  withinBounds,
  type Cents,
  type PriceBounds,
} from './money/money';
export {
  DISPUTE_ALREADY_OPEN_MESSAGE,
  DISPUTE_ALREADY_RESOLVED_MESSAGE,
  DISPUTE_NOT_A_PARTY_MESSAGE,
  DISPUTE_NOT_CONFIRMED_MESSAGE,
  DISPUTE_NOT_STARTED_MESSAGE,
  DisputeService,
  type DisputeDto,
  type DisputeHistoryEntryDto,
  type OperatorDisputeDetailDto,
  type OperatorDisputeSummaryDto,
} from './services/disputes/dispute.service';
export {
  disputeBookingQuerySchema,
  disputeCreateSchema,
  MAX_DISPUTE_TEXT_LENGTH,
  type DisputeCreateInput,
} from './validators/disputes/dispute-create.schema';
export {
  DISPUTE_OUTCOME_VALUES,
  disputeResolveSchema,
  type DisputeResolveInput,
} from './validators/disputes/dispute-resolve.schema';
export {
  PlatformSettingsService,
  PLATFORM_SETTINGS_UNAVAILABLE_MESSAGE,
  type FeeSplit,
  type PlatformSettings,
  type PlatformSettingsDetails,
} from './services/operator/platform-settings.service';
export {
  platformSettingsUpdateSchema,
  type PlatformSettingsUpdateInput,
} from './validators/operator/platform-settings-update.schema';

// Reusable HTTP layer (typed errors, route wrappers, auth guards).
export * from './http/index';

// Convenience re-export so the app can report DB health without importing `db`.
export { checkDbConnection } from '@devmentor/db';
