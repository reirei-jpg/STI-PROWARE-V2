/** "2026-02-28" → "2026-01-28": one month before a day picked as To. */
export function monthBefore(day: string): string {
    const date = new Date(`${day}T00:00:00`);
    date.setMonth(date.getMonth() - 1);

    return date.toLocaleDateString('en-CA');
}

/**
 * How long ago a day or a moment was, in calendar days: "Today", "1 day",
 * "17 days". The same on every cashier page, whatever the hour.
 */
export function daysWaiting(since: string): string {
    const day =
        since.length > 10 ? new Date(since).toLocaleDateString('en-CA') : since;
    const days = Math.max(
        0,
        Math.round((Date.parse(todayIso()) - Date.parse(day)) / 86_400_000),
    );

    return days === 0 ? 'Today' : `${days} ${days === 1 ? 'day' : 'days'}`;
}

/** Today as "YYYY-MM-DD" in the viewer's time zone (Manila). */
export function todayIso(): string {
    return new Date().toLocaleDateString('en-CA');
}

/** "Good morning", "Good afternoon" or "Good evening", by the clock of the computer. */
export function greeting(): string {
    const hour = new Date().getHours();

    return hour < 12
        ? 'Good morning'
        : hour < 18
          ? 'Good afternoon'
          : 'Good evening';
}
