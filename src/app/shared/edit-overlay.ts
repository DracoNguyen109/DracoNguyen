// Sửa trực tiếp trên trang (khung xem trước trong /admin) — KHÔNG có nút trên trang:
//   - giữ Ctrl (⌘ trên Mac) và rê chuột: vùng sửa được dưới chuột có viền nét đứt + nhãn tên vùng;
//   - Ctrl + bấm: mở khung sửa vùng đó ở /admin (kèm các nút "+ Thêm" và các vùng lớn hơn chứa nó).
// Bấm thường vẫn dùng trang như khách (mở album, chuyển trang...).
// Chỉ được tải (import động) khi EDIT_PREVIEW = true, không nằm trong bundle trang chủ thường.
import { EditOption, postToAdmin } from './edit-mode';

const SELECTOR = '[data-edit],[data-edit-add]';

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
  const outline = document.createElement('div');
  outline.setAttribute('data-edit-overlay', '');
  outline.style.cssText =
    'position:fixed;z-index:2147483000;display:none;border:2px dashed var(--primary-light);border-radius:12px;box-shadow:0 0 0 1px var(--overlay),var(--glow);pointer-events:none;';
  const tag = document.createElement('span');
  tag.style.cssText =
    'position:absolute;left:8px;top:8px;padding:5px 10px;border-radius:999px;font:600 12px/1 system-ui,sans-serif;white-space:nowrap;color:var(--text);background:linear-gradient(135deg,var(--primary-deep),var(--primary-light));box-shadow:var(--glow);';
  outline.append(tag);
  document.body.append(outline);

  let current: HTMLElement | null = null;
  let lastTarget: Element | null = null;
  let ctrl = false;
  let raf = 0;

  /** Vùng sẽ mở khi Ctrl + bấm: vùng "Sửa" trong cùng (không có thì vùng "Thêm" trong cùng). */
  const editableOf = (chain: HTMLElement[]) => chain.find((el) => el.hasAttribute('data-edit')) ?? chain[0] ?? null;

  const place = () => {
    raf = 0;
    if (!current || !ctrl || !current.isConnected) {
      outline.style.display = 'none';
      return;
    }
    const r = current.getBoundingClientRect();
    const l = Math.max(2, r.left - 4);
    const t = Math.max(2, r.top - 4);
    outline.style.left = `${l}px`;
    outline.style.top = `${t}px`;
    outline.style.width = `${Math.min(window.innerWidth - 2, r.right + 4) - l}px`;
    outline.style.height = `${Math.min(window.innerHeight - 2, r.bottom + 4) - t}px`;
    outline.style.display = 'block';
    raf = requestAnimationFrame(place); // bám theo khi cuộn / hiệu ứng
  };

  const refresh = () => {
    current = ctrl ? editableOf(chainOf(lastTarget)) : null;
    if (current) {
      const label = current.getAttribute('data-edit-label') || current.getAttribute('data-edit-add-label') || '';
      tag.textContent = `Bấm để sửa ${label}`.trim();
      if (!raf) raf = requestAnimationFrame(place);
    } else {
      outline.style.display = 'none';
    }
  };

  document.addEventListener(
    'mousemove',
    (e) => {
      lastTarget = e.target as Element;
      const held = e.ctrlKey || e.metaKey;
      const next = held ? editableOf(chainOf(lastTarget)) : null;
      if (held !== ctrl || next !== current) {
        ctrl = held;
        refresh();
      }
    },
    { passive: true },
  );
  const onKey = (e: KeyboardEvent) => {
    if (e.type === 'keydown' && (e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
      e.preventDefault(); // không mở hộp "Lưu trang" của trình duyệt; /admin lưu nội dung
      postToAdmin({ type: 'save' });
    }
    const held = e.ctrlKey || e.metaKey;
    if (held !== ctrl) {
      ctrl = held;
      refresh();
    }
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('blur', () => {
    ctrl = false;
    refresh();
  });

  // Ctrl + bấm: chặn hành động của trang (mở link, mở album...) và mở khung sửa ở /admin.
  document.addEventListener(
    'click',
    (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const chain = chainOf(e.target as Element);
      if (!chain.length) return;
      e.preventDefault();
      e.stopPropagation();
      const edits: EditOption[] = [];
      const adds: EditOption[] = [];
      for (const el of chain) {
        const edit = el.getAttribute('data-edit');
        if (edit) edits.push({ target: edit, label: el.getAttribute('data-edit-label') || '' });
        const add = el.getAttribute('data-edit-add');
        if (add) adds.push({ target: add, label: el.getAttribute('data-edit-add-label') || 'Thêm' });
      }
      const [main, ...parents] = edits;
      postToAdmin({ type: 'edit', target: main?.target ?? '', label: main?.label ?? '', adds, parents });
    },
    { capture: true },
  );
  // Ctrl + bấm vào link không mở tab mới.
  document.addEventListener(
    'auxclick',
    (e) => {
      if ((e.ctrlKey || e.metaKey) && chainOf(e.target as Element).length) e.preventDefault();
    },
    { capture: true },
  );
}
