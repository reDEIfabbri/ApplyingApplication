const MONTHS = [
  'január',
  'február',
  'március',
  'április',
  'május',
  'június',
  'július',
  'augusztus',
  'szeptember',
  'október',
  'november',
  'december',
];

/** "2026-06-10" + "Pécs" → "Pécs, 2026. június 10." (SPEC §4.1) */
export function formatHungarianDate(isoDate: string, place = ''): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return '';
  const date = `${m[1]}. ${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}.`;
  return place.trim() ? `${place.trim()}, ${date}` : date;
}

export function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
