/** How many minutes a timezone is ahead of UTC at one instant. */
function offsetMinutesAt(timezone: string, instant: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(instant);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const wall = Date.UTC(read('year'), read('month') - 1, read('day'), read('hour'), read('minute'));
  return Math.round((wall - Math.floor(instant / 60_000) * 60_000) / 60_000);
}

/**
 * When a post's own date and time really is, in the account's timezone.
 *
 * The offset is read at the post's date and not today's, because Cairo changes its clock: a post
 * planned in winter for a summer evening would otherwise go out an hour away from the time on it.
 */
export function postInstant(date: string, time: string, timezone: string): { at: Date; offsetMinutes: number } {
  const wall = Date.parse(`${date}T${time}:00Z`);
  const guess = offsetMinutesAt(timezone, wall);
  const offsetMinutes = offsetMinutesAt(timezone, wall - guess * 60_000);
  return { at: new Date(wall - offsetMinutes * 60_000), offsetMinutes };
}
