import { describe, expect, it } from 'vitest';
import {
  BOOKED_REASON,
  LEAD_TIME_REASON,
  LENGTH_TAKEN_REASON,
  bookableSlot,
  groupSlotsByDay,
  lengthUnavailableReason,
  type BookableSlot,
} from './booking-slots';

const slots: BookableSlot[] = [
  { id: 'morning', startsAt: '2026-09-20T07:30:00.000Z', meetsLeadTime: true, viableLengths: [25, 50] },
  { id: 'afternoon', startsAt: '2026-09-20T13:00:00.000Z', meetsLeadTime: true, viableLengths: [25, 50] },
  { id: 'next-day', startsAt: '2026-09-21T07:30:00.000Z', meetsLeadTime: true, viableLengths: [25, 50] },
];
const booked: BookableSlot = {
  id: 'booked',
  startsAt: '2026-09-20T09:00:00.000Z',
  meetsLeadTime: true,
  viableLengths: [],
};
const shortOnly: BookableSlot = { ...booked, id: 'short-only', viableLengths: [25] };

describe('groupSlotsByDay', () => {
  it('groups times into days in the order they arrive, labelled in the given zone', () => {
    const days = groupSlotsByDay(slots, 'UTC');

    expect(days).toHaveLength(2);
    expect(days[0]).toMatchObject({ date: '2026-09-20', label: 'Sunday 20 September' });
    expect(days[0]?.slots.map((slot) => slot.id)).toEqual(['morning', 'afternoon']);
    expect(days[0]?.slots[0]).toMatchObject({
      id: 'morning',
      start: '2026-09-20T07:30:00.000Z',
      label: '07:30',
    });
    expect(days[1]?.date).toBe('2026-09-21');
  });

  it('re-labels the same instants in the viewer zone, splitting days where that zone does', () => {
    const days = groupSlotsByDay(
      [{ id: 'late', startsAt: '2026-09-20T23:30:00.000Z', meetsLeadTime: true, viableLengths: [25, 50] }],
      'Europe/Warsaw',
    );

    // 23:30 UTC is 01:30 the next morning in Warsaw — the day key must follow the zone.
    expect(days[0]).toMatchObject({ date: '2026-09-21', label: 'Monday 21 September' });
    expect(days[0]?.slots[0]?.label).toBe('01:30');
  });

  it('explains a time the server refused instead of hiding it', () => {
    const days = groupSlotsByDay(
      [{ id: 'soon', startsAt: '2026-09-20T07:30:00.000Z', meetsLeadTime: false, viableLengths: [25, 50] }],
      'UTC',
    );

    expect(days[0]?.slots[0]?.blockedReason).toBe(LEAD_TIME_REASON);
  });

  it('shows a booked time disabled with its reason rather than omitting it (#74)', () => {
    const [day] = groupSlotsByDay([booked, shortOnly], 'UTC');
    expect(day?.slots[0]?.blockedReason).toBe(BOOKED_REASON);
    // A time that can still take a shorter session stays choosable.
    expect(day?.slots[1]).not.toHaveProperty('blockedReason');
  });

  it('reports the lead time first when a time is both too soon and booked', () => {
    const [day] = groupSlotsByDay([{ ...booked, meetsLeadTime: false }], 'UTC');
    expect(day?.slots[0]?.blockedReason).toBe(LEAD_TIME_REASON);
  });

  it('leaves a bookable time with no reason at all rather than an empty one', () => {
    expect(groupSlotsByDay(slots, 'UTC')[0]?.slots[0]).not.toHaveProperty('blockedReason');
  });

  it('produces no days for a mentor with no published times', () => {
    expect(groupSlotsByDay([], 'UTC')).toEqual([]);
  });
});

describe('bookableSlot', () => {
  it('finds a time the server said may be booked', () => {
    expect(bookableSlot(slots, 'afternoon')?.id).toBe('afternoon');
  });

  it('answers nothing for no choice, an unknown id, or a time inside the lead-time rule', () => {
    expect(bookableSlot(slots, null)).toBeNull();
    expect(bookableSlot(slots, 'gone')).toBeNull();
    expect(
      bookableSlot([{ id: 'soon', startsAt: slots[0]!.startsAt, meetsLeadTime: false, viableLengths: [25, 50] }], 'soon'),
    ).toBeNull();
  });

  it('answers nothing for a time with no length left to book', () => {
    expect(bookableSlot([booked], 'booked')).toBeNull();
    expect(bookableSlot([shortOnly], 'short-only')).toBe(shortOnly);
  });
});

describe('lengthUnavailableReason', () => {
  it('leaves every length open until a time is chosen', () => {
    expect(lengthUnavailableReason(null, 50)).toBeUndefined();
  });

  it('refuses a length that would run into a booked session at the chosen time', () => {
    expect(lengthUnavailableReason(shortOnly, 25)).toBeUndefined();
    expect(lengthUnavailableReason(shortOnly, 50)).toBe(LENGTH_TAKEN_REASON);
  });
});
