import { AfterViewInit, Component, DestroyRef, OnDestroy, effect, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { HeroComponent } from '../components/hero.component';
import { AboutComponent } from '../components/about.component';
import { ProjectsComponent } from '../components/projects.component';
import { PricingSlideComponent } from '../components/pricing-slide.component';
import { BookNowComponent } from '../components/book-now.component';
import { DeckNavComponent } from '../components/deck-nav.component';
import { HoleCam, holeForm, holeTransit, mixCam, releaseHoleDriver, setHoleDriver } from '../shared/hole-camera';
import { useMobileUi, useOrbitMode } from '../shared/orbit';
import { coverOn, leaveCover } from '../shared/cover';
import { POSE_ABOUT, POSE_HERO, galleryPose, POSE_PRICING, POSE_PROJECTS, SLIDE_POSES } from '../shared/space';
import { EDIT_PREVIEW } from '../shared/edit-mode';
import { lockFor, restoreFooter } from '../shared/page-transition';
import { CAM_END, CAM_START, DECK_DURATION, DECK_LEAVE, EXIT_END, LEAVE_DURATION, SLIDE_COUNT, deckBusy, deckIndex, deckTransition, setDeckRequester, setDeckTransition } from '../shared/deck';
import { loadGsap, prefersReducedMotion } from '../animations/motion';

/** Góc máy + vị trí các phần trong HỆ TOẠ ĐỘ 3D chung: shared/space.ts. */
const HERO = POSE_HERO;
const ABOUT = POSE_ABOUT;
const PROJECTS = POSE_PROJECTS;
const OUTSIDE = POSE_PRICING;
/** Intro: máy quay ở xa, nghiêng hơn, tiến dần về góc quen thuộc trong lúc vành vật chất hình thành. */
const INTRO: HoleCam = { dist: 26, tilt: 0.42, yaw: 0.7, hx: 0.5, hy: 0.56, dim: 0 };
const POSES = SLIDE_POSES;
/** Rời Home sang Ảnh của bạn: máy quay bay tiếp sau khi phần đang xem tan xong (giây). */
const GALLERY_IN_S = 1.2;
/** Máy quay còn trễ một chút sau đích (làm mượt trong tickHoleCam) → chờ thêm rồi mới đổi trang. */
const CAM_SETTLE_S = 0.35;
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
 * Điện thoại / màn nhỏ: cuộn bình thường; hố đen chỉ nằm sau phần Mở đầu, máy quay đứng yên (không đổi góc theo cuộn).
 */
@Component({
  selector: 'app-home',
  imports: [HeroComponent, AboutComponent, ProjectsComponent, PricingSlideComponent, DeckNavComponent, BookNowComponent],
  template: `
    <!-- Điện thoại: hero là TẤM BÌA (shared/cover.ts) — đang hiện bìa thì chỉ có hero + "Đặt lịch ngay";
         vào trang rồi thì không còn hero (không cuộn ngược về được, bấm logo mới mở lại bìa) -->
    @if (!mobile() || cover()) {
      <app-hero />
    }
    @if (!mobile() || !cover()) {
      <app-about />
      <app-projects />
      <app-pricing-slide />
    }
    <!-- "Đặt lịch ngay" (chỉ ở trang Home; điện thoại: chỉ trên bìa, canh giữa) → phần Bảng giá -->
    @if (!mobile() || cover()) {
      <app-book-now />
    }
    @if (deck()) {
      <app-deck-nav />
    }
  `,
})
export class HomeComponent implements AfterViewInit, OnDestroy {
  readonly deck = useOrbitMode();
  readonly mobile = useMobileUi();
  readonly cover = coverOn;
  private tween?: { kill(): unknown };
  /** Phần xin chuyển tới trong lúc intro chưa xong (vd mở thẳng /#projects). */
  private pending: number | null = null;
  private readonly driver = () => this.cam();
  private leaving: Promise<boolean> | null = null;

  constructor() {
    // Bật / tắt chế độ slide theo kích thước màn hình: khoá cuộn cả trang, ẩn chân trang chung (đã nằm trong phần cuối).
    effect(() => {
      const on = this.deck();
      document.documentElement.classList.toggle('deck-mode', on);
      restoreFooter(); // chân trang bị mờ khi rời Ảnh của bạn: đã ẩn bằng deck-mode / về lại bình thường
      if (on) {
        window.scrollTo({ top: 0, behavior: 'instant' });
        setDeckRequester((i) => this.go(i));
      } else {
        this.tween?.kill();
        setDeckRequester(null);
      }
    });
    const sub = inject(ActivatedRoute).fragment.subscribe((f) => {
      const i = f ? FRAGMENTS[f] : undefined;
      if (i !== undefined && this.deck()) this.go(i);
      // điện thoại: mở thẳng /#mục → bỏ qua bìa, nhảy tới mục đó
      if (i !== undefined && this.mobile() && f) {
        if (coverOn()) leaveCover();
        setTimeout(() => document.getElementById(f === 'booking' ? 'pricing' : f === 'home' ? 'about' : f)?.scrollIntoView({ block: 'start', behavior: 'instant' }), 60);
      }
    });
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  ngAfterViewInit(): void {
    setHoleDriver(this.driver);
  }

  ngOnDestroy(): void {
    releaseHoleDriver(this.driver);
    setDeckRequester(null);
    document.documentElement.classList.remove('deck-mode');
    this.tween?.kill();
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
    // khoá bấm (menu, logo, mọi nút) trong lúc chuyển phần
    if (!prefersReducedMotion()) lockFor(DECK_DURATION);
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

  /**
   * Rời trang Home (canDeactivate, vd bấm "Ảnh của bạn"): máy tính dạng slide → phần đang xem tan thành dây sáng như lúc
   * chuyển phần, máy quay bắt đầu lao vào tâm hố đen (trang Ảnh của bạn lao tiếp); xong mới chuyển trang.
   */
  leave(): Promise<boolean> {
    if (this.leaving) return this.leaving;
    if (!this.deck() || EDIT_PREVIEW || prefersReducedMotion() || holeForm() < 1 || document.body.style.overflow === 'hidden') {
      return Promise.resolve(true);
    }
    const from = deckIndex();
    deckBusy.set(true);
    // máy quay bay THẲNG vào tâm hố đen 1 mạch, xuyên qua lúc đổi trang (trang Ảnh của bạn giữ nguyên đích này)
    const flight = LEAVE_DURATION + GALLERY_IN_S;
    lockFor(flight + CAM_SETTLE_S + 1.4); // khoá bấm tới khi trang Ảnh của bạn hiện xong
    holeTransit(galleryPose(POSES[from]), flight);
    import('./gallery-page.component'); // tải sẵn trang kế trong lúc đang tan → đổi trang không khựng
    const exit = loadGsap().then(
      ({ gsap }) =>
        new Promise<void>((resolve) => {
          const p = { t: 0 };
          this.tween?.kill();
          this.tween = gsap.to(p, {
            t: EXIT_END,
            duration: LEAVE_DURATION,
            ease: 'none',
            onUpdate: () => setDeckTransition(from, DECK_LEAVE, p.t),
            onComplete: () => resolve(),
          });
        }),
    );
    // chỉ đổi trang khi máy quay ĐÃ TỚI đúng chỗ của trang Ảnh của bạn (2 trang không chồng / giật nhau)
    const arrived = new Promise<void>((r) => setTimeout(r, (flight + CAM_SETTLE_S) * 1000));
    this.leaving = Promise.all([exit, arrived]).then(() => true);
    return this.leaving;
  }

  /** Góc máy mong muốn lúc này (nền hố đen làm mượt dần về đó). */
  private cam(): HoleCam {
    let c: HoleCam;
    if (this.deck()) {
      const { from, to, t } = deckTransition();
      if (to === DECK_LEAVE) c = POSES[from]; // rời Home: chuyến bay (holeTransit) điều khiển máy quay
      else if (from === to || t >= 1) c = POSES[to];
      else if (t < CAM_START) c = POSES[from]; // hố đen đứng yên trong lúc phần cũ mờ đi
      else c = mixCam(POSES[from], POSES[to], Math.min(1, (t - CAM_START) / (CAM_END - CAM_START)));
    } else {
      c = HERO; // điện thoại: hố đen chỉ ở phần Mở đầu, máy quay đứng yên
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
}
