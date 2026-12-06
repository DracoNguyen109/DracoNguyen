// Vị trí các chi tiết đã KÉO LỆCH ở /admin (tab "Trên trang web" → "Di chuyển").
// Mỗi chi tiết được nhận diện bằng 1 bộ chọn CSS tính từ component chứa nó, vd:
//   "app-about > section:nth-child(1) > div:nth-child(2) > h2:nth-child(1)"
// và được dời bằng thuộc tính CSS `translate` (tách riêng với `transform` của các hiệu ứng GSAP → không đè nhau).
// Máy tính và điện thoại lưu riêng (bố cục 2 bên khác nhau). Chỉ là 1 thẻ <style>, không chạy JS theo từng phần tử.

export interface LayoutMove {
  key: string;
  x: number;
  y: number;
  /** true = chỉ áp dụng trên điện thoại (màn < MOBILE_MAX px), false = máy tính / máy tính bảng. */
  mobile: boolean;
}

/** Màn hẹp hơn mức này dùng vị trí "điện thoại". */
export const MOBILE_MAX = 768;
const SEG = '[a-z][a-z0-9-]*:nth-child\\(\\d{1,3}\\)';
/** Chỉ nhận đúng dạng bộ chọn do moveKey() tạo (không cho chèn CSS lạ). */
const KEY_RE = new RegExp(`^app-[a-z0-9-]+( > ${SEG}){1,30}$`);

export function validMoveKey(key: unknown): key is string {
  return typeof key === 'string' && key.length <= 1200 && KEY_RE.test(key);
}

/** Bộ chọn của 1 phần tử: từ component (thẻ app-…, trừ app-img) gần nhất đi xuống theo vị trí con. */
export function moveKey(el: Element): string | null {
  const segs: string[] = [];
  let node: Element | null = el;
  while (node && node.parentElement) {
    const parent: Element = node.parentElement;
    const index = Array.prototype.indexOf.call(parent.children, node) + 1;
    segs.unshift(`${node.tagName.toLowerCase()}:nth-child(${index})`);
    const tag = parent.tagName.toLowerCase();
    if (tag.startsWith('app-') && tag !== 'app-img') {
      const key = `${tag} > ${segs.join(' > ')}`;
      return validMoveKey(key) ? key : null;
    }
    node = parent;
  }
  return null;
}

/** Danh sách đã lưu → CSS (bỏ mục sai dạng). */
export function movesCss(moves: LayoutMove[] | undefined): string {
  const rule = (m: LayoutMove) => `${m.key}{translate:${Math.round(m.x)}px ${Math.round(m.y)}px}`;
  const ok = (moves ?? []).filter((m) => validMoveKey(m.key) && Number.isFinite(m.x) && Number.isFinite(m.y));
  const desk = ok.filter((m) => !m.mobile).map(rule).join('');
  const mob = ok.filter((m) => m.mobile).map(rule).join('');
  return (
    (desk ? `@media (min-width:${MOBILE_MAX}px){${desk}}` : '') + (mob ? `@media (max-width:${MOBILE_MAX - 0.02}px){${mob}}` : '')
  );
}

/** Ghi CSS vào 1 thẻ <style> duy nhất trong <head>. */
export function applyMoves(moves: LayoutMove[] | undefined): void {
  if (typeof document === 'undefined') return;
  let style = document.getElementById('layout-moves') as HTMLStyleElement | null;
  const css = movesCss(moves);
  if (!css && !style) return;
  if (!style) {
    style = document.createElement('style');
    style.id = 'layout-moves';
    document.head.append(style);
  }
  if (style.textContent !== css) style.textContent = css;
}

/** Làm sạch dữ liệu đã lưu. */
export function cleanMoves(v: unknown): LayoutMove[] {
  if (!Array.isArray(v)) return [];
  const clamp = (n: unknown) => Math.max(-4000, Math.min(4000, Math.round(Number(n) || 0)));
  return v
    .filter((m) => m && typeof m === 'object' && validMoveKey((m as any).key))
    .map((m: any) => ({ key: m.key, x: clamp(m.x), y: clamp(m.y), mobile: m.mobile === true }))
    .filter((m) => m.x || m.y);
}
