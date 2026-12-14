/**
 * A wrong-PIN wait in plain words: "30 seconds", "1 minute", "15 minutes". Used by the worker's messages and the
 * unlock screen's screen-reader text, so both say it the same way.
 */
export function waitText(seconds: number): string {
  if (seconds < 60) return seconds === 1 ? '1 second' : `${seconds} seconds`
  const minutes = Math.ceil(seconds / 60)
  return minutes === 1 ? '1 minute' : `${minutes} minutes`
}
