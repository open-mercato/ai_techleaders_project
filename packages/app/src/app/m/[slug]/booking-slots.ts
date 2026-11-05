export interface BookableSlot {
  id: string;
  startsAt: string;
  /** Computed by the server against its own clock — the browser's is not authoritative. */
  meetsLeadTime: boolean;
  /**
   * The lengths the server will still sell at this time — those that run into none of the
   * mentor's bookings (#74). Empty when the time is taken.
   */
  viableLengths: SessionMinutes[];
}

export type SessionMinutes = 25 | 50;

export interface SlotChoice {
  id: string;
  start: string;
  label: string;
  blockedReason?: string;
}

export interface SlotDay {
  date: string;
  label: string;
  slots: SlotChoice[];
}

export const LEAD_TIME_REASON = 'Starts in less than two hours.';
export const BOOKED_REASON = 'Already booked.';
export const LENGTH_TAKEN_REASON = 'Runs into a session that is already booked.';

/**
 * Why a slot cannot be chosen, if it cannot. The lead time is reported first: a time inside
 * the two-hour window is unavailable whatever is booked around it.
 */
function slotBlockedReason(slot: BookableSlot): string | undefined {
  if (!slot.meetsLeadTime) return LEAD_TIME_REASON;
  if (slot.viableLengths.length === 0) return BOOKED_REASON;
  return undefined;
}

/**
 * Why a length cannot be booked at the chosen time, if it cannot. With no time chosen yet
 * every length is open, because the answer depends on the time.
 */
export function lengthUnavailableReason(
  slot: BookableSlot | null,
  minutes: SessionMinutes,
): string | undefined {
  return slot === null || slot.viableLengths.includes(minutes) ? undefined : LENGTH_TAKEN_REASON;
}

/**
 * Group published times into the day-by-day shape `AvailabilityPicker` renders.
 *
 * `timeZone` is threaded rather than read here so the caller can render UTC during SSR and
 * hydration and switch to the viewer's zone afterwards — the same two-phase approach
 * `LocalTime` uses, and for the same reason: a label computed from the server's zone and
 * then re-computed from the browser's is a hydration mismatch.
 *
 * The lead-time and booked refusals are presentation of **server** decisions.
 * `meetsLeadTime` and `viableLengths` arrive on the slot; nothing here re-derives them from
 * the browser's clock, which a mentee can set to whatever they like.
 */
export function groupSlotsByDay(slots: BookableSlot[], timeZone: string): SlotDay[] {
  const dayKey = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const dayLabel = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const timeLabel = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  });

  const days = new Map<string, SlotDay>();
  for (const slot of slots) {
    const at = new Date(slot.startsAt);
    const date = dayKey.format(at);
    const day = days.get(date) ?? { date, label: dayLabel.format(at), slots: [] };
    const blockedReason = slotBlockedReason(slot);
    day.slots.push({
      id: slot.id,
      start: slot.startsAt,
      label: timeLabel.format(at),
      ...(blockedReason === undefined ? {} : { blockedReason }),
    });
    days.set(date, day);
  }
  return [...days.values()];
}

/** The slot a caller may act on: present, outside the lead time, and not fully booked. */
export function bookableSlot(slots: BookableSlot[], slotId: string | null): BookableSlot | null {
  if (slotId === null) return null;
  const found = slots.find((slot) => slot.id === slotId);
  return found !== undefined && slotBlockedReason(found) === undefined ? found : null;
}
