import { User } from './auth/user.entity';
import { AuthRateLimit } from './auth/rate-limit.entity';
import { Slot } from './availability/slot.entity';
import { Booking } from './bookings/booking.entity';
import { ProcessedWebhookEvent } from './payments/processed-webhook-event.entity';
import { Notification } from './notifications/notification.entity';
import { SessionNote } from './notes/session-note.entity';
import { SessionMessage } from './sessions/session-message.entity';
import { Payout } from './payments/payout.entity';
import { Invitation } from './invitations/invitation.entity';
import { InvitationBatch } from './invitations/invitation-batch.entity';
import { MentorProfile } from './mentors/mentor-profile.entity';
import { Dispute } from './disputes/dispute.entity';
import { PlatformSettings } from './operator/platform-settings.entity';

export { User, type IUser } from './auth/user.entity';
export { AuthRateLimit, type IAuthRateLimit } from './auth/rate-limit.entity';
export { Slot, type ISlot } from './availability/slot.entity';
export { Booking, MAX_ANSWER_LENGTH, type IBooking } from './bookings/booking.entity';
export {
  ACTIVE_BOOKING_STATUSES,
  BOOKING_STATUSES,
  PAYMENT_ISSUES,
  REFUND_STATUSES,
  type ActiveBookingStatus,
  type BookingStatus,
  type PaymentIssue,
  type RefundStatus,
} from './bookings/booking-status';
export {
  ProcessedWebhookEvent,
  type IProcessedWebhookEvent,
} from './payments/processed-webhook-event.entity';
export { Notification, type INotification } from './notifications/notification.entity';
export {
  MAX_MESSAGE_LENGTH,
  SessionMessage,
  type ISessionMessage,
} from './sessions/session-message.entity';
export {
  MAX_NOTE_LENGTH,
  SessionNote,
  type ISessionNote,
} from './notes/session-note.entity';
export {
  LIVE_NOTE_STATUSES,
  NOTE_STATUSES,
  type LiveNoteStatus,
  type NoteStatus,
} from './notes/session-note-status';
export { Payout, type IPayout } from './payments/payout.entity';
export {
  PAYOUT_HELD_REASONS,
  PAYOUT_STATUSES,
  type PayoutHeldReason,
  type PayoutStatus,
} from './payments/payout-status';
export {
  NOTIFICATION_KINDS,
  type NotificationKind,
} from './notifications/notification-kind';
export { ROLES, type Role } from './auth/roles';
export { Invitation, type IInvitation } from './invitations/invitation.entity';
export {
  InvitationBatch,
  type IInvitationBatch,
} from './invitations/invitation-batch.entity';
export { MentorProfile, type IMentorProfile } from './mentors/mentor-profile.entity';
export {
  DISPUTE_OUTCOMES,
  DISPUTE_STATUSES,
  Dispute,
  type DisputeOutcome,
  type DisputeStatus,
  type IDispute,
} from './disputes/dispute.entity';
export {
  PLATFORM_SETTINGS_ID,
  PlatformSettings,
  type IPlatformSettings,
} from './operator/platform-settings.entity';
export { baseProperties } from './base.entity';

/** Every entity the ORM should discover. Keep this in sync when adding entities. */
export const entities = [
  User,
  AuthRateLimit,
  MentorProfile,
  InvitationBatch,
  Invitation,
  Slot,
  Booking,
  ProcessedWebhookEvent,
  Notification,
  Payout,
  SessionMessage,
  SessionNote,
  Dispute,
  PlatformSettings,
];
