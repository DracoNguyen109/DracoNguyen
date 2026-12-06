// Chế độ "Di chuyển" trong khung xem trước của /admin (bật bằng nút "Di chuyển" trên thanh xem trước):
//   - rê chuột: chi tiết sẽ được kéo có viền nét đứt + nhãn;
//   - kéo 1 MỤC TRONG DANH SÁCH (ô số, gói giá, album, dòng thiết bị... có appEdit ".../số") → đổi thứ tự:
//     thả lên chỗ mục khác thì mục được dời tới vị trí đó;
//   - kéo chi tiết khác (hoặc giữ Shift khi kéo mục danh sách) → dời lệch tự do, lưu theo thiết bị (máy tính / điện thoại);
//   - bấm đúp → chi tiết về chỗ cũ.
// Trong chế độ này bấm không mở album / không sửa chữ (tắt "Di chuyển" để dùng trang bình thường).
import { postToAdmin } from './edit-mode';
import { MOBILE_MAX, moveKey } from './layout-moves';

let on = false;
/** Đang ở chế độ "Di chuyển" (edit-overlay.ts tạm tắt sửa chữ / Ctrl + bấm). */
export const isMoveMode = () => on;

const ITEM_RE = /^([^|:]+)\/(\d+)$/;

/** Chi tiết dời được dưới chuột: phần tử khối gần nhất (không phải chữ rời, không phải từ đã tách của hiệu ứng). */
function blockOf(start: Element | null): HTMLElement | null {
  let el = start instanceof HTMLElement ? start : (start?.parentElement ?? null);
  if (!el || el.closest('[data-edit-overlay]')) return null;
  const split = el.closest<HTMLElement>('[data-suck="chars"]');
  if (split) el = split.parentElement;
  while (el && getComputedStyle(el).display === 'inline') el = el.parentElement;
  if (!el || el === document.body || el.tagName.toLowerCase().startsWith('app-site')) return null;
  // không dời cả lớp trọn màn hình (phần của trang dạng slide)
  const r = el.getBoundingClientRect();
  if (r.width >= innerWidth * 0.98 && r.height >= innerHeight * 0.9) return null;
  return moveKey(el) ? el : null;
}

/** Mục danh sách chứa phần tử (vd "experience/highlights/2"). */
function itemOf(el: Element | null): { el: HTMLElement; list: string; index: number } | null {
  let node = el?.closest<HTMLElement>('[data-edit]') ?? null;
  while (node) {
    const m = ITEM_RE.exec(node.getAttribute('data-edit') || '');
    if (m) return { el: node, list: m[1], index: Number(m[2]) };
    node = node.parentElement?.closest<HTMLElement>('[data-edit]') ?? null;
  }
  return null;
}

/** Độ lệch đang có (CSS translate) của phần tử. */
function currentOffset(el: HTMLElement): [number, number] {
  const t = getComputedStyle(el).translate;
  if (!t || t === 'none') return [0, 0];
  const [x, y] = t.split(' ').map((v) => parseFloat(v) || 0);
  return [x || 0, y || 0];
}

export function startMoveMode(): void {
  const outline = document.createElement('div');
  outline.setAttribute('data-edit-overlay', '');
  outline.style.cssText =
    'position:fixed;z-index:2147483000;display:none;border:2px dashed var(--primary-light);border-radius:10px;box-shadow:var(--glow);pointer-events:none;';
  const tag = document.createElement('span');
  tag.style.cssText =
    'position:absolute;left:6px;top:-26px;padding:5px 10px;border-radius:999px;font:600 12px/1 system-ui,sans-serif;white-space:nowrap;color:var(--text);background:linear-gradient(135deg,var(--primary-deep),var(--primary-light));';
  outline.append(tag);
  document.body.append(outline);

  let hover: HTMLElement | null = null;
  let raf = 0;
  let drag:
    | { el: HTMLElement; x0: number; y0: number; base: [number, number]; item: ReturnType<typeof itemOf>; moved: boolean; key: string | null }
    | null = null;

  const place = () => {
    raf = 0;
    const el = drag?.el ?? hover;
    if (!on || !el || !el.isConnected) {
      outline.style.display = 'none';
      return;
    }
    const r = el.getBoundingClientRect();
    Object.assign(outline.style, { display: 'block', left: `${r.left - 3}px`, top: `${r.top - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px` });
    raf = requestAnimationFrame(place);
  };
  const show = (el: HTMLElement | null, shift: boolean) => {
    hover = el;
    if (el) {
      const item = shift ? null : itemOf(el);
      tag.textContent = item && item.el === el ? 'Kéo để đổi thứ tự · Shift + kéo: dời tự do' : 'Kéo để dời · Bấm đúp: về chỗ cũ';
    }
    if (!raf) raf = requestAnimationFrame(place);
  };

  const block = (e: Event) => {
    if (!on || (e.target as Element)?.closest?.('[data-edit-overlay]')) return;
    e.preventDefault();
    e.stopPropagation();
  };
  // chế độ "Di chuyển": bấm không làm gì trên trang
  for (const t of ['click', 'auxclick', 'mousedown', 'touchstart'] as const) document.addEventListener(t, block, { capture: true, passive: false });

  document.addEventListener(
    'pointermove',
    (e) => {
      if (!on) return;
      if (!drag) {
        let el = blockOf(e.target as Element);
        // mục danh sách: chọn cả mục (trừ khi giữ Shift để dời từng chi tiết)
        const item = e.shiftKey ? null : itemOf(el);
        if (item) el = item.el;
        if (el !== hover) show(el, e.shiftKey);
        return;
      }
      const dx = e.clientX - drag.x0;
      const dy = e.clientY - drag.y0;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      drag.el.style.translate = `${Math.round(drag.base[0] + dx)}px ${Math.round(drag.base[1] + dy)}px`;
      drag.el.style.zIndex = '50';
    },
    { capture: true },
  );

  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!on || e.button !== 0 || (e.target as Element)?.closest?.('[data-edit-overlay]')) return;
      e.preventDefault();
      e.stopPropagation();
      let el = blockOf(e.target as Element);
      const item = e.shiftKey ? null : itemOf(el);
      if (item) el = item.el;
      if (!el) return;
      (e.target as Element).setPointerCapture?.(e.pointerId);
      drag = { el, x0: e.clientX, y0: e.clientY, base: currentOffset(el), item: item && item.el === el ? item : null, moved: false, key: item ? null : moveKey(el) };
    },
    { capture: true },
  );

  const end = (e: PointerEvent) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (!d.moved) return;
    const dx = e.clientX - d.x0;
    const dy = e.clientY - d.y0;
    const reset = () => {
      d.el.style.translate = '';
      d.el.style.zIndex = '';
    };
    if (d.item) {
      // đổi thứ tự: tìm mục cùng danh sách gần chỗ thả nhất
      const re = new RegExp(`^${d.item.list.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/(\\d+)$`);
      let best = d.item.index;
      let bestDist = Infinity;
      d.el.style.translate = '';
      for (const other of Array.from(document.querySelectorAll<HTMLElement>('[data-edit]'))) {
        const m = re.exec(other.getAttribute('data-edit') || '');
        if (!m) continue;
        const r = other.getBoundingClientRect();
        if (!r.width) continue;
        const dist = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
        if (dist < bestDist) {
          bestDist = dist;
          best = Number(m[1]);
        }
      }
      reset();
      if (best !== d.item.index) postToAdmin({ type: 'reorder', list: d.item.list, from: d.item.index, to: best });
      return;
    }
    if (!d.key) return reset();
    const x = Math.round(d.base[0] + dx);
    const y = Math.round(d.base[1] + dy);
    postToAdmin({ type: 'move', key: d.key, x, y, mobile: innerWidth < MOBILE_MAX });
    // giữ vị trí tạm cho tới khi CSS mới (từ bản nháp /admin gửi xuống) áp vào
    setTimeout(reset, 400);
  };
  document.addEventListener('pointerup', end, { capture: true });
  document.addEventListener('pointercancel', end, { capture: true });

  document.addEventListener(
    'dblclick',
    (e) => {
      if (!on) return;
      e.preventDefault();
      e.stopPropagation();
      const el = blockOf(e.target as Element);
      const key = el && moveKey(el);
      if (key) postToAdmin({ type: 'move', key, x: 0, y: 0, mobile: innerWidth < MOBILE_MAX });
    },
    { capture: true },
  );

  window.addEventListener('keydown', (e) => {
    if (on && e.key === 'Shift' && hover) show(hover, true);
  });
}

/** Bật / tắt (gọi khi /admin gửi 'move-mode'). */
export function setMoveMode(value: boolean): void {
  on = value;
  document.documentElement.style.cursor = value ? 'grab' : '';
}
