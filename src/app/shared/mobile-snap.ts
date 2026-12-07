import { loadGsap } from '../animations/motion';

/** 4 phần chính của Home (bố cục cuộn: điện thoại / màn nhỏ). */
const IDS = ['home', 'about', 'projects-scene', 'pricing'];
/** Thời gian 1 lần chuyển phần (giây) — chậm rãi như trang dạng slide trên máy tính. */
export const SNAP_S = 2.4;
/** Kéo quá mép phần bao nhiêu px thì chuyển phần. */
const PULL = 36;
/** Sau khi nhấc tay / lăn chuột bao lâu (ms) thì cuộn còn được coi là do khách (quán tính). */
const MOMENTUM_MS = 1500;
const KEYS = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' ', 'Home', 'End']);

/**
 * Home bố cục cuộn (điện thoại): trang chia làm 4 phần (Mở đầu · Giới thiệu · Dự án · Bảng giá).
 * - Trong 1 phần: cuộn bình thường; cuộn (kể cả quán tính) dừng ở mép phần.
 * - Đang ở mép mà vuốt / lăn tiếp → tự cuộn chậm sang phần kế / phần trước (GSAP, SNAP_S giây);
 *   xuống thì tới ĐẦU phần kế, lên thì tới CUỐI phần trước.
 * - Trong lúc chuyển: chặn mọi thao tác cuộn (vuốt, lăn chuột, phím) cho tới khi chuyển xong.
 * - Cuộn do code (nút "Đặt lịch ngay", link #mục, scrollIntoView) không bị chặn.
 */
export class MobileSnap {
  private cur = 0;
  private busy = false;
  private touching = false;
  private moved = false;
  /** Cử chỉ hiện tại đã dùng để chuyển phần → bỏ phần còn lại của cử chỉ. */
  private used = false;
  private startY = 0;
  private startX = 0;
  private lastY = 0;
  private pull = 0;
  private lastInput = 0;
  /** Lăn chuột: chặn tới khi ngừng lăn (quán tính bàn di chuột) sau lần chuyển. */
  private wheelLockUntil = 0;
  private tween?: { kill(): unknown };
  private destroyed = false;

  constructor() {
    addEventListener('touchstart', this.onStart, { passive: true });
    addEventListener('touchmove', this.onMove, { passive: false });
    addEventListener('touchend', this.onEnd, { passive: true });
    addEventListener('touchcancel', this.onEnd, { passive: true });
    addEventListener('wheel', this.onWheel, { passive: false });
    addEventListener('keydown', this.onKey);
    addEventListener('scroll', this.onScroll, { passive: true });
    this.cur = this.sectionAt(scrollY);
  }

  destroy(): void {
    this.destroyed = true;
    this.tween?.kill();
    removeEventListener('touchstart', this.onStart);
    removeEventListener('touchmove', this.onMove);
    removeEventListener('touchend', this.onEnd);
    removeEventListener('touchcancel', this.onEnd);
    removeEventListener('wheel', this.onWheel);
    removeEventListener('keydown', this.onKey);
    removeEventListener('scroll', this.onScroll);
  }

  /** Mép trên của các phần (toạ độ trang) + vị trí cuộn lớn nhất. */
  private tops(): number[] {
    return IDS.map((id, i) => {
      const el = document.getElementById(id);
      return el ? el.getBoundingClientRect().top + scrollY : i === 0 ? 0 : Infinity;
    });
  }

  /** Khoảng cuộn được của phần i: [đầu phần, cuối phần - chiều cao màn]. */
  private range(i: number, t = this.tops()): [number, number] {
    const max = document.documentElement.scrollHeight - innerHeight;
    const lo = Math.min(Math.max(0, t[i]), max);
    const end = i + 1 < t.length && isFinite(t[i + 1]) ? t[i + 1] : max + innerHeight;
    return [lo, Math.min(max, Math.max(lo, end - innerHeight))];
  }

  private sectionAt(y: number): number {
    const t = this.tops();
    let k = 0;
    for (let i = 0; i < t.length; i++) if (t[i] <= y + 4) k = i;
    return k;
  }

  /** Cửa sổ album / ảnh phóng to đang mở → không can thiệp. */
  private blocked(): boolean {
    return document.body.style.overflow === 'hidden';
  }

  private userDriven(): boolean {
    return this.touching || performance.now() - this.lastInput < MOMENTUM_MS;
  }

  private readonly onStart = (e: TouchEvent) => {
    this.touching = true;
    this.moved = false;
    this.used = false;
    this.pull = 0;
    this.startY = this.lastY = e.touches[0]?.clientY ?? 0;
    this.startX = e.touches[0]?.clientX ?? 0;
    if (!this.busy) this.cur = this.sectionAt(scrollY);
  };

  private readonly onMove = (e: TouchEvent) => {
    const tch = e.touches[0];
    if (!tch || this.blocked() || e.touches.length > 1) return;
    if (this.busy || this.used) {
      if (e.cancelable) e.preventDefault();
      return;
    }
    const y = tch.clientY;
    const dy = this.lastY - y; // > 0: vuốt lên = cuộn xuống
    this.lastY = y;
    if (Math.abs(y - this.startY) > 8) this.moved = true;
    // vuốt ngang (hàng album) → không đụng tới
    if (Math.abs(tch.clientX - this.startX) > Math.abs(y - this.startY)) return;
    const dir = this.edge(dy);
    if (!dir) {
      this.pull = 0;
      return;
    }
    if (e.cancelable) e.preventDefault();
    this.pull += Math.abs(dy);
    if (this.pull > PULL) {
      this.used = true;
      this.go(dir);
    }
  };

  private readonly onEnd = (e: TouchEvent) => {
    if (e.touches.length) return;
    this.touching = false;
    if (this.moved) this.lastInput = performance.now(); // chỉ vuốt mới tính (chạm để bấm nút thì không)
  };

  private readonly onWheel = (e: WheelEvent) => {
    if (this.blocked() || e.ctrlKey) return;
    const now = performance.now();
    if (this.busy || now < this.wheelLockUntil) {
      // lăn tiếp (quán tính bàn di chuột) → chặn tới khi ngừng lăn 0.4 giây
      if (!this.busy) this.wheelLockUntil = now + 400;
      e.preventDefault();
      return;
    }
    this.lastInput = now;
    this.cur = this.sectionAt(scrollY);
    const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1;
    const dir = this.edge(e.deltaY * unit);
    if (!dir) return;
    e.preventDefault();
    this.go(dir);
  };

  private readonly onKey = (e: KeyboardEvent) => {
    if (!this.busy || !KEYS.has(e.key)) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    e.preventDefault();
  };

  /** Đang ở mép phần theo hướng cuộn dy → hướng chuyển (1 / -1), không thì 0. */
  private edge(dy: number): 0 | 1 | -1 {
    if (!dy) return 0;
    const [lo, hi] = this.range(this.cur);
    if (dy > 0 && this.cur < IDS.length - 1 && scrollY >= hi - 2) return 1;
    if (dy < 0 && this.cur > 0 && scrollY <= lo + 2) return -1;
    return 0;
  }

  private readonly onScroll = () => {
    if (this.busy || this.blocked()) return;
    if (!this.userDriven()) {
      this.cur = this.sectionAt(scrollY); // cuộn do code (link, nút) → cập nhật phần đang xem
      return;
    }
    // vuốt mạnh / quán tính vượt mép phần → dừng đúng ở mép (vuốt tiếp mới chuyển phần)
    const [lo, hi] = this.range(this.cur);
    if (scrollY > hi + 1) window.scrollTo({ top: hi, behavior: 'instant' });
    else if (scrollY < lo - 1) window.scrollTo({ top: lo, behavior: 'instant' });
  };

  private async go(dir: 1 | -1): Promise<void> {
    const next = this.cur + dir;
    if (this.busy || next < 0 || next >= IDS.length) return;
    this.busy = true;
    const t = this.tops();
    const [lo, hi] = this.range(next, t);
    const target = dir > 0 ? lo : hi;
    const { gsap } = await loadGsap();
    if (this.destroyed) return;
    const p = { y: scrollY };
    this.tween?.kill();
    this.tween = gsap.to(p, {
      y: target,
      duration: SNAP_S,
      ease: 'power2.inOut',
      onUpdate: () => window.scrollTo({ top: p.y, behavior: 'instant' }),
      onComplete: () => {
        this.cur = next;
        this.busy = false;
        this.lastInput = 0;
        this.wheelLockUntil = performance.now() + 400;
      },
    });
  }
}
