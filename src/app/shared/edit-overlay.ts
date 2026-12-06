// Khung xem trước trong /admin (tab "Trên trang web") — trang KHÔNG sửa trực tiếp được:
//   - rê chuột: vùng sửa được dưới chuột có viền nét đứt + tên vùng;
//   - BẤM: mở bảng công cụ bên phải ở /admin (sửa nội dung + nút tạo mới + đường dẫn các cấp chứa vùng đó);
//     bấm không kích hoạt nút / link / album... của trang;
//   - GIỮ Ctrl (⌘ trên Mac) + bấm: dùng trang như khách (bấm nút, link, mở album / ảnh...).
// Chế độ "Di chuyển" (edit-move.ts) thay toàn bộ cách bấm khi đang bật.
// Chỉ được tải (import động) khi EDIT_PREVIEW = true, không nằm trong bundle trang chủ thường.
import { EditOption, onAdminMessage, postToAdmin } from './edit-mode';
import { isMoveMode, setMoveMode, startMoveMode } from './edit-move';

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

/** Vùng mở khi bấm: vùng "Sửa" trong cùng (không có thì vùng "Thêm" trong cùng). */
const editableOf = (chain: HTMLElement[]) => chain.find((el) => el.hasAttribute('data-edit')) ?? chain[0] ?? null;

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
  /** Đang phát lại 1 cú bấm (Ctrl + bấm → bấm thường cho trang) → không chặn. */
  let passing = false;

  const place = () => {
    raf = 0;
    if (!current || !current.isConnected) {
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
    current = !ctrl && !isMoveMode() && lastTarget ? editableOf(chainOf(lastTarget)) : null;
    if (current) {
      tag.textContent = current.getAttribute('data-edit-label') || current.getAttribute('data-edit-add-label') || '';
      tag.style.display = tag.textContent ? '' : 'none';
      if (!raf) raf = requestAnimationFrame(place);
    } else {
      outline.style.display = 'none';
    }
  };

  document.addEventListener(
    'mousemove',
    (e) => {
      lastTarget = e.target as Element;
      ctrl = e.ctrlKey || e.metaKey;
      const next = !ctrl && !isMoveMode() ? editableOf(chainOf(lastTarget)) : null;
      if (next !== current) refresh();
    },
    { passive: true },
  );
  document.addEventListener('mouseleave', () => {
    lastTarget = null;
    refresh();
  });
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

  /** Mở bảng công cụ ở /admin cho vùng chứa phần tử được bấm. */
  const request = (target: Element | null) => {
    const chain = chainOf(target);
    if (!chain.length) return;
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
  };

  document.addEventListener(
    'click',
    (e) => {
      if (passing || isMoveMode()) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('[data-edit-overlay]')) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.ctrlKey || e.metaKey) {
        // Ctrl + bấm → phát lại thành cú bấm thường (không mở tab mới), trang xử lý như khách bấm
        passing = true;
        try {
          target?.dispatchEvent(
            new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, button: 0, shiftKey: e.shiftKey }),
          );
        } finally {
          passing = false;
        }
        return;
      }
      request(target);
    },
    { capture: true },
  );
  // bấm đúp (vd xem ảnh phóng to): chỉ khi giữ Ctrl; bấm chuột giữa: luôn chặn (không mở tab mới)
  for (const type of ['dblclick', 'auxclick'] as const) {
    document.addEventListener(
      type,
      (e) => {
        if (isMoveMode() || (e.target as Element)?.closest?.('[data-edit-overlay]')) return;
        if (type === 'auxclick' || !(e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      { capture: true },
    );
  }

  startMoveMode();
  onAdminMessage((msg) => {
    if (msg.type === 'move-mode') {
      setMoveMode(msg.on);
      refresh();
    }
  });
}
