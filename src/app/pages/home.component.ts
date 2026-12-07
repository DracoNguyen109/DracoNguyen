import { AfterViewInit, Component, DestroyRef, ElementRef, OnDestroy, effect, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { HeroComponent } from '../components/hero.component';
import { AboutComponent } from '../components/about.component';
import { ProjectsComponent } from '../components/projects.component';
import { PricingSlideComponent } from '../components/pricing-slide.component';
import { BookNowComponent } from '../components/book-now.component';
import { DeckNavComponent } from '../components/deck-nav.component';
import { HoleCam, holeForm, mixCam, setHoleDriver } from '../shared/hole-camera';
import { useOrbitMode } from '../shared/orbit';
import { POSE_ABOUT, POSE_HERO, POSE_PRICING, POSE_PROJECTS, SLIDE_POSES } from '../shared/space';
import { CAM_END, CAM_START, DECK_DURATION, SLIDE_COUNT, deckBusy, deckIndex, deckTransition, setDeckRequester, setDeckTransition } from '../shared/deck';
import { loadGsap, prefersReducedMotion } from '../animations/motion';
import { MobileSnap } from '../shared/mobile-snap';
import { EDIT_PREVIEW } from '../shared/edit-mode';

/** Góc máy + vị trí các phần trong HỆ TOẠ ĐỘ 3D chung: shared/space.ts. */
const HERO = POSE_HERO;
const ABOUT = POSE_ABOUT;
const PROJECTS = POSE_PROJECTS;
const OUTSIDE = POSE_PRICING;
/** Intro: máy quay ở xa, nghiêng hơn, tiến dần về góc quen thuộc trong lúc vành vật chất hình thành. */
const INTRO: HoleCam = { dist: 26, tilt: 0.42, yaw: 0.7, hx: 0.5, hy: 0.56, dim: 0 };
const POSES = SLIDE_POSES;
/** Dấu # trên địa chỉ → phần tương ứng (vd nút "Dự án", link từ trang khác). */
const FRAGMENTS: Record<string, number> = { home: 0, about: 1, experience: 1, projects: 2, pricing: 3, booking: 3 };

/**
 * Trang chủ (/): Mở đầu → Giới thiệu → Dự án → Bảng giá (gói + đặt lịch, components/pricing-slide.component.ts).
 *
 * Máy tính (màn ≥ 1100×660, có chuột, không giảm chuyển động): TRANG DẠNG SLIDE (shared/deck.ts) — trang không cuộn,
 * mỗi phần là 1 tấm phẳng ĐẶT CỐ ĐỊNH trong không gian quanh hố đen (shared/space.ts); chuyển phần = máy quay bay tới
 * chỗ của phần đó (phần cũ vẫn nằm yên chỗ cũ, ra khỏi khung nhìn / máy quay bay xuyên qua).
 * mỗi phần chiếm trọn màn hình, chỉ chuyển phần bằng nút ˄ / ˅ ở đáy (deck-nav). 1 lần chuyển ~3.4 giây:
 * phần cũ bị hút vào hố đen (hố đứng yên) → máy quay đổi góc → phần mới bay vào từ bên phải (Mở đầu: hiện ra tại chỗ).
 * Phần Dự án vẫn lăn chuột được nếu có nhiều thể loại con, nhưng chỉ để xem thêm các vòng album.
 *
 * Điện thoại / màn nhỏ: cuộn trong từng phần, giữa 4 phần thì tự chuyển chậm rãi (shared/mobile-snap.ts); góc máy đổi theo vị trí cuộn.
 */
@Component({
  selector: 'app-home',
  imports: [HeroComponent, AboutComponent, ProjectsComponent, PricingSlideComponent, DeckNavComponent, BookNowComponent],
  template: `
    <app-hero />
    <app-about />
    <app-projects />
    <app-pricing-slide />
    <!-- "Đặt lịch ngay" góc dưới trái (chỉ ở trang Home) → phần Bảng giá -->
    <app-book-now />
    @if (deck()) {
      <app-deck-nav />
    }
  `,
})
export class HomeComponent implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly deck = useOrbitMode();
  /** Điện thoại: [vị trí cuộn, góc máy] tăng dần; giữa 2 mốc thì nội suy. */
  private keys: [number, HoleCam][] = [[0, HERO]];
  private dirty = true;
  private ro?: ResizeObserver;
  private readonly onResize = () => (this.dirty = true);
  private tween?: { kill(): unknown };
  private snap?: MobileSnap;
  /** Phần xin chuyển tới trong lúc intro chưa xong (vd mở thẳng /#projects). */
  private pending: number | null = null;

  constructor() {
    // Bật / tắt chế độ slide theo kích thước màn hình: khoá cuộn cả trang, ẩn chân trang chung (đã nằm trong phần cuối).
    effect(() => {
      const on = this.deck();
      document.documentElement.classList.toggle('deck-mode', on);
      if (on) {
        window.scrollTo({ top: 0, behavior: 'instant' });
        setDeckRequester((i) => this.go(i));
      } else {
        this.tween?.kill();
        setDeckRequester(null);
      }
      // điện thoại / màn nhỏ: chia 4 phần, chuyển phần chậm rãi + chặn thao tác trong lúc chuyển (shared/mobile-snap.ts)
      this.snap?.destroy();
      this.snap = !on && !prefersReducedMotion() && !EDIT_PREVIEW ? new MobileSnap() : undefined;
    });
    const sub = inject(ActivatedRoute).fragment.subscribe((f) => {
      const i = f ? FRAGMENTS[f] : undefined;
      if (i !== undefined && this.deck()) this.go(i);
    });
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  ngAfterViewInit(): void {
    this.ro = new ResizeObserver(this.onResize);
    this.ro.observe(this.host.nativeElement);
    addEventListener('resize', this.onResize, { passive: true });
    setHoleDriver(() => this.cam());
  }

  ngOnDestroy(): void {
    setHoleDriver(null);
    setDeckRequester(null);
    document.documentElement.classList.remove('deck-mode');
    this.ro?.disconnect();
    removeEventListener('resize', this.onResize);
    this.tween?.kill();
    this.snap?.destroy();
  }

  /** Chuyển sang phần i: phần đang xem bị hút → máy quay đổi góc → phần i bay vào. Đang chuyển thì bỏ qua. */
  private async go(i: number): Promise<void> {
    const from = deckIndex();
    if (i < 0 || i >= SLIDE_COUNT || i === from || deckBusy()) return;
    // intro chưa xong (chữ phần mở đầu chưa hiện hết) → chờ rồi mới chuyển
    if (holeForm() < 1) {
      this.pending = i;
      return;
    }
    // đang mở album / ảnh phóng to → đóng trước (không chuyển phần sau lưng cửa sổ)
    if (document.body.style.overflow === 'hidden') return;
    deckBusy.set(true);
    deckIndex.set(i);
    if (prefersReducedMotion()) {
      setDeckTransition(i, i, 1);
      deckBusy.set(false);
      return;
    }
    const { gsap } = await loadGsap();
    const p = { t: 0 };
    this.tween?.kill();
    this.tween = gsap.to(p, {
      t: 1,
      duration: DECK_DURATION,
      ease: 'none', // nhịp hút / bay vào đã có đường cong riêng cho từng mảnh
      onUpdate: () => setDeckTransition(from, i, p.t),
      onComplete: () => {
        setDeckTransition(i, i, 1);
        deckBusy.set(false);
      },
    });
  }

  /** Góc máy mong muốn lúc này (nền hố đen làm mượt dần về đó). */
  private cam(): HoleCam {
    let c: HoleCam;
    if (this.deck()) {
      const { from, to, t } = deckTransition();
      if (from === to || t >= 1) c = POSES[to];
      else if (t < CAM_START) c = POSES[from]; // hố đen đứng yên trong lúc phần cũ mờ đi
      else c = mixCam(POSES[from], POSES[to], Math.min(1, (t - CAM_START) / (CAM_END - CAM_START)));
    } else {
      c = this.camAt(scrollY);
    }
    const f = holeForm();
    if (f < 1) {
      c = mixCam(INTRO, c, f);
    } else if (this.pending !== null) {
      const i = this.pending;
      this.pending = null;
      queueMicrotask(() => this.go(i));
    }
    return c;
  }

  /** Điện thoại: đo vị trí các mục (chỉ khi kích thước trang đổi). */
  private measure(): void {
    this.dirty = false;
    const vh = innerHeight || 1;
    const top = (id: string) => {
      const el = document.getElementById(id);
      return el ? el.getBoundingClientRect().top + scrollY : null;
    };
    const hero = document.getElementById('home')?.offsetHeight ?? vh;
    const keys: [number, HoleCam][] = [
      [0, HERO],
      [hero * 0.86, HERO],
    ];
    const about = top('about');
    const projects = top('projects-scene');
    const pricing = top('pricing');
    if (about !== null) keys.push([about, ABOUT]);
    if (projects !== null) keys.push([projects, PROJECTS]);
    if (pricing !== null) keys.push([pricing - vh * 0.15, OUTSIDE]);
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
