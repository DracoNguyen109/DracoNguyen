import { Component, ElementRef, ViewEncapsulation, HostListener, OnDestroy, inject, output, signal, viewChild } from '@angular/core';
import { BlackHoleComponent } from '../../components/black-hole.component';
import { AdminApiService } from '../../services/admin-api.service';
import { HoleCam, coverHole, mixCam, onHoleReady, releaseHoleDriver, setHoleDriver, setHoleForm } from '../../shared/hole-camera';
import { POSE_HERO } from '../../shared/space';
import { loadGsap, prefersReducedMotion, useMotion } from '../../animations/motion';

/** Góc máy lúc hố đen bắt đầu hình thành (giống intro trang Home). */
const INTRO: HoleCam = { dist: 26, tilt: 0.42, yaw: 0.7, hx: 0.5, hy: 0.56, dim: 0 };
/** Intro trang Home dài 4.6 giây; ở đây chạy tới giây này rồi "đơ" (dừng vẽ hẳn). */
const FULL_S = 4.6;
const FREEZE_AT_S = 2.9;
/** Điện thoại: giữ 2 ngón tay trên màn hình chừng này thì bắt đầu nhận mật khẩu. */
const TOUCH_HOLD_MS = 800;

/**
 * Cổng đăng nhập ẨN của trang /expired (thay cho form đăng nhập).
 * - Vào trang: intro hố đen hình thành như trang Home nhưng dừng giữa chừng, không còn gì chuyển động / hiện ra (như bị đơ).
 * - Máy tính: giữ Ctrl (Mac: Cmd) + bấm chuột trái → bắt đầu nhận mật khẩu, KHÔNG hiện gì. Gõ mật khẩu rồi Enter → vòng loading.
 *   Đúng → vào trang quản trị. Sai → vòng loading tắt, không báo gì; muốn thử lại phải Ctrl + bấm lại.
 * - Điện thoại: giữ 2 ngón tay ~1 giây rồi nhấc ra → bàn phím hiện ra (ô nhập vô hình), gõ mật khẩu rồi Enter / Go.
 */
@Component({
  selector: 'app-admin-gate',
  imports: [BlackHoleComponent],
  template: `
    <app-black-hole />
    <input
      #touchInput
      class="sink"
      type="text"
      tabindex="-1"
      aria-hidden="true"
      autocomplete="off"
      autocapitalize="off"
      autocorrect="off"
      spellcheck="false"
      (input)="onTouchInput()"
      (keydown.enter)="$event.preventDefault(); submit()"
      (blur)="onTouchBlur()"
    />
    <div class="spin-wrap" [class.on]="busy()" aria-hidden="true"><span #spinner class="spinner"></span></div>
  `,
  // không đóng gói CSS: cần ẩn đốm sáng nền + thông báo cập nhật (nằm ngoài component) khi cổng đang hiện
  encapsulation: ViewEncapsulation.None,
  styles: `
    body:has(app-admin-gate) :is(app-ambient, app-update-notice) { display: none; }
    app-admin-gate { position: fixed; inset: 0; display: block; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: none; }
    /* ô nhập vô hình chỉ để bàn phím điện thoại hiện ra (16px: iOS không tự phóng to trang) */
    app-admin-gate .sink { position: fixed; top: 0; left: 0; width: 1px; height: 1px; padding: 0; border: 0; opacity: 0; font-size: 16px; color: transparent; background: transparent; caret-color: transparent; pointer-events: none; }
    app-admin-gate .spin-wrap { position: fixed; inset: 0; display: none; place-items: center; pointer-events: none; }
    app-admin-gate .spin-wrap.on { display: grid; }
    app-admin-gate .spinner { width: 34px; height: 34px; border-radius: 50%; border: 2px solid var(--border); border-top-color: var(--primary-light); box-shadow: var(--glow); }
  `,
})
export class AdminGateComponent implements OnDestroy {
  private readonly api = inject(AdminApiService);
  private readonly motion = useMotion();
  private readonly touchInput = viewChild.required<ElementRef<HTMLInputElement>>('touchInput');
  private readonly spinner = viewChild.required<ElementRef<HTMLElement>>('spinner');

  /** Đăng nhập xong; true = mật khẩu ngắn (admin hiện cảnh báo). */
  readonly entered = output<boolean>();
  readonly busy = signal(false);

  private armed = false;
  private typed = '';
  private progress = 0;
  private readonly driver = () => mixCam(INTRO, POSE_HERO, this.progress);

  constructor() {
    setHoleForm(0);
    setHoleDriver(this.driver);
    if (prefersReducedMotion()) {
      this.setTime(FREEZE_AT_S);
      return;
    }
    onHoleReady(() => this.play());
  }

  ngOnDestroy(): void {
    coverHole(false);
    releaseHoleDriver(this.driver);
    setHoleForm(1);
  }

  /** Tiến độ intro theo đúng nhịp của trang Home (sine.inOut trong 4.6 giây). */
  private setTime(s: number): void {
    const x = Math.min(1, s / FULL_S);
    const f = -(Math.cos(Math.PI * x) - 1) / 2;
    this.progress = f;
    setHoleForm(f);
  }

  private async play(): Promise<void> {
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;
    const clock = { s: 0 };
    this.motion.add(
      gsap.to(clock, {
        s: FREEZE_AT_S,
        duration: FREEZE_AT_S,
        ease: 'none',
        onUpdate: () => this.setTime(clock.s),
        // "đơ": dừng vẽ hẳn, khung hình cuối đứng yên
        onComplete: () => coverHole(true),
      }),
    );
  }

  // ---------- Máy tính: Ctrl + bấm chuột trái ----------
  @HostListener('mousedown', ['$event'])
  onMouseDown(e: MouseEvent): void {
    // ô nhập điện thoại đang mở: không để cú bấm làm mất focus (bàn phím đóng)
    if (document.activeElement === this.touchInput().nativeElement) e.preventDefault();
    if (e.button !== 0 || !(e.ctrlKey || e.metaKey) || this.busy()) return;
    e.preventDefault();
    this.arm();
  }

  @HostListener('contextmenu', ['$event'])
  onContextMenu(e: Event): void {
    e.preventDefault();
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (!this.armed || this.busy() || e.target === this.touchInput().nativeElement) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      this.submit();
    } else if (e.key === 'Escape') {
      this.disarm();
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      this.typed = this.typed.slice(0, -1);
    } else if (e.key.length === 1) {
      e.preventDefault();
      this.typed += e.key;
    }
  }

  // ---------- Điện thoại: giữ 2 ngón tay ----------
  private holdStart = 0;
  private holdPts: { x: number; y: number }[] = [];

  @HostListener('touchstart', ['$event'])
  onTouchStart(e: TouchEvent): void {
    if (e.touches.length === 2 && !this.busy()) {
      this.holdStart = performance.now();
      this.holdPts = [...e.touches].map((t) => ({ x: t.clientX, y: t.clientY }));
    } else if (e.touches.length > 2) {
      this.holdStart = 0;
    }
  }

  @HostListener('touchmove', ['$event'])
  onTouchMove(e: TouchEvent): void {
    if (!this.holdStart) return;
    // ngón tay thật luôn rung nhẹ: chỉ huỷ khi trượt hẳn (> 40px)
    const moved = [...e.touches].some((t, k) => {
      const p = this.holdPts[k];
      return p && Math.hypot(t.clientX - p.x, t.clientY - p.y) > 40;
    });
    if (moved) this.holdStart = 0;
  }

  @HostListener('touchend', ['$event'])
  onTouchEnd(e: TouchEvent): void {
    const input = this.touchInput().nativeElement;
    // ô nhập đang mở: chạm thêm vào nền không được làm mất bàn phím
    if (document.activeElement === input) e.preventDefault();
    if (!this.holdStart || e.touches.length) return;
    const held = performance.now() - this.holdStart >= TOUCH_HOLD_MS;
    this.holdStart = 0;
    if (!held) return;
    // chặn cú bấm chuột giả lập sau khi nhấc tay (nó làm ô nhập mất focus → bàn phím đóng ngay)
    e.preventDefault();
    // focus phải nằm ngay trong cú chạm thì bàn phím mới hiện
    this.arm();
    input.value = '';
    input.focus({ preventScroll: true });
  }

  onTouchInput(): void {
    if (this.armed) this.typed = this.touchInput().nativeElement.value;
  }

  onTouchBlur(): void {
    if (!this.busy()) this.disarm();
  }

  // ---------- Đăng nhập ----------
  private arm(): void {
    this.armed = true;
    this.typed = '';
  }

  private disarm(): void {
    this.armed = false;
    this.typed = '';
    const input = this.touchInput().nativeElement;
    input.value = '';
  }

  async submit(): Promise<void> {
    const password = this.typed;
    if (!this.armed || !password || this.busy()) return;
    this.disarm();
    this.touchInput().nativeElement.blur();
    this.busy.set(true);
    this.spin();
    try {
      const { weakPassword } = await this.api.login(password);
      this.entered.emit(weakPassword);
    } catch {
      // sai mật khẩu / lỗi: không báo gì cả
    } finally {
      this.busy.set(false);
    }
  }

  private spinning = false;
  private async spin(): Promise<void> {
    if (this.spinning) return;
    this.spinning = true;
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;
    this.motion.add(gsap.to(this.spinner().nativeElement, { rotation: 360, duration: 0.9, ease: 'none', repeat: -1 }));
  }
}
