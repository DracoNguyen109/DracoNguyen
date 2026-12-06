// Sửa trực tiếp trên trang (khung xem trước trong /admin) — KHÔNG có nút trên trang:
//   - giữ Ctrl (⌘ trên Mac) và rê chuột: vùng sửa được dưới chuột có viền nét đứt + nhãn tên vùng;
//   - Bấm thường vào CHỮ (không nằm trên nút / link / thẻ bấm được) hoặc Ctrl + bấm vào chữ bất kỳ: sửa ngay tại chỗ (ô gõ đè đúng lên chữ, cùng font; Enter / bấm ra ngoài = xong,
//     Esc = huỷ; chữ nhiều dòng thì Ctrl+Enter = xong). /admin tìm ô dữ liệu có đúng chữ đó trong vùng.
//   - Ctrl + bấm vào ẢNH: /admin mở thẳng hộp chọn ảnh cho ô đó.
//   - Không tìm được ô khớp (vd bấm vào nền thẻ): mở khung sửa vùng đó ở /admin như cũ (có nút "+ Thêm").
// Bấm thường vẫn dùng trang như khách (mở album, chuyển trang...).
// Chỉ được tải (import động) khi EDIT_PREVIEW = true, không nằm trong bundle trang chủ thường.
import { EditOption, onAdminMessage, postToAdmin } from './edit-mode';
import { isMoveMode, setMoveMode, startMoveMode } from './edit-move';

const SELECTOR = '[data-edit],[data-edit-add]';
/** Phần tử bấm được: bấm thường giữ nguyên hành động của trang. */
const INTERACTIVE = 'a,button,input,select,textarea,label,summary,[role=button],[role=tab],[role=link],[contenteditable],[data-edit-overlay]';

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
  /** Lượt Ctrl + bấm gần nhất: các phần tử từ chỗ bấm đi ra (khớp với `texts` gửi lên /admin). */
  let clickSeq = 0;
  let clickEls: HTMLElement[] = [];
  let editing = false;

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
    current = ctrl && !editing ? editableOf(chainOf(lastTarget)) : null;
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
      const held = (e.ctrlKey || e.metaKey) && !isMoveMode();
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
    const held = (e.ctrlKey || e.metaKey) && !isMoveMode();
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

  /** Gửi chỗ vừa bấm lên /admin. quiet = bấm thường: chỉ sửa tại chỗ nếu khớp 1 ô chữ, không thì bỏ qua. */
  const request = (target: EventTarget | null, quiet: boolean): boolean => {
    const start = target instanceof Element ? target : null;
    const chain = chainOf(start);
    if (!chain.length) return false;
    const edits: EditOption[] = [];
    const adds: EditOption[] = [];
    for (const el of chain) {
      const edit = el.getAttribute('data-edit');
      if (edit) edits.push({ target: edit, label: el.getAttribute('data-edit-label') || '' });
      const add = el.getAttribute('data-edit-add');
      if (add) adds.push({ target: add, label: el.getAttribute('data-edit-add-label') || 'Thêm' });
    }
    const [main, ...parents] = edits;
    // Chữ của phần tử được bấm + các phần tử bọc ngoài, tới hết vùng sửa trong cùng.
    clickEls = [];
    const texts: string[] = [];
    for (let n = start as HTMLElement | null; n && clickEls.length < 10; n = n.parentElement) {
      clickEls.push(n);
      texts.push(normText(n.textContent));
      if (n === chain[0]) break;
    }
    const img = quiet ? null : (start?.closest('img') ?? start?.closest('app-img')?.querySelector('img') ?? null);
    postToAdmin({
      type: 'edit',
      target: main?.target ?? '',
      label: main?.label ?? '',
      adds,
      parents,
      id: ++clickSeq,
      texts,
      image: img?.src || null,
      quiet,
    });
    return true;
  };

  // Ctrl + bấm: chặn hành động của trang (mở link, mở album...) rồi sửa chỗ đó (chữ / ảnh / khung sửa).
  document.addEventListener(
    'click',
    (e) => {
      if (!(e.ctrlKey || e.metaKey) || isMoveMode()) return;
      if (!chainOf(e.target as Element).length) return;
      e.preventDefault();
      e.stopPropagation();
      request(e.target, false);
    },
    { capture: true },
  );

  // Bấm thường vào CHỮ (không phải nút, link, thẻ bấm được): sửa ngay tại chỗ nếu chữ đó là 1 ô dữ liệu.
  // Nút / link / album vẫn dùng như khách (muốn sửa chữ trên đó thì Ctrl + bấm).
  document.addEventListener('click', (e) => {
    if (editing || isMoveMode() || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    const t = e.target instanceof Element ? e.target : null;
    if (!t || t.closest(INTERACTIVE) || getComputedStyle(t).cursor === 'pointer') return;
    if (!normText(t.textContent) || window.getSelection()?.toString()) return; // đang bôi đen chữ → không mở
    request(t, true);
  });

  // /admin trả lời: chữ được bấm là 1 ô dữ liệu → mở ô gõ ngay tại chỗ.
  startMoveMode();
  onAdminMessage((msg) => {
    if (msg.type === 'move-mode') {
      setMoveMode(msg.on);
      ctrl = false;
      refresh();
      return;
    }
    if (msg.type !== 'inline' || msg.id !== clickSeq) return;
    const el = clickEls[msg.depth];
    if (!el?.isConnected) return;
    editing = true;
    ctrl = false;
    refresh();
    inlineEdit(el, msg.id, msg.value, msg.multiline, () => (editing = false));
  });

  // Ctrl + bấm vào link không mở tab mới.
  document.addEventListener(
    'auxclick',
    (e) => {
      if ((e.ctrlKey || e.metaKey) && chainOf(e.target as Element).length) e.preventDefault();
    },
    { capture: true },
  );
}

const normText = (t: string | null) => (t ?? '').replace(/\s+/g, ' ').trim();

/**
 * Ô gõ đè đúng lên phần tử chữ (cùng font, cỡ, màu...), phần tử gốc ẩn đi trong lúc sửa.
 * Không đụng vào DOM của Angular: chữ thật được cập nhật lại từ bản nháp /admin gửi xuống khi gõ.
 */
function inlineEdit(el: HTMLElement, id: number, value: string, multiline: boolean, done: () => void): void {
  const cs = getComputedStyle(el);
  const box = document.createElement('textarea');
  box.value = value;
  box.rows = 1;
  box.spellcheck = false;
  box.setAttribute('data-edit-overlay', '');
  const copy = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'wordSpacing', 'lineHeight', 'textTransform', 'textAlign', 'color'] as const;
  for (const k of copy) (box.style as any)[k] = cs[k];
  Object.assign(box.style, {
    position: 'fixed',
    zIndex: '2147483001',
    margin: '0',
    padding: '4px 6px',
    resize: 'none',
    overflow: 'hidden',
    boxSizing: 'border-box',
    background: 'var(--overlay)',
    border: '2px dashed var(--primary-light)',
    borderRadius: '8px',
    boxShadow: 'var(--glow)',
    outline: 'none',
    whiteSpace: 'pre-wrap',
  });
  const hint = document.createElement('span');
  hint.setAttribute('data-edit-overlay', '');
  hint.textContent = multiline ? 'Ctrl+Enter: xong · Esc: huỷ' : 'Enter: xong · Esc: huỷ';
  hint.style.cssText =
    'position:fixed;z-index:2147483001;padding:4px 9px;border-radius:999px;font:600 11px/1 system-ui,sans-serif;white-space:nowrap;color:var(--text);background:linear-gradient(135deg,var(--primary-deep),var(--primary-light));pointer-events:none;';

  const oldVisibility = el.style.visibility;
  el.style.visibility = 'hidden';
  document.body.append(box, hint);

  let raf = 0;
  const place = () => {
    if (!el.isConnected) return finish(false);
    const r = el.getBoundingClientRect();
    const w = Math.min(window.innerWidth - 16, Math.max(r.width + 16, 180));
    const left = Math.max(8, Math.min(r.left - 8, window.innerWidth - 8 - w));
    box.style.left = `${left}px`;
    box.style.top = `${Math.max(8, r.top - 6)}px`;
    box.style.width = `${w}px`;
    box.style.height = 'auto';
    box.style.height = `${box.scrollHeight + 4}px`;
    hint.style.left = `${left}px`;
    hint.style.top = `${Math.max(2, r.top - 30)}px`;
    raf = requestAnimationFrame(place);
  };
  place();
  box.focus();
  box.select();

  let ended = false;
  function finish(cancel: boolean): void {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(raf);
    box.remove();
    hint.remove();
    el.style.visibility = oldVisibility;
    postToAdmin({ type: 'inline-end', id, cancel });
    done();
  }
  /** Ctrl+B / I / U: bọc chữ đang bôi đen bằng ký hiệu định dạng (như ở /admin). */
  const wrap = (mark: string) => {
    const { selectionStart: a, selectionEnd: b, value: v } = box;
    if (a === b) return;
    box.value = v.slice(0, a) + mark + v.slice(a, b) + mark + v.slice(b);
    box.setSelectionRange(a + mark.length, b + mark.length);
    send();
  };
  const send = () => postToAdmin({ type: 'inline-input', id, value: multiline ? box.value : box.value.replace(/\n/g, ' ') });

  box.addEventListener('input', send);
  box.addEventListener('blur', () => finish(false));
  box.addEventListener('keydown', (e) => {
    e.stopPropagation(); // không để phím tắt của trang (Esc, Ctrl+A...) chạy khi đang gõ
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') {
      e.preventDefault();
      finish(true);
    } else if (e.key === 'Enter' && (mod || !multiline)) {
      e.preventDefault();
      finish(false);
    } else if (mod && e.code === 'KeyS') {
      e.preventDefault();
      finish(false);
      postToAdmin({ type: 'save' });
    } else if (mod && (e.code === 'KeyB' || e.code === 'KeyI' || e.code === 'KeyU')) {
      e.preventDefault();
      wrap(e.code === 'KeyB' ? '**' : e.code === 'KeyI' ? '*' : '__');
    }
  });
  box.addEventListener('keyup', (e) => e.stopPropagation());
  for (const t of ['click', 'mousedown', 'pointerdown', 'wheel', 'touchstart'] as const) {
    box.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
  }
}
