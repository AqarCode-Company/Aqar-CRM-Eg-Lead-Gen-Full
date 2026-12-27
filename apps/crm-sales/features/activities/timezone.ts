/**
 * Returns local midnight for the calendar day containing referenceDate in the
 * supplied IANA timezone, shifted by calendar days (not fixed 24-hour periods).
 */
export function startOfDayInTimezone(
  referenceDate: Date,
  timezone: string,
  dayOffset = 0,
): Date {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(referenceDate);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const calendarDay = new Date(Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day) + dayOffset,
  ));
  const targetUtc = Date.UTC(
    calendarDay.getUTCFullYear(),
    calendarDay.getUTCMonth(),
    calendarDay.getUTCDate(),
  );

  // Resolve the timezone offset at the target midnight. A second pass handles
  // transitions where the offset changes between the reference instant and midnight.
  let instant = targetUtc;
  for (let pass = 0; pass < 2; pass += 1) {
    const zoned = new Intl.DateTimeFormat('en', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(instant));
    const zonedValues = Object.fromEntries(zoned.map((part) => [part.type, part.value]));
    const representedUtc = Date.UTC(
      Number(zonedValues.year),
      Number(zonedValues.month) - 1,
      Number(zonedValues.day),
      Number(zonedValues.hour),
      Number(zonedValues.minute),
      Number(zonedValues.second),
    );
    instant = targetUtc - (representedUtc - instant);
  }
  return new Date(instant);
}

/** Converts a workspace-local date/time input into its UTC instant. */
export function dateTimeInTimezoneToUtc(date: string, time: string, timezone: string): Date {
  // A missing component becomes NaN rather than undefined, which the guard below already rejects;
  // the defaults are here so the values are numbers for `Date.UTC`, not `number | undefined`.
  const [year = NaN, month = NaN, day = NaN] = date.split('-').map(Number);
  const [hour = NaN, minute = NaN] = time.split(':').map(Number);
  if (![year, month, day, hour, minute].every(Number.isFinite)) {
    throw new RangeError('Invalid local date/time');
  }
  const targetUtc = Date.UTC(year, month - 1, day, hour, minute);
  let instant = targetUtc;
  for (let pass = 0; pass < 2; pass += 1) {
    const parts = new Intl.DateTimeFormat('en', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(instant));
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const representedUtc = Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day),
      Number(values.hour),
      Number(values.minute),
      Number(values.second),
    );
    instant = targetUtc - (representedUtc - instant);
  }
  return new Date(instant);
}

/** The workspace-local calendar day of an instant, as the `YYYY-MM-DD` a date input holds. */
export function dateInputInTimezone(date: Date | null | undefined, timezone: string): string {
  if (!date || Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
