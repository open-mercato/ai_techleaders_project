import { LocalTime } from '../../time/LocalTime';

export interface SlotTimeProps {
  startsAt: string;
  meetsLeadTime?: boolean;
  /** No session length can still be booked at this time. The lead-time reason wins. */
  booked?: boolean;
}

/** One slot instant, shared by owner tables and the public lead-time presentation. */
export function SlotTime({ startsAt, meetsLeadTime, booked = false }: SlotTimeProps) {
  return <div className="flex flex-col gap-1">
    <LocalTime value={startsAt} />
    {meetsLeadTime === true && booked ? (
      <span role="status" className="text-sm text-slate-600 dark:text-slate-400">
        Unavailable because this time is already booked.
      </span>
    ) : meetsLeadTime === true ? (
      <span role="status" className="text-sm font-medium text-emerald-700 dark:text-emerald-300">Available</span>
    ) : meetsLeadTime === false ? (
      <span role="status" className="text-sm text-slate-600 dark:text-slate-400">
        Unavailable because this time starts in less than two hours.
      </span>
    ) : null}
  </div>;
}
