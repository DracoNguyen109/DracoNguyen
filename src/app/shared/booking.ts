// Xử lý lịch chụp: buổi bận ("YYYY-MM-DD:am" / ":pm"), đọc giờ "hh:mm" + ngày "dd/mm", kiểm tra trùng lịch.
// Dùng chung cho lịch ở trang chủ, trang Bảng giá và /admin.

export type Half = 'am' | 'pm';

const pad = (n: number) => String(n).padStart(2, '0');

/** "YYYY-MM-DD" theo giờ máy của người xem. */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function slotKey(d: Date, half: Half): string {
  return `${dayKey(d)}:${half}`;
}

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

export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

/** Các buổi bận trùng với khoảng [start, end). Sáng = 00:00 → giờ chia, chiều = giờ chia → 24:00. */
export function conflicts(busy: string[], start: Date, end: Date, splitTime: string): string[] {
  const split = parseTime(splitTime) ?? 12 * 60;
  const out: string[] = [];
  for (const key of busy) {
    const m = /^(\d{4})-(\d{2})-(\d{2}):(am|pm)$/.exec(key);
    if (!m) continue;
    const day = new Date(+m[1], +m[2] - 1, +m[3]);
    const from = new Date(day.getTime() + (m[4] === 'am' ? 0 : split) * 60_000);
    const to = m[4] === 'am' ? new Date(day.getTime() + split * 60_000) : new Date(+m[1], +m[2] - 1, +m[3] + 1);
    if (start < to && end > from) out.push(key);
  }
  return out;
}

/** Ô ngày của lịch 1 tháng (bắt đầu từ Chủ nhật, đủ tuần). */
export interface CalendarCell {
  date: Date;
  key: string;
  day: number;
  inMonth: boolean;
  past: boolean;
  today: boolean;
}

export function monthCells(month: Date, now = new Date()): CalendarCell[] {
  const first = startOfMonth(month);
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay());
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  const total = Math.ceil((first.getDay() + last.getDate()) / 7) * 7;
  const today = startOfDay(now);
  const cells: CalendarCell[] = [];
  for (let i = 0; i < total; i++) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    cells.push({
      date,
      key: dayKey(date),
      day: date.getDate(),
      inMonth: date.getMonth() === first.getMonth(),
      past: date < today,
      today: date.getTime() === today.getTime(),
    });
  }
  return cells;
}
