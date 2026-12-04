// Chỉnh ảnh KHÔNG tạo file mới: ô ảnh lưu "link-ảnh-gốc#e=<thông số>".
// - Thư viện chỉ chứa ảnh gốc; mỗi chỗ dùng ảnh có thể cắt/xoay/lật/chỉnh màu riêng.
// - Trình duyệt bỏ qua phần "#..." khi tải ảnh, nên chỗ nào chưa vẽ được bản chỉnh (favicon...) vẫn hiện ảnh gốc.
// - Trang web vẽ bản đã chỉnh bằng CSS (components/edited-img.component.ts), giống hệt khung xem trước ở /admin.

export interface ImageEdit {
  /** Khung cắt (0..1) theo khung làm việc (ảnh sau khi xoay 90°). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Số lần xoay 90° theo chiều kim đồng hồ (0..3). */
  q: number;
  /** Lật theo trục của ảnh gốc (trước khi xoay). */
  fx: boolean;
  fy: boolean;
  /** Góc căn thẳng (độ, -45..45). */
  angle: number;
  /** Độ sáng / tương phản / bão hoà (%; 100 = giữ nguyên). */
  b: number;
  c: number;
  s: number;
  /** Tỉ lệ rộng / cao của khung làm việc (ảnh gốc sau khi xoay 90°). */
  a: number;
}

const KEY = '#e=';

/** Tách link ảnh gốc và thông số chỉnh (null nếu không chỉnh). */
export function parseImage(value: string | null | undefined): { url: string; edit: ImageEdit | null } {
  const v = value ?? '';
  const i = v.indexOf(KEY);
  if (i < 0) return { url: v.split('#')[0], edit: null };
  const url = v.slice(0, i);
  const n = v
    .slice(i + KEY.length)
    .split(',')
    .map(Number);
  if (n.length < 12 || n.some((x) => !Number.isFinite(x))) return { url, edit: null };
  const [x, y, w, h, q, fx, fy, angle, b, c, s, a] = n;
  if (!(w > 0 && h > 0 && a > 0)) return { url, edit: null };
  return { url, edit: { x, y, w, h, q: ((Math.round(q) % 4) + 4) % 4, fx: fx === 1, fy: fy === 1, angle, b, c, s, a } };
}

/** Link ảnh gốc (bỏ thông số chỉnh). Dùng để so với thư viện ảnh. */
export function baseImageUrl(value: string | null | undefined): string {
  return parseImage(value).url;
}

/** Ghép link ảnh gốc + thông số chỉnh (edit = null → chỉ link gốc). */
export function withEdit(url: string, edit: ImageEdit | null): string {
  const base = baseImageUrl(url);
  if (!edit || !isEdited(edit)) return base;
  const r = (v: number, d = 4) => +v.toFixed(d);
  const parts = [r(edit.x), r(edit.y), r(edit.w), r(edit.h), edit.q, edit.fx ? 1 : 0, edit.fy ? 1 : 0, r(edit.angle, 2), r(edit.b, 1), r(edit.c, 1), r(edit.s, 1), r(edit.a, 5)];
  return base + KEY + parts.join(',');
}

export function isEdited(e: ImageEdit): boolean {
  return (
    e.q !== 0 || e.fx || e.fy || e.angle !== 0 || e.b !== 100 || e.c !== 100 || e.s !== 100 || e.x > 0.0005 || e.y > 0.0005 || e.w < 0.999 || e.h < 0.999
  );
}

/** Tỉ lệ rộng / cao của ảnh sau khi cắt. */
export function editAspect(e: ImageEdit): number {
  return (e.w * e.a) / e.h;
}

/**
 * CSS để vẽ ảnh đã chỉnh trong 1 khung cắt (khung có tỉ lệ = editAspect, overflow hidden).
 * Khớp với cách vẽ canvas trong hộp chỉnh ảnh: xoay 90° + căn thẳng (phóng vừa đủ để không lộ góc trống) + lật + màu.
 */
export function editLayout(e: ImageEdit): {
  work: Record<string, string>;
  img: Record<string, string>;
} {
  const theta = (e.angle * Math.PI) / 180;
  const cos = Math.abs(Math.cos(theta));
  const sin = Math.abs(Math.sin(theta));
  const A = e.a; // khung làm việc: rộng A, cao 1
  const cover = Math.max((A * cos + sin) / A, A * sin + cos);
  const odd = e.q % 2 === 1;
  const pct = (v: number) => `${+(v * 100).toFixed(4)}%`;
  const filters = e.b !== 100 || e.c !== 100 || e.s !== 100 ? `brightness(${e.b}%) contrast(${e.c}%) saturate(${e.s}%)` : 'none';
  return {
    work: {
      width: pct(1 / e.w),
      height: pct(1 / e.h),
      left: pct(-e.x / e.w),
      top: pct(-e.y / e.h),
    },
    img: {
      width: pct(odd ? cover / A : cover),
      height: pct(odd ? cover * A : cover),
      transform: `translate(-50%, -50%) rotate(${e.q * 90 + e.angle}deg) scale(${e.fx ? -1 : 1}, ${e.fy ? -1 : 1})`,
      filter: filters,
    },
  };
}
