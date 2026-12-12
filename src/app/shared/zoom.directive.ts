import { Directive, ElementRef, OnDestroy, OnInit, effect, inject, input } from '@angular/core';
import { loadGsap, prefersReducedMotion } from '../animations/motion';

interface View {
  s: number;
  x: number;
  y: number;
}

/** Phóng tối đa (lần). */
const MAX = 5;

/**
 * Phóng to ảnh trong cửa sổ xem ảnh. Đặt lên lớp phủ (lightbox); phần được phóng là phần tử con khớp `zoomTarget`.
 * - Máy tính: rê chuột lên ảnh = kính lúp; bấm đúp = phóng 125% tại chỗ con trỏ, bấm đúp lần nữa = về ban đầu;
 *   lăn chuột = phóng to / thu nhỏ quanh con trỏ (lăn chuột KHÔNG cuộn trang phía sau); đã phóng thì kéo để di chuyển.
 * - Cảm ứng (`zoomTouch`): chụm 2 ngón để phóng, 1 ngón kéo khi đã phóng, chạm 2 lần = phóng 2.5 lần / về ban đầu.
 *   Lớp phủ chặn cử chỉ mặc định của trình duyệt (không phóng cả trang, không cuộn trang).
 * - `zoomKey` đổi (sang ảnh khác) → về ban đầu.
 * Chỉ đổi transform của phần được phóng (gốc 0 0).
 */
@Directive({ selector: '[appZoom]' })
export class ZoomDirective implements OnInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly zoomTarget = input('.zoom-target');
  readonly zoomKey = input<unknown>(null);
  /** Cho phép chụm / kéo bằng tay (tắt khi cửa sổ đã dùng vuốt để chuyển ảnh). */
  readonly zoomTouch = input(true);

  private v: View = { s: 1, x: 0, y: 0 };
  private tween: { kill(): void } | null = null;
  private readonly off: (() => void)[] = [];

  constructor() {
    effect(() => {
      this.zoomKey();
      this.reset();
    });
  }

  private el(): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(this.zoomTarget());
  }

  ngOnInit(): void {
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
    // bấm đúp (chuột): 125% tại chỗ con trỏ / về ban đầu (chạm đúp bằng tay xử lý riêng ở dưới)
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
      this.toggle(e.clientX, e.clientY, 1.25);
    });
    // chuột: kéo khi đã phóng; cú bấm sau khi kéo không đóng cửa sổ
    let drag: { x: number; y: number; moved: boolean } | null = null;
    on(h, 'mousedown', (e) => {
      const t = this.el();
      if (e.button !== 0 || this.v.s <= 1 || !t || !t.contains(e.target as Node)) return;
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

    if (!this.zoomTouch()) return;
    // ---- cảm ứng ----
    h.style.touchAction = 'none';
    const pts = new Map<number, { x: number; y: number }>();
    let pinch: { d: number; mx: number; my: number } | null = null;
    let tap: { x: number; y: number; at: number; moved: boolean } | null = null;
    let lastTap = { x: 0, y: 0, at: 0 };
    const mid = () => {
      const [a, b] = [...pts.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    };
    on(h, 'pointerdown', (e) => {
      if (e.pointerType !== 'touch' || (e.target as Element).closest?.('button, a, input, textarea')) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.stop();
      if (pts.size === 2) {
        pinch = mid();
        tap = null;
      } else if (pts.size === 1) {
        tap = { x: e.clientX, y: e.clientY, at: performance.now(), moved: false };
      }
    });
    on(h, 'pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap.moved = true;
      if (pts.size >= 2 && pinch) {
        const m = mid();
        // phóng quanh điểm giữa 2 ngón + đi theo điểm giữa
        const z = this.plan(m.mx, m.my, this.v.s * (m.d / pinch.d), false);
        this.v = this.clamp({ s: z.s, x: z.x + (m.mx - pinch.mx), y: z.y + (m.my - pinch.my) });
        pinch = m;
        this.apply();
      } else if (pts.size === 1 && this.v.s > 1) {
        this.v = this.clamp({ s: this.v.s, x: this.v.x + dx, y: this.v.y + dy });
        this.apply();
      }
    });
    const up = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      if (pts.size < 2) pinch = null;
      if (pts.size === 0 && this.v.s < 1.02) this.reset();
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
        this.toggle(e.clientX, e.clientY, 2.5);
        return;
      }
      lastTap = { x: e.clientX, y: e.clientY, at: now };
    };
    on(h, 'pointerup', up);
    on(h, 'pointercancel', up);
  }

  ngOnDestroy(): void {
    this.stop();
    for (const f of this.off) f();
  }

  /** Về kích thước ban đầu (không hiệu ứng). */
  reset(): void {
    this.stop();
    this.v = { s: 1, x: 0, y: 0 };
    this.apply();
  }

  /** Góc nhìn mới khi phóng tới `s` mà điểm (px, py) trên màn hình đứng yên. */
  private plan(px: number, py: number, s: number, clamp = true): View {
    const t = this.el();
    if (!t) return this.v;
    const r = t.getBoundingClientRect();
    const left = r.left - this.v.x;
    const top = r.top - this.v.y;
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
  private async toggle(px: number, py: number, to: number): Promise<void> {
    const goal = this.v.s > 1.01 ? { s: 1, x: 0, y: 0 } : this.plan(px, py, to);
    this.stop();
    if (prefersReducedMotion()) {
      this.v = goal;
      this.apply();
      return;
    }
    const { gsap } = await loadGsap();
    const state = { ...this.v };
    this.tween = gsap.to(state, {
      ...goal,
      duration: 0.28,
      ease: 'power2.out',
      onUpdate: () => {
        this.v = { ...state };
        this.apply();
      },
    });
  }

  private stop(): void {
    this.tween?.kill();
    this.tween = null;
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
