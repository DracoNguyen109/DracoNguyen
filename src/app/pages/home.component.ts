import { AfterViewInit, Component, DestroyRef, OnDestroy, effect, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { HeroComponent } from '../components/hero.component';
import { AboutComponent } from '../components/about.component';
import { ProjectsComponent } from '../components/projects.component';
import { PricingSlideComponent } from '../components/pricing-slide.component';
import { BookNowComponent } from '../components/book-now.component';
import { DeckNavComponent } from '../components/deck-nav.component';
import { HoleCam, holeForm, mixCam, releaseHoleDriver, setHoleDriver, snapHoleCam } from '../shared/hole-camera';
import { EDIT_PREVIEW } from '../shared/edit-mode';
import { useMobileUi, useOrbitMode } from '../shared/orbit';
import { coverOn, leaveCover } from '../shared/cover';
import { POSE_ABOUT, POSE_HERO, POSE_PRICING, POSE_PROJECTS, SLIDE_POSES } from '../shared/space';
import { holdLock, onLockTap, restoreFooter } from '../shared/page-transition';

/** Bấm lên màn hình lúc chuyển phần → phần còn lại chạy nhanh gấp chừng này lần. */
const TAP_SPEED = 2.5;
import { CAM_END, CAM_START, DECK_DURATION, DECK_LEAVE, SLIDE_COUNT, deckBusy, deckIndex, deckTransition, setDeckRequester, setDeckTransition } from '../shared/deck';
import { loadGsap, prefersReducedMotion } from '../animations/motion';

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
    <!-- "Đặt lịch ngay" (chỉ ở trang Home, chỉ máy tính; điện thoại / màn dọc KHÔNG có: chỗ đó là "Khám phá" của hero) → phần Bảng giá -->
    @if (!mobile()) {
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
  /** Mở khoá bấm của lần chuyển phần đang chạy. */
  private unlock?: () => void;
  /** Phần xin chuyển tới trong lúc intro chưa xong (vd mở thẳng /#projects). */
  private pending: number | null = null;
  private readonly driver = () => this.cam();

  constructor() {
    // Vào lại Home từ trang khác (không phải intro lúc mới mở web): máy quay ĐÃ Ở SẴN góc Mở đầu, không bay từ góc cũ về.
    if (holeForm() >= 1 && !EDIT_PREVIEW) snapHoleCam(this.cam());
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
    onLockTap(null);
    this.unlock?.();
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
    // khoá bấm (menu, logo, mọi nút) tới khi chuyển phần xong
    this.unlock?.();
    const unlock = (this.unlock = holdLock());
    setTimeout(unlock, DECK_DURATION * 1000 + 1500); // dự phòng: không bao giờ khoá mãi
    const { gsap } = await loadGsap();
    const p = { t: 0 };
    this.tween?.kill();
    const tween = gsap.to(p, {
      t: 1,
      duration: DECK_DURATION,
      ease: 'none', // nhịp hút / bay vào đã có đường cong riêng cho từng mảnh
      onUpdate: () => setDeckTransition(from, i, p.t),
      onComplete: () => {
        setDeckTransition(i, i, 1);
        deckBusy.set(false);
        onLockTap(null);
        unlock();
      },
    });
    this.tween = tween;
    // bấm lên màn hình 1 lần trong lúc chuyển → phần còn lại chạy nhanh gấp TAP_SPEED (không bỏ qua);
    // tăng tốc êm trong 0.25 giây để không giật
    onLockTap(() => {
      onLockTap(null);
      gsap.to(tween, { timeScale: TAP_SPEED, duration: 0.25, ease: 'power1.out' });
    });
  }

  /**
   * Rời trang Home (canDeactivate, vd bấm "Ảnh của bạn"): chuyển trang ngay — trang Ảnh của bạn dùng giao diện đơn giản,
   * không còn hiệu ứng tan thành dây sáng / máy quay lao vào tâm hố đen.
   */
  leave(): Promise<boolean> {
    return Promise.resolve(true);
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
