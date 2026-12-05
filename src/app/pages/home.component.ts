import { AfterViewInit, Component, ElementRef, OnDestroy, inject } from '@angular/core';
import { HeroComponent } from '../components/hero.component';
import { AboutComponent } from '../components/about.component';
import { ProjectsComponent } from '../components/projects.component';
import { ScheduleComponent } from '../components/schedule.component';
import { HoleCam, mixCam, setHoleDriver } from '../shared/hole-camera';
import { SCENE_STOP, orbitActive } from '../shared/orbit';
import { loadGsap, prefersReducedMotion } from '../animations/motion';

/** Góc máy của hố đen ở từng chặng của trang Home (hx, hy = vị trí tâm hố đen trên màn hình). */
const HERO: HoleCam = { dist: 15, tilt: 0.13, yaw: 0, hx: 0.5, hy: 0.56, dim: 0 };
/** Giới thiệu: lao vào nửa trên — tâm hố đen nằm ngay dưới mép màn hình, vòm sáng phủ kín. */
const ABOUT: HoleCam = { dist: 8.5, tilt: 0.16, yaw: -0.3, hx: 0.5, hy: 1.04, dim: 0.3 };
/** Dự án: chúi xuống nửa dưới — tâm hố đen ở mép trên, vành vật chất trải ngang phía dưới. */
const PROJECTS: HoleCam = { dist: 8.5, tilt: 0.42, yaw: 0.35, hx: 0.5, hy: -0.02, dim: 0.46 };
/** Lịch chụp trở đi: bay ra khỏi hố đen, hố đen lùi xa thành 1 đốm nhỏ. */
const OUTSIDE: HoleCam = { dist: 40, tilt: 0.28, yaw: 0.9, hx: 0.5, hy: 0.32, dim: 0.5 };

/**
 * Trang chủ (/): Mở đầu → Giới thiệu → Dự án → Lịch chụp. Bảng giá + Liên hệ ở trang /bang-gia.
 * Máy tính (bố cục quỹ đạo): CUỘN THEO BƯỚC — mỗi lần lăn chuột / bấm phím xuống, trang tự cuộn chậm (~2–3.5 giây)
 * sang hẳn phần kế (3 lần là hết trang); trong lúc chạy và thêm 0.45 giây sau đó không nhận lệnh cuộn mới,
 * và phải có 1 quãng ngừng lăn (≥ 160ms) mới nhận lệnh tiếp → lăn nhanh / quán tính bàn di chuột không bị nhảy cóc.
 * Từ Lịch chụp cuộn xuống tiếp thì cuộn tự do tới chân trang.
 * Trang này điều khiển máy quay của nền hố đen theo vị trí cuộn: mở đầu nhìn thẳng → zoom nửa trên (Giới thiệu)
 * → zoom nửa dưới (Dự án) → bay ra ngoài (Lịch chụp). Các mục tự lo việc thẻ bay vào / bị hút vào hố đen.
 */
@Component({
  selector: 'app-home',
  imports: [HeroComponent, AboutComponent, ProjectsComponent, ScheduleComponent],
  template: `
    <app-hero />
    <app-about />
    <app-projects />
    <app-schedule />
  `,
})
export class HomeComponent implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** [vị trí cuộn, góc máy] tăng dần; giữa 2 mốc thì nội suy. */
  private keys: [number, HoleCam][] = [[0, HERO]];
  private dirty = true;
  private ro?: ResizeObserver;
  private readonly onResize = () => (this.dirty = true);
  /** Các điểm dừng của cuộn theo bước: Mở đầu, Giới thiệu, Dự án, Lịch chụp. */
  private stops: number[] = [0];
  private animating = false;
  private lockUntil = 0;
  private lastWheel = 0;
  /** lần lăn trước đã được để trình duyệt cuộn tự do (đang cuộn liền mạch xuống chân trang) */
  private nativeFlow = false;
  private tween?: { kill(): unknown };

  ngAfterViewInit(): void {
    this.ro = new ResizeObserver(this.onResize);
    this.ro.observe(this.host.nativeElement);
    addEventListener('resize', this.onResize, { passive: true });
    setHoleDriver(() => this.camAt(scrollY));
    if (prefersReducedMotion()) return;
    addEventListener('wheel', this.onWheel, { passive: false });
    addEventListener('keydown', this.onKey);
  }

  ngOnDestroy(): void {
    setHoleDriver(null);
    this.ro?.disconnect();
    removeEventListener('resize', this.onResize);
    removeEventListener('wheel', this.onWheel);
    removeEventListener('keydown', this.onKey);
    this.tween?.kill();
  }

  /** Đang mở album / ảnh phóng to / khung chat → để nơi đó tự cuộn. */
  private blocked(target: EventTarget | null): boolean {
    if (document.body.style.overflow === 'hidden') return true;
    return target instanceof Element && !!target.closest('.album-backdrop, .lightbox, app-chatbot, input, textarea, select, [contenteditable]');
  }

  private readonly onWheel = (e: WheelEvent): void => {
    if (e.ctrlKey || !orbitActive() || this.blocked(e.target)) return;
    const now = performance.now();
    const gap = now - this.lastWheel;
    this.lastWheel = now;
    const dir = Math.sign(e.deltaY);
    if (!dir) return;
    const ready = !this.animating && now >= this.lockUntil;
    if (!this.step(dir, true)) {
      // cuộn tự do (Lịch chụp → chân trang): không cho quán tính của lần cuộn trước trượt tiếp ngay khi vừa tới nơi
      const last = this.stops[this.stops.length - 1];
      if (scrollY <= last + 4 && !(ready && (gap >= 160 || this.nativeFlow))) {
        e.preventDefault();
        this.nativeFlow = false;
        return;
      }
      this.nativeFlow = true;
      return;
    }
    this.nativeFlow = false;
    e.preventDefault();
    // lệnh mới chỉ nhận khi: không đang chạy, hết thời gian khoá, và người dùng đã ngừng lăn 1 chút
    if (ready && gap >= 160) this.step(dir, false);
  };

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.altKey || e.metaKey || !orbitActive() || this.blocked(e.target)) return;
    const down = e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey && !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement));
    const up = e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey);
    if (!down && !up) return;
    const dir = down ? 1 : -1;
    if (!this.step(dir, true)) return;
    e.preventDefault();
    if (!this.animating && performance.now() >= this.lockUntil && !e.repeat) this.step(dir, false);
  };

  /**
   * Tìm điểm dừng kế theo hướng dir. check = true: chỉ trả lời "cuộn theo bước có xử lý lệnh này không"
   * (false = để trình duyệt cuộn bình thường, vd từ Lịch chụp xuống chân trang). check = false: chạy tới đó.
   */
  private step(dir: number, check: boolean): boolean {
    if (this.dirty) this.measure();
    const y = scrollY;
    const last = this.stops[this.stops.length - 1];
    if (y > last + 4) return false; // đang ở vùng chân trang: cuộn tự do (cuộn lên tới Lịch chụp thì lại theo bước)
    const target = dir > 0 ? this.stops.find((s) => s > y + 4) : [...this.stops].reverse().find((s) => s < y - 4);
    if (target === undefined) return dir < 0 ? false : this.animating;
    if (check) return true;
    void this.go(target);
    return true;
  }

  /** Cuộn chậm tới điểm dừng (GSAP), hiệu ứng hút / bay vào chạy theo vị trí cuộn trong lúc đó. */
  private async go(target: number): Promise<void> {
    this.animating = true;
    const { gsap } = await loadGsap();
    const from = scrollY;
    const proxy = { y: from };
    const dist = Math.abs(target - from);
    this.tween?.kill();
    this.tween = gsap.to(proxy, {
      y: target,
      duration: Math.min(3.6, 1.2 + dist / 900),
      ease: 'sine.inOut',
      onUpdate: () => window.scrollTo({ top: proxy.y, behavior: 'instant' }),
      onComplete: () => {
        this.animating = false;
        this.lockUntil = performance.now() + 450;
      },
    });
  }

  /** Đo vị trí các mục (chỉ khi kích thước trang đổi). Cảnh ghim: bay vào 0–42%, dừng ở 50%, bị hút 58–100%. */
  private measure(): void {
    this.dirty = false;
    const vh = innerHeight || 1;
    const box = (id: string) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const top = el.getBoundingClientRect().top + scrollY;
      return { top, span: Math.max(0, el.offsetHeight - vh) };
    };
    const about = box('about');
    const projects = box('projects-scene');
    const schedule = box('schedule');
    const hero = document.getElementById('home')?.offsetHeight ?? vh;
    // Hố đen ĐỨNG YÊN ở góc của chặng suốt lúc nội dung bị hút; chỉ chuyển sang góc của chặng kế trong lúc
    // nội dung mới bay vào. Mở đầu: chữ bị hút ở 6% → 86% chiều cao phần mở đầu.
    const keys: [number, HoleCam][] = [
      [0, HERO],
      [hero * 0.86, HERO],
    ];
    // Cảnh ghim (máy tính): bay vào 0–42% (máy quay chuyển về góc của chặng), giữ tới hết pha bị hút (58–100%).
    // Điện thoại (không ghim): chỉ đổi góc theo mục.
    const pinned = orbitActive();
    if (about) {
      if (pinned) keys.push([about.top + about.span * 0.4, ABOUT], [about.top + about.span, ABOUT]);
      else keys.push([about.top, ABOUT], [about.top + about.span, ABOUT]);
    }
    if (projects) {
      if (pinned) keys.push([projects.top + projects.span * 0.4, PROJECTS], [projects.top + projects.span, PROJECTS]);
      else keys.push([projects.top + projects.span * 0.16, PROJECTS], [projects.top + projects.span, PROJECTS]);
    }
    if (schedule) keys.push([schedule.top - vh * 0.15, OUTSIDE]);
    // điểm dừng của cuộn theo bước
    const maxY = document.documentElement.scrollHeight - vh;
    this.stops = [0];
    if (about) this.stops.push(about.top + about.span * SCENE_STOP);
    if (projects) this.stops.push(projects.top + projects.span * SCENE_STOP);
    if (schedule) this.stops.push(Math.min(schedule.top, maxY));
    this.stops = this.stops.map(Math.round);
    // mốc luôn tăng dần (phòng khi mục bị ẩn / quá ngắn)
    for (let i = 1; i < keys.length; i++) keys[i][0] = Math.max(keys[i][0], keys[i - 1][0] + 1);
    this.keys = keys;
  }

  private camAt(y: number): HoleCam {
    if (this.dirty) this.measure();
    const k = this.keys;
    if (y <= k[0][0]) return k[0][1];
    for (let i = 1; i < k.length; i++) {
      if (y <= k[i][0]) return mixCam(k[i - 1][1], k[i][1], (y - k[i - 1][0]) / (k[i][0] - k[i - 1][0]));
    }
    return k[k.length - 1][1];
  }
}
