import {
  Booking,
  LockMode,
  SessionNote,
  UniqueConstraintViolationException,
  type EntityManager,
  type ISessionNote,
  type NoteStatus,
} from '@devmentor/db';
import { requireRole, type Session } from '../../http/auth';
import { ConflictError, ForbiddenError, UnauthorizedError } from '../../http/errors';
import type { EventBus } from '../../events/event-bus';
import type { Clock } from '../../time/clock';
import type { NoteDeclineInput } from '../../validators/notes/note-decline.schema';
import type { NoteDraftInput } from '../../validators/notes/note-draft.schema';
import type { TextSessionService } from '../sessions/text-session.service';

export const NOTE_MENTOR_ONLY_MESSAGE = "Only this session's mentor can write the note.";
export const NOTE_MENTEE_ONLY_MESSAGE = "Only this session's mentee can decide on the note.";
export const NOTE_ANSWER_FIRST_MESSAGE = 'The written answer comes first.';
export const NOTE_AWAITING_MESSAGE =
  "This note is waiting for the mentee's decision, so it can no longer be changed.";
export const NOTE_DECIDED_MESSAGE = 'This note has been approved, so it can no longer be changed.';
export const NOTE_NOT_AWAITING_MESSAGE = 'There is no note waiting for your decision.';
export const NOTE_NOTHING_TO_SEND_MESSAGE = 'There is no draft to send.';
export const NOTE_CHANGED_MESSAGE =
  'The note changed while you were working on it. Reload to see where it stands.';

/** The constraints that make "one live version per session" the database's decision. */
const NOTE_RACE_CONSTRAINTS = [
  'session_notes_live_booking_unique',
  'session_notes_booking_version_unique',
];

/** One version of the note, as a party may read it. */
export interface NoteVersionDto {
  id: string;
  version: number;
  body: string;
  status: NoteStatus;
  declineComment: string | null;
  sentAt: string | null;
  decidedAt: string | null;
  /** When the version was last saved; what the history shows for a draft that was never sent. */
  updatedAt: string;
}

/**
 * The note as one party sees it (#28): one DTO for both, **scoped by who is asking**.
 *
 * `current` is the newest version the caller may see, and `history` is every version they may
 * see, newest first (so it includes `current`). A `draft` the mentor has not sent is excluded
 * from both for the mentee, who therefore sees "nothing awaits you" rather than a 403 — R12
 * gives the mentee a decision on a *sent* note, and an unsent draft is the mentor working.
 */
export interface NoteViewDto {
  current: NoteVersionDto | null;
  history: NoteVersionDto[];
  declineCount: number;
  canDraft: boolean;
  viewerRole: 'mentee' | 'mentor';
}

/**
 * One session whose note has been declined at least once, as the **operator** may read it.
 *
 * **Numbers and names only, by construction**: there is no field here that could carry a note
 * body or a decline comment, and the query behind it never selects them. D20's co-editing signal
 * is "declined more than once in a row", so the count is the whole disclosure (R02, Q5).
 */
export interface NoteDeclineCountDto {
  bookingId: string;
  mentorName: string;
  menteeName: string;
  startsAt: string;
  declineCount: number;
}

function toVersionDto(note: ISessionNote): NoteVersionDto {
  return {
    id: note.id,
    version: note.version,
    body: note.body,
    status: note.status,
    declineComment: note.declineComment ?? null,
    sentAt: note.sentAt?.toISOString() ?? null,
    decidedAt: note.decidedAt?.toISOString() ?? null,
    updatedAt: note.updatedAt.toISOString(),
  };
}

function isRace(error: unknown): boolean {
  if (!(error instanceof UniqueConstraintViolationException)) return false;
  const constraint = (error as { constraint?: unknown }).constraint;
  return typeof constraint === 'string' && NOTE_RACE_CONSTRAINTS.includes(constraint);
}

/**
 * The private note a mentor drafts about a session, and the mentee decides on (R12).
 *
 * **The party check is not re-implemented here.** `TextSessionService.party()` is the one
 * place that decides who may read a private exchange, so every entry point resolves the
 * booking through it: an operator or a third user is refused exactly as they are on the
 * transcript, with the session's own wording and no hint of whether a note exists.
 *
 * Every write re-reads the newest version **inside** a transaction under a row lock, and the
 * partial unique indexes on `session_notes` are the backstop for the case there is no row to
 * lock yet — so a tab left open across a transition is told what actually happened (409)
 * instead of overwriting it.
 *
 * Note text is never logged and never put in an event: the only things this service hands
 * outward are the DTOs below, to a party, and the ids in `notes.note.sent`.
 */
export class SessionNoteService {
  private readonly em: EntityManager;
  private readonly clock: Clock;
  private readonly eventBus: EventBus;
  private readonly textSessions: TextSessionService;
  private readonly session: Promise<Session | null>;

  constructor({
    em,
    clock,
    eventBus,
    textSessionService,
    session,
  }: {
    em: EntityManager;
    clock: Clock;
    eventBus: EventBus;
    textSessionService: TextSessionService;
    session: Promise<Session | null>;
  }) {
    this.session = session;
    this.em = em;
    this.clock = clock;
    this.eventBus = eventBus;
    this.textSessions = textSessionService;
  }

  /** The booking's mentee, who is the only party a note's decision belongs to (R12). */
  private async menteeParty(bookingId: string) {
    const { session, booking } = await this.textSessions.party(bookingId);
    if (session.userId !== booking.mentee.id) {
      throw new ForbiddenError(NOTE_MENTEE_ONLY_MESSAGE);
    }
    return booking;
  }

  /** The booking's mentor, or the session's own refusal. */
  private async mentorParty(bookingId: string) {
    const { session, booking } = await this.textSessions.party(bookingId);
    if (session.userId !== booking.mentorProfile.user.id) {
      throw new ForbiddenError(NOTE_MENTOR_ONLY_MESSAGE);
    }
    return booking;
  }

  async getForParty(bookingId: string): Promise<NoteViewDto> {
    const { session, booking } = await this.textSessions.party(bookingId);
    const isMentor = session.userId === booking.mentorProfile.user.id;
    const versions = await this.em.find(
      SessionNote,
      isMentor ? { booking: booking.id } : { booking: booking.id, status: { $ne: 'draft' } },
      { orderBy: { version: 'desc' } },
    );
    const latest = versions[0];
    return {
      current: latest === undefined ? null : toVersionDto(latest),
      history: versions.map(toVersionDto),
      declineCount: versions.filter((version) => version.status === 'declined').length,
      canDraft:
        isMentor
        && booking.writtenAnswerAt != null
        && (latest === undefined || latest.status === 'draft' || latest.status === 'declined'),
      viewerRole: isMentor ? 'mentor' : 'mentee',
    };
  }

  /**
   * Write — or rewrite — the draft. Only the booking's mentor may, only once the written
   * answer exists (D05 orders them: the note is written *about* the answer), and never while a
   * version awaits the mentee or once one is approved.
   *
   * After a decline this is the **redraft**: a new row at `version + 1`, because the refused
   * text stays attached to its comment (R12) rather than being edited into something else.
   */
  async saveDraft(bookingId: string, input: NoteDraftInput): Promise<NoteVersionDto> {
    const booking = await this.mentorParty(bookingId);
    if (booking.writtenAnswerAt == null) throw new ConflictError(NOTE_ANSWER_FIRST_MESSAGE);
    try {
      return await this.em.transactional(async (tx) => {
        const latest = await tx.findOne(
          SessionNote,
          { booking: booking.id },
          { orderBy: { version: 'desc' }, lockMode: LockMode.PESSIMISTIC_WRITE },
        );
        if (latest === null || latest.status === 'declined') {
          const created = tx.create(SessionNote, {
            booking: tx.getReference(Booking, booking.id),
            version: (latest?.version ?? 0) + 1,
            body: input.body,
            status: 'draft',
          });
          tx.persist(created);
          await tx.flush();
          return toVersionDto(created);
        }
        if (latest.status === 'awaiting_approval') throw new ConflictError(NOTE_AWAITING_MESSAGE);
        if (latest.status === 'approved') throw new ConflictError(NOTE_DECIDED_MESSAGE);
        latest.body = input.body;
        await tx.flush();
        return toVersionDto(latest);
      });
    } catch (error) {
      if (isRace(error)) throw new ConflictError(NOTE_CHANGED_MESSAGE);
      throw error;
    }
  }

  /** `draft` → `awaiting_approval`, stamping `sentAt`. Read-only for both from here (Q4). */
  async sendForApproval(bookingId: string): Promise<NoteVersionDto> {
    const booking = await this.mentorParty(bookingId);
    const now = this.clock.now();
    const sent = await this.em.transactional(async (tx) => {
      const latest = await tx.findOne(
        SessionNote,
        { booking: booking.id },
        { orderBy: { version: 'desc' }, lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if (latest === null || latest.status !== 'draft') {
        throw new ConflictError(NOTE_NOTHING_TO_SEND_MESSAGE);
      }
      latest.status = 'awaiting_approval';
      latest.sentAt = now;
      await tx.flush();
      return toVersionDto(latest);
    });
    // After the commit: an event for a transition that was rolled back would tell the mentee a
    // decision is waiting on a note they cannot see. Ids and a version only, never the text.
    await this.eventBus.emit('notes.note.sent', {
      bookingId: booking.id,
      noteId: sent.id,
      version: sent.version,
    });
    return sent;
  }

  /**
   * Re-read the newest version under a row lock and make sure it is the one the mentee may
   * decide on. Shared by approve and decline so both refuse in exactly the same words.
   */
  private async awaitingDecision(tx: EntityManager, bookingId: string): Promise<ISessionNote> {
    const latest = await tx.findOne(
      SessionNote,
      { booking: bookingId },
      { orderBy: { version: 'desc' }, lockMode: LockMode.PESSIMISTIC_WRITE },
    );
    if (latest === null || latest.status !== 'awaiting_approval') {
      throw new ConflictError(NOTE_NOT_AWAITING_MESSAGE);
    }
    return latest;
  }

  /**
   * `awaiting_approval` → `approved`, by the booking's mentee only. Terminal: the partial unique
   * index allows one approved note per session for ever, and there is no way back (edge case 13),
   * which is why the panel confirms before it calls this.
   */
  async approve(bookingId: string): Promise<NoteVersionDto> {
    const booking = await this.menteeParty(bookingId);
    const now = this.clock.now();
    const approved = await this.em.transactional(async (tx) => {
      const latest = await this.awaitingDecision(tx, booking.id);
      latest.status = 'approved';
      latest.decidedAt = now;
      await tx.flush();
      return toVersionDto(latest);
    });
    // After the commit, ids and a version only: the mentor is told a decision was made, and the
    // text stays behind the party check.
    await this.eventBus.emit('notes.note.approved', {
      bookingId: booking.id,
      noteId: approved.id,
      version: approved.version,
    });
    return approved;
  }

  /**
   * `awaiting_approval` → `declined` with the mentee's mandatory comment (R12). The comment
   * stays attached to the version it refused, and the mentor's redraft is a new one.
   *
   * `declineCount` is read inside the same transaction and travels on the event: D20's revisit
   * trigger is "more than once in a row", so a subscriber must not have to go and count.
   */
  async decline(bookingId: string, input: NoteDeclineInput): Promise<NoteVersionDto> {
    const booking = await this.menteeParty(bookingId);
    const now = this.clock.now();
    const { declined, declineCount } = await this.em.transactional(async (tx) => {
      const latest = await this.awaitingDecision(tx, booking.id);
      latest.status = 'declined';
      latest.declineComment = input.comment;
      latest.decidedAt = now;
      await tx.flush();
      return {
        declined: toVersionDto(latest),
        declineCount: await tx.count(SessionNote, { booking: booking.id, status: 'declined' }),
      };
    });
    await this.eventBus.emit('notes.note.declined', {
      bookingId: booking.id,
      noteId: declined.id,
      version: declined.version,
      declineCount,
    });
    return declined;
  }

  /**
   * Per-session decline counts for the operator (D20, Q5): which sessions have had a note
   * declined, and how many times, most-declined first.
   *
   * **This is the only way a non-party learns anything about a note, and it is a number.**
   * The operator is refused every other note route like a stranger; here the role is checked
   * by the service itself, and the query selects only the booking reference of each declined
   * version — never `body` or `decline_comment`, so there is nothing to leak by a later
   * mapping mistake.
   */
  async declineCounts(): Promise<NoteDeclineCountDto[]> {
    const session = await this.session;
    if (session === null) throw new UnauthorizedError();
    requireRole(session, 'operator');

    const declined = await this.em.find(SessionNote, { status: 'declined' }, { fields: ['booking'] });
    const counts = new Map<string, number>();
    for (const version of declined) {
      const bookingId = version.booking.id;
      counts.set(bookingId, (counts.get(bookingId) ?? 0) + 1);
    }
    if (counts.size === 0) return [];

    const bookings = await this.em.find(
      Booking,
      { id: { $in: [...counts.keys()] } },
      { populate: ['mentee', 'mentorProfile', 'mentorProfile.user'] },
    );
    return bookings
      .map((booking) => ({
        bookingId: booking.id,
        mentorName: booking.mentorProfile.user.displayName,
        menteeName: booking.mentee.displayName,
        startsAt: booking.startsAt.toISOString(),
        // Every booking asked for came from `counts`, so the lookup cannot miss.
        declineCount: counts.get(booking.id) as number,
      }))
      .sort((a, b) => b.declineCount - a.declineCount || a.startsAt.localeCompare(b.startsAt));
  }
}
