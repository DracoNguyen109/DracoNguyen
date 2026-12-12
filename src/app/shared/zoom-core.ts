import { loadGsap, prefersReducedMotion } from '../animations/motion';

interface View {
  s: number;
  x: number;
  y: number;
}

/** Phóng tối đa (lần). */
const MAX = 5;
/** Bấm / chạm đúp: phóng 150%. */
const DOUBLE = 1.5;

/**
 * Phần xử lý phóng to ảnh (dùng qua ZoomDirective, tải riêng khi mở ảnh để không làm nặng trang chủ).
 * Phóng to ảnh trong cửa sổ xem ảnh. Đặt lên lớp phủ (lightbox); phần được phóng là phần tử con khớp `zoomTarget`.
 * - Máy tính: rê chuột lên ảnh = kính lúp; bấm đúp = phóng 150% tại chỗ con trỏ, bấm đúp lần nữa = về ban đầu;
 *   lăn chuột = phóng to / thu nhỏ quanh con trỏ (lăn chuột KHÔNG cuộn trang phía sau); đã phóng thì kéo để di chuyển.
 * - Cảm ứng (`zoomTouch`): chụm 2 ngón để phóng, 1 ngón kéo khi đã phóng, chạm 2 lần = phóng 150% / về ban đầu.
 *   Lớp phủ chặn cử chỉ mặc định của trình duyệt (không phóng cả trang, không cuộn trang).
 * - `zoomKey` đổi (sang ảnh khác) → về ban đầu.
 * Chỉ đổi transform của phần được phóng (gốc 0 0).
 */
export class ZoomController {
  private v: View = { s: 1, x: 0, y: 0 };
  private tween: { kill(): void } | null = null;
  private readonly off: (() => void)[] = [];

  private el(): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(this.target);
  }

  constructor(
    private readonly host: HTMLElement,
    private readonly target: string,
    private readonly touch: boolean,
  ) {
    const h = this.host;
    const on = <K extends keyof HTMLElementEventMap>(t: HTMLElement | Window, type: K, fn: (e: HTMLElementEventMap[K]) => void, opt?: AddEventListenerOptions) => {
      t.addEventListener(type, fn as EventListener, opt);
      this.off.push(() => t.removeEventListener(type, fn as EventListener, opt));
    };
    // lăn chuột: phóng quanh con trỏ, không để trang phía sau cuộn
    on(h, 'wheel', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const t = this.el();
      if (!t) return;
      const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1;
      this.stop();
      this.v = this.plan(e.clientX, e.clientY, this.v.s * Math.exp(-e.deltaY * unit * 0.0015));
      this.apply();
    }, { passive: false });
    // bấm đúp (chuột): 150% tại chỗ con trỏ / về ban đầu (chạm đúp bằng tay xử lý riêng ở dưới)
    let lastType = 'mouse';
    // vừa kéo / chụm xong → nuốt cú bấm ngay sau đó (không đóng cửa sổ); lần chạm / bấm mới thì thôi
    let swallow = false;
    on(h, 'pointerdown', (e) => {
      lastType = e.pointerType;
      swallow = false;
    }, { capture: true });
    on(h, 'dblclick', (e) => {
      const t = this.el();
      if (lastType === 'touch' || !t || !t.contains(e.target as Node)) return;
      e.preventDefault();
      this.toggle(e.clientX, e.clientY, DOUBLE);
    });
    // chuột: kéo khi đã phóng; cú bấm sau khi kéo không đóng cửa sổ
    let drag: { x: number; y: number; moved: boolean } | null = null;
    on(h, 'mousedown', (e) => {
      const t = this.el();
      // lastType 'touch': trình duyệt điện thoại gửi thêm 'mousedown' giả sau mỗi lần chạm → bỏ qua (trước đây nó dừng hiệu ứng thu về giữa chừng)
      if (lastType === 'touch' || e.button !== 0 || this.v.s <= 1 || !t || !t.contains(e.target as Node)) return;
      e.preventDefault();
      this.stop();
      drag = { x: e.clientX, y: e.clientY, moved: false };
      t.style.cursor = 'grabbing';
    });
    on(window, 'mousemove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      drag.x = e.clientX;
      drag.y = e.clientY;
      this.v = this.clamp({ s: this.v.s, x: this.v.x + dx, y: this.v.y + dy });
      this.apply();
    });
    on(window, 'mouseup', () => {
      if (!drag) return;
      swallow = drag.moved;
      drag = null;
      const t = this.el();
      if (t) t.style.cursor = '';
      this.apply();
    });
    on(h, 'click', (e) => {
      if (!swallow) return;
      swallow = false;
      e.stopPropagation();
      e.preventDefault();
    }, { capture: true });

    if (!this.touch) return;
    // ---- cảm ứng ----
    // Trong lúc chạm KHÔNG ép biên (ảnh đi theo tay mượt, không khựng); nhấc hết tay thì trượt êm về trong biên.
    h.style.touchAction = 'none';
    const pts = new Map<number, { x: number; y: number }>();
    let pinch: { d: number; mx: number; my: number } | null = null;
    let tap: { x: number; y: number; at: number; moved: boolean } | null = null;
    let lastTap = { x: 0, y: 0, at: 0 };
    let rest: { left: number; top: number } | null = null;
    const mid = () => {
      const [a, b] = [...pts.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    };
    on(h, 'pointerdown', (e) => {
      if (e.pointerType !== 'touch' || (e.target as Element).closest?.('button, a, input, textarea')) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.stop();
      rest = this.origin(); // đo 1 lần lúc bắt đầu chạm, không đo lại mỗi lần ngón tay di chuyển
      this.gesture(true);
      if (pts.size === 2) {
        pinch = mid();
        tap = null;
      } else if (pts.size === 1) {
        tap = { x: e.clientX, y: e.clientY, at: performance.now(), moved: false };
      }
    });
    on(h, 'pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p || !rest) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap.moved = true;
      if (pts.size >= 2 && pinch) {
        const m = mid();
        // điểm ảnh nằm dưới tâm 2 ngón lúc trước → nằm dưới tâm 2 ngón bây giờ, ở độ phóng mới
        const v = this.v;
        const ns = Math.max(0.85, Math.min(MAX * 1.15, v.s * (m.d / pinch.d)));
        const ux = (pinch.mx - rest.left - v.x) / v.s;
        const uy = (pinch.my - rest.top - v.y) / v.s;
        this.v = { s: ns, x: m.mx - rest.left - ux * ns, y: m.my - rest.top - uy * ns };
        pinch = m;
        this.schedule();
      } else if (pts.size === 1 && this.v.s > 1) {
        this.v = { s: this.v.s, x: this.v.x + dx, y: this.v.y + dy };
        this.schedule();
      }
    });
    const up = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      if (pts.size < 2) pinch = null;
      if (pts.size === 0) {
        this.gesture(false);
        // phóng quá tối đa → thu về tối đa quanh giữa màn hình; rồi ép về trong biên
        const r = h.getBoundingClientRect();
        const goal = this.v.s > MAX ? this.plan(r.left + r.width / 2, r.top + r.height / 2, MAX) : this.clamp(this.v);
        if (goal.s !== this.v.s || goal.x !== this.v.x || goal.y !== this.v.y) this.animateTo(goal, 0.22);
      }
      if (pts.size || !tap) return;
      const t = tap;
      tap = null;
      if (t.moved) {
        swallow = true; // vừa kéo / chụm → không coi là chạm (không đóng cửa sổ)
        return;
      }
      const now = performance.now();
      const target = this.el();
      const onImg = !!target && target.contains(e.target as Node);
      if (onImg && now - lastTap.at < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
        lastTap = { x: 0, y: 0, at: 0 };
        this.toggle(e.clientX, e.clientY, DOUBLE);
        return;
      }
      lastTap = { x: e.clientX, y: e.clientY, at: now };
    };
    on(h, 'pointerup', up);
    on(h, 'pointercancel', up);
  }
  destroy(): void {
    this.stop();
    cancelAnimationFrame(this.frame);
    for (const f of this.off) f();
  }

  /** Về kích thước ban đầu (không hiệu ứng). */
  reset(): void {
    this.stop();
    this.v = { s: 1, x: 0, y: 0 };
    this.apply();
  }

  /** Vị trí góc trên trái của phần được phóng khi chưa phóng (trên màn hình). */
  private origin(): { left: number; top: number } {
    const r = this.el()?.getBoundingClientRect();
    return r ? { left: r.left - this.v.x, top: r.top - this.v.y } : { left: 0, top: 0 };
  }

  /** Góc nhìn mới khi phóng tới `s` mà điểm (px, py) trên màn hình đứng yên. */
  private plan(px: number, py: number, s: number, clamp = true): View {
    if (!this.el()) return this.v;
    const { left, top } = this.origin();
    const ns = Math.max(1, Math.min(MAX, s));
    const ux = (px - left - this.v.x) / this.v.s;
    const uy = (py - top - this.v.y) / this.v.s;
    const next = { s: ns, x: px - left - ux * ns, y: py - top - uy * ns };
    return clamp ? this.clamp(next) : next;
  }

  /** Đã phóng: ảnh luôn phủ kín khung ban đầu của nó (không kéo lệch ra ngoài). */
  private clamp(v: View): View {
    const t = this.el();
    if (!t || v.s <= 1.001) return { s: 1, x: 0, y: 0 };
    const w = t.offsetWidth;
    const h = t.offsetHeight;
    return { s: v.s, x: Math.min(0, Math.max(w * (1 - v.s), v.x)), y: Math.min(0, Math.max(h * (1 - v.s), v.y)) };
  }

  /** Bấm / chạm đúp: chưa phóng → phóng `to` lần tại chỗ bấm; đã phóng → về ban đầu (GSAP). */
  private toggle(px: number, py: number, to: number): void {
    this.animateTo(this.v.s > 1.01 ? { s: 1, x: 0, y: 0 } : this.plan(px, py, to), 0.28);
  }

  /** Trượt êm tới góc nhìn `goal` (GSAP). */
  private async animateTo(goal: View, duration: number): Promise<void> {
    this.stop();
    const gen = this.gen;
    if (prefersReducedMotion()) {
      this.v = goal;
      this.apply();
      return;
    }
    const { gsap } = await loadGsap();
    if (gen !== this.gen) return; // đã có thao tác mới trong lúc chờ tải thư viện
    const state = { ...this.v };
    this.gesture(true);
    this.tween = gsap.to(state, {
      ...goal,
      duration,
      ease: 'power2.out',
      onUpdate: () => {
        this.v = { ...state };
        this.apply();
      },
      onComplete: () => this.gesture(false),
    });
  }

  private gen = 0;
  private stop(): void {
    this.gen++;
    this.tween?.kill();
    this.tween = null;
  }

  /** Gộp các lần đổi trong 1 khung hình (ngón tay gửi sự kiện dày hơn tốc độ vẽ). */
  private frame = 0;
  private schedule(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.apply();
    });
  }

  /**
   * Đang chạm / đang trượt: báo trước cho trình duyệt để phóng mượt; xong thì bỏ để trình duyệt vẽ lại ảnh NÉT ở độ phóng mới
   * (giữ will-change lâu thì ảnh phóng to bị mờ).
   */
  private gesture(on: boolean): void {
    const t = this.el();
    if (t) t.style.willChange = on ? 'transform' : '';
  }

  private apply(): void {
    const t = this.el();
    if (!t) return;
    const { s, x, y } = this.v;
    t.style.transformOrigin = '0 0';
    t.style.transform = s === 1 && !x && !y ? '' : `translate(${x}px, ${y}px) scale(${s})`;
    // kính lúp khi chưa phóng; đã phóng thì kéo được
    if (t.style.cursor !== 'grabbing' || s === 1) t.style.cursor = s > 1 ? 'grab' : 'zoom-in';
    this.host.classList.toggle('zoomed', s > 1);
  }
}
