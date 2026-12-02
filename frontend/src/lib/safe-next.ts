/** Only allow in-app relative paths as post-sign-in targets (prevents open redirects). */
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/today'
  return next
}
