export function catalogAge(date?: string | null, now = new Date()) {
  if (!date) return null;
  const stamp = Date.parse(date.slice(0, 10));
  if (!Number.isFinite(stamp)) return null;
  return (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - stamp) / 86400000;
}
export function isStale(date?: string | null, now?: Date) {
  return (catalogAge(date, now) ?? 0) > 90;
}
