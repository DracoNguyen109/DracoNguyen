// Lớp nút "Sửa" / "+ Thêm" vẽ đè lên trang khi trang chạy trong khung xem trước của /admin.
// Chỉ được tải (import động) khi EDIT_PREVIEW = true, không nằm trong bundle trang chủ thường.
import { postToAdmin } from './edit-mode';

const SELECTOR = '[data-edit],[data-edit-add]';
const MAX_BUTTONS = 5;

/** Các vùng sửa được chứa phần tử (trong cùng → ngoài cùng). */
function chainOf(start: Element | null): HTMLElement[] {
  const out: HTMLElement[] = [];
  let node = start?.closest<HTMLElement>(SELECTOR) ?? null;
  while (node) {
    out.push(node);
    node = node.parentElement?.closest<HTMLElement>(SELECTOR) ?? null;
  }
  return out;
}

export function startEditOverlay(): void {
  const root = document.createElement('div');
  root.setAttribute('data-edit-overlay', '');
  root.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none;';

  const outline = document.createElement('div');
  outline.style.cssText =
    'position:fixed;display:none;border:2px dashed var(--primary-light);border-radius:12px;box-shadow:0 0 0 1px var(--overlay),var(--glow);pointer-events:none;transition:all .08s ease-out;';

  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;display:none;gap:6px;flex-wrap:wrap;max-width:min(560px,90vw);pointer-events:auto;';

  root.append(outline, bar);
  document.body.append(root);

  let current: HTMLElement | null = null;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  let raf = 0;

  const button = (text: string, primary: boolean, onClick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.style.cssText = [
      'font:600 12.5px/1 system-ui,sans-serif',
      'padding:7px 12px',
      'border-radius:999px',
      'cursor:pointer',
      'white-space:nowrap',
      'color:var(--text)',
      primary
        ? 'border:1px solid transparent;background:linear-gradient(135deg,var(--primary-deep),var(--primary-light));box-shadow:var(--glow)'
        : 'border:1px solid var(--border-strong);background:var(--surface)',
    ].join(';');
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    });
    return b;
  };

  const place = () => {
    raf = 0;
    if (!current) return;
    if (!current.isConnected) {
      hide();
      return;
    }
    const r = current.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) {
      hide();
      return;
    }
    // Viền nét đứt luôn nằm trong màn hình (vùng tràn hết bề ngang vẫn thấy viền).
    const l = Math.max(2, r.left - 4);
    const t = Math.max(2, r.top - 4);
    outline.style.left = `${l}px`;
    outline.style.top = `${t}px`;
    outline.style.width = `${Math.min(window.innerWidth - 2, r.right + 4) - l}px`;
    outline.style.height = `${Math.min(window.innerHeight - 2, r.bottom + 4) - t}px`;
    const bh = bar.offsetHeight || 30;
    // Thanh nút nằm ngay trên vùng; sát mép trên màn hình thì nằm bên trong vùng.
    let top = r.top - bh - 8;
    if (top < 6) top = Math.max(6, r.top + 8);
    const left = Math.min(Math.max(6, r.left), window.innerWidth - bar.offsetWidth - 6);
    bar.style.top = `${Math.min(top, window.innerHeight - bh - 6)}px`;
    bar.style.left = `${left}px`;
    raf = requestAnimationFrame(place); // bám theo khi cuộn / hiệu ứng
  };

  const show = (chain: HTMLElement[]) => {
    current = chain[0];
    bar.replaceChildren();
    let count = 0;
    chain.forEach((el, depth) => {
      if (count >= MAX_BUTTONS) return;
      const edit = el.getAttribute('data-edit');
      if (edit) {
        bar.append(button(`Sửa ${el.getAttribute('data-edit-label') || ''}`.trim(), depth === 0, () => postToAdmin({ type: 'edit', target: edit })));
        count++;
      }
      const add = el.getAttribute('data-edit-add');
      if (add && count < MAX_BUTTONS) {
        bar.append(button(`+ ${el.getAttribute('data-edit-add-label') || 'Thêm'}`, false, () => postToAdmin({ type: 'add', target: add })));
        count++;
      }
    });
    outline.style.display = 'block';
    bar.style.display = 'flex';
    if (!raf) raf = requestAnimationFrame(place);
  };

  const hide = () => {
    current = null;
    outline.style.display = 'none';
    bar.style.display = 'none';
    cancelAnimationFrame(raf);
    raf = 0;
  };

  const scheduleHide = () => {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hide, 350); // đủ thời gian đưa chuột từ vùng lên thanh nút
  };

  document.addEventListener(
    'mouseover',
    (e) => {
      const target = e.target as Element;
      if (root.contains(target)) {
        clearTimeout(hideTimer);
        return;
      }
      const chain = chainOf(target);
      if (!chain.length) {
        if (current) scheduleHide();
        return;
      }
      clearTimeout(hideTimer);
      if (chain[0] === current) return;
      // Rời vùng con ra vùng cha (thường là lúc đưa chuột lên thanh nút) → chờ 1 chút rồi mới đổi.
      if (current && chain[0].contains(current)) hideTimer = setTimeout(() => show(chain), 350);
      else show(chain);
    },
    { passive: true },
  );
  document.documentElement.addEventListener('mouseleave', scheduleHide, { passive: true });
}
