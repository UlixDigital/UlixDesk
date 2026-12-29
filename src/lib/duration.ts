/**
 * Time is counted and billed in whole seconds. Timer rows also store
 * milliseconds, which no screen shows, so money and totals must not count them
 * either. Otherwise a run shown as "5s" bills as 5.4 seconds.
 */

export function wholeSecondsMs(startedAt: Date, endedAt: Date) {
  return Math.max(0, Math.floor((endedAt.getTime() - startedAt.getTime()) / 1000) * 1000);
}

/**
 * The entry's interval on whole seconds, with the same length the timer showed.
 * Splitting it at midnight never gains or loses a second.
 */
export function wholeSecondSpan(startedAt: Date, endedAt: Date) {
  const start = Math.floor(startedAt.getTime() / 1000) * 1000;
  return { startedAt: new Date(start), endedAt: new Date(start + wholeSecondsMs(startedAt, endedAt)) };
}
