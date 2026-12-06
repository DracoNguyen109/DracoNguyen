// Form đặt lịch: đọc / ghi giờ "hh:mm" + ngày "dd/mm".

const pad = (n: number) => String(n).padStart(2, '0');

/** "HH:mm" → số phút trong ngày (null nếu sai). */
export function parseTime(v: string): number | null {
  const m = /^\s*(\d{1,2})\s*[:hH.]\s*(\d{2})\s*$/.exec(v ?? '') ?? /^\s*(\d{1,2})\s*[hH]?\s*$/.exec(v ?? '');
  if (!m) return null;
  const h = +m[1];
  const min = m[2] ? +m[2] : 0;
  return h <= 23 && min <= 59 ? h * 60 + min : null;
}

/**
 * "dd/mm" → ngày gần nhất về phía tương lai (năm nay, hoặc năm sau nếu tháng đó đã qua).
 * `after`: ngày không được sớm hơn (dùng cho ngày kết thúc: 31/12 → 01/01 là năm sau).
 */
export function parseDay(v: string, after?: Date): Date | null {
  const m = /^\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*$/.exec(v ?? '');
  if (!m) return null;
  const day = +m[1];
  const month = +m[2] - 1;
  const ref = after ?? startOfMonth(new Date());
  let d = new Date(ref.getFullYear(), month, day);
  if (d.getMonth() !== month) return null; // 31/02...
  if (d < startOfDay(ref)) d = new Date(ref.getFullYear() + 1, month, day);
  return d.getMonth() === month ? d : null;
}

export function formatDay(d: Date): string {
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

export function formatTime(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}
