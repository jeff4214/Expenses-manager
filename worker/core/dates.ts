// Date helpers. The household timezone is passed in explicitly, because Workers run in UTC.
// Pure: takes the instant as an argument, never reads the clock.

export interface LocalParts {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  yearMonth: string; // YYYY-MM
}

/** Local calendar date/time of `instantMs` in `timeZone` (IANA name, e.g. "Europe/Helsinki"). */
export function localParts(instantMs: number, timeZone: string): LocalParts {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts: Record<string, string> = {};
  for (const p of fmt.formatToParts(new Date(instantMs))) {
    if (p.type !== 'literal') parts[p.type] = p.value;
  }
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return {
    date,
    time: `${parts.hour}:${parts.minute}`,
    yearMonth: `${parts.year}-${parts.month}`,
  };
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isHhMm(value: string): boolean {
  return HH_MM.test(value);
}

export function yearMonthOf(isoDate: string): string {
  return isoDate.slice(0, 7);
}
