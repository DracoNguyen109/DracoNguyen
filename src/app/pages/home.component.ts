import { AfterViewInit, Component, ElementRef, OnDestroy, inject } from '@angular/core';
import { HeroComponent } from '../components/hero.component';
import { AboutComponent } from '../components/about.component';
import { ProjectsComponent } from '../components/projects.component';
import { ScheduleComponent } from '../components/schedule.component';
import { HoleCam, mixCam, setHoleDriver } from '../shared/hole-camera';

/** Góc máy của hố đen ở từng chặng của trang Home (hx, hy = vị trí tâm hố đen trên màn hình). */
const HERO: HoleCam = { dist: 15, tilt: 0.13, yaw: 0, hx: 0.5, hy: 0.56, dim: 0 };
/** Giới thiệu: lao vào nửa trên — tâm hố đen nằm ngay dưới mép màn hình, vòm sáng phủ kín. */
const ABOUT: HoleCam = { dist: 8.5, tilt: 0.16, yaw: -0.3, hx: 0.5, hy: 1.04, dim: 0.3 };
/** Dự án: chúi xuống nửa dưới — tâm hố đen ở mép trên, vành vật chất trải ngang phía dưới. */
const PROJECTS: HoleCam = { dist: 8.5, tilt: 0.42, yaw: 0.35, hx: 0.5, hy: -0.02, dim: 0.46 };
/** Lịch chụp trở đi: bay ra khỏi hố đen, hố đen lùi xa thành 1 đốm nhỏ. */
const OUTSIDE: HoleCam = { dist: 40, tilt: 0.28, yaw: 0.9, hx: 0.5, hy: 0.32, dim: 0.5 };

/**
 * Trang chủ (/): Mở đầu → Giới thiệu (+ Kinh nghiệm) → Dự án → Lịch chụp. Bảng giá + Liên hệ ở trang /bang-gia.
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

  ngAfterViewInit(): void {
    this.ro = new ResizeObserver(this.onResize);
    this.ro.observe(this.host.nativeElement);
    addEventListener('resize', this.onResize, { passive: true });
    setHoleDriver(() => this.camAt(scrollY));
  }

  ngOnDestroy(): void {
    setHoleDriver(null);
    this.ro?.disconnect();
    removeEventListener('resize', this.onResize);
  }

  /** Đo vị trí các mục (chỉ khi kích thước trang đổi). Cảnh ghim: bay vào 0–16%, giữ, bị hút 84–100%. */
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
    const keys: [number, HoleCam][] = [[0, HERO]];
    if (about) keys.push([about.top, ABOUT], [about.top + about.span, ABOUT]);
    if (projects) keys.push([projects.top + projects.span * 0.16, PROJECTS], [projects.top + projects.span, PROJECTS]);
    if (schedule) keys.push([schedule.top - vh * 0.15, OUTSIDE]);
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
