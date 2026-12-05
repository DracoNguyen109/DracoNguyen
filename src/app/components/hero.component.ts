import { AfterViewInit, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, stripRich } from '../shared/rich-text';
import { loadGsap, loadSplitText, prefersReducedMotion, useMotion } from '../animations/motion';
import { introPending, onHoleReady, setHoleForm, setIntroNavShow, takeIntro, tickHoleCam } from '../shared/hole-camera';
import { clamp01, useOrbitMode } from '../shared/orbit';
import { deckGo, slideState } from '../shared/deck';
import { Swallow, holeNow } from '../shared/spaghetti';

import { EditedImgComponent } from '../shared/edited-img.component';
import { EditTargetDirective } from '../shared/edit-target.directive';

/**
 * Phần mở đầu: khung bo lớn trong suốt nhìn xuống NỀN HỐ ĐEN 3D dùng chung của cả trang (góc nhìn quen thuộc,
 * hố đen ở giữa). Tên thương hiệu in hoa cỡ khổng lồ (Michroma), dòng vai trò nhỏ. KHÔNG có nút (đã bỏ 3 nút Dự án / Bảng giá / Liên hệ).
 * INTRO (mới mở web): hố đen hình thành — vật chất xoáy từ ngoài vào tạo thành vành sáng — rồi từng từ / nút HIỆN RA
 * tại chỗ (phần duy nhất "hiện ra" thay vì bay vào từ bên phải). Chữ mờ còn 1% (mắt không thấy) chứ không opacity 0 hẳn, để trình duyệt vẫn tính là đã vẽ (LCP).
 * Máy tính (slide): bấm mũi tên phải thì chữ bị hút vào hố đen; quay lại thì hiện ra lại tại chỗ. Điện thoại: cuộn xuống thì bị hút.
 */
@Component({
  selector: 'app-hero',
  imports: [EditTargetDirective, RichPipe, EditedImgComponent],
  host: { '[class.deck]': 'deck()' },
  template: `
    <section id="home" class="hero" #hero appEdit="hero|profile:name,role" appEditLabel="phần mở đầu">
      <div class="stage">
        @if (d().hero.backgroundImage) {
          <!-- Ảnh hero là phần tử LCP: <img> bên trong app-img có fetchpriority="high", không lazy -->
          <div class="bg-wrap">
            <app-img class="bg" [src]="d().hero.backgroundImage" fit="cover" [priority]="true" />
            <div class="overlay"></div>
          </div>
        }
        <!-- phía sau là nền hố đen 3D dùng chung của cả trang (app-black-hole trong site-layout) -->

        <div class="content" #content [class.intro-wait]="waiting()">
          <h1 [style.--chars]="nameChars()" [style.--word]="nameWord()">
            <span class="name" #name><span data-suck="chars" [innerHTML]="d().profile.name | rich"></span></span>
          </h1>
          <!-- đường sáng mảnh giữa tên và vai trò: làm tên nổi lên mà không phát sáng chữ -->
          <span class="line" data-suck="whole" aria-hidden="true"></span>
          <p class="role"><span data-suck="chars" [innerHTML]="d().profile.role | rich"></span></p>
          @if (d().hero.exploreLabel) {
            <!-- "Khám phá": sang phần kế (slide) / cuộn tới Giới thiệu (điện thoại) -->
            <button type="button" class="explore" appEdit="hero:exploreLabel" appEditLabel="chữ Khám phá" (click)="explore()">
              <span data-suck="chars" [innerHTML]="d().hero.exploreLabel | rich"></span>
            </button>
          }
        </div>
      </div>
    </section>
  `,
  styles: `
    /* Thẻ bo lớn nền đen chứa toàn bộ phần mở đầu (như mẫu) */
    .hero {
      position: relative;
      padding: 8px; /* trong suốt: nhìn xuyên xuống nền hố đen 3D dùng chung */
    }
    .stage {
      position: relative;
      min-height: clamp(620px, calc(100vh - 16px), 1080px);
      min-height: clamp(620px, calc(100svh - 16px), 1080px);
      padding: 112px 0 72px;
      display: flex;
      align-items: center;
      justify-content: center;
      isolation: isolate; /* không cắt nội dung: chữ còn rơi xuống hố đen khi cuộn */
      border-radius: clamp(20px, 2.6vw, 36px);
      border: 1px solid var(--border-lit);
      background: transparent; /* nhìn xuyên xuống nền hố đen */
    }
    /* Đường sáng mảnh dưới tên: sáng nhất ở giữa, tắt dần 2 đầu, ánh tím nhẹ */
    .line {
      display: block;
      width: min(60vw, 320px);
      height: 1px;
      margin: clamp(12px, 1.6vw, 20px) auto 0;
      background: linear-gradient(90deg, transparent, var(--primary-light) 28%, var(--halo-core) 50%, var(--primary-light) 72%, transparent);
      box-shadow: 0 0 10px var(--primary), 0 0 2px var(--halo-core);
      opacity: 0.9;
    }
    :host(.deck) .line { position: absolute; left: 50%; top: calc(52.6vh + 26px); width: min(44vw, 620px); margin: 0; translate: -50% -50%; }
    /* Trang dạng slide (máy tính): phần mở đầu là 1 lớp cố định chiếm trọn màn hình */
    :host(.deck) { position: fixed; inset: 0; z-index: 1; }
    :host(.deck) .hero { height: 100%; }
    :host(.deck) .stage { min-height: 0; height: 100%; padding: 0; }
    /* Khối chữ (tên + "Photographer") canh giữa theo chiều dọc phần màn hình dưới thanh menu, trùng tâm hố đen (56%, HERO trong home.component.ts). */
    :host(.deck) .content { position: absolute; inset: 0; padding: 0; display: block; }
    :host(.deck) h1 { position: absolute; left: 50%; top: calc(46vh + 26px); translate: -50% -50%; }
    :host(.deck) .role { position: absolute; left: 50%; top: calc(58.5vh + 26px); translate: -50% -50%; margin: 0; white-space: nowrap; }
    :host(.deck) .explore { position: absolute; left: 50%; top: calc(67vh + 26px); translate: -50% -50%; margin: 0; }
    /* "Khám phá": chữ nhỏ in hoa giãn rộng, trắng phát sáng tím; rê chuột thì sáng hơn + gạch dưới (không nền, không viền) */
    .explore {
      position: relative; /* slide (máy tính): :host(.deck) .explore đặt absolute, mạnh hơn */
      display: block;
      margin: clamp(18px, 2.4vw, 30px) auto 0;
      padding: 8px 14px;
      border: 0;
      background: transparent;
      color: var(--text);
      font-family: var(--font-body);
      font-size: 0.8rem;
      font-weight: 500;
      letter-spacing: 0.34em;
      text-transform: uppercase;
      cursor: pointer;
      /* phát sáng nhẹ (ánh tím) để nổi trên nền hố đen */
      text-shadow: 0 0 10px var(--primary), 0 0 2px var(--halo-core);
      transition: text-shadow var(--ease-ui);
    }
    /* gạch dưới (vạch riêng vì chữ được tách thành từng khối từ): chỉ hiện khi rê chuột, có ánh tím */
    .explore::after {
      content: '';
      position: absolute;
      left: 14px;
      right: calc(14px + 0.34em); /* bỏ khoảng giãn chữ sau ký tự cuối */
      bottom: 3px;
      height: 1px;
      background: var(--halo-core);
      box-shadow: 0 0 8px var(--primary);
      opacity: 0;
      transition: opacity var(--ease-ui);
    }
    /* rê chuột: sáng hơn + gạch dưới */
    .explore:hover { text-shadow: 0 0 16px var(--primary), 0 0 6px var(--primary-light), 0 0 2px var(--halo-core); }
    .explore:hover::after { opacity: 1; }
    .explore:focus-visible { outline: 2px solid var(--text); outline-offset: 3px; border-radius: 8px; }
    /* chờ intro (hố đen đang hình thành): chữ mờ còn 1% + nhoè (mắt không thấy, vẫn tính LCP) — JS tự bỏ khi bắt đầu cho từng từ hiện ra */
    .intro-wait { opacity: 0.01; filter: blur(12px); }
    .bg-wrap { position: absolute; inset: 0; z-index: -5; overflow: hidden; border-radius: inherit; }
    .bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    .overlay { position: absolute; inset: 0; background: linear-gradient(180deg, var(--overlay), var(--hero-bg)); }

    .content {
      width: 100%;
      padding: 0 clamp(16px, 4vw, 48px);
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
    }
    /* Tên thương hiệu: khổng lồ, in hoa, giãn chữ .12em, trắng; cỡ chữ tự co theo số ký tự để không tràn ngang.
       Khối chữ rộng đúng bằng tên → lời chào canh trái thẳng mép chữ đầu. */
    h1 {
      margin: 0;
      color: var(--text);
      font-family: var(--font-brand);
      font-size: clamp(28px, min(6.4vw, calc(58vw / (var(--chars, 6) * 1.18))), 120px); /* tên gọn lại, nằm gọn trên đĩa bồi tụ */
      font-weight: 400;
      letter-spacing: 0.12em;
      line-height: 1.05;
      text-transform: uppercase;
      text-align: center;
      text-shadow: 0 0 40px rgba(0, 0, 0, 0.7); /* tách chữ khỏi vòng sáng phía sau */
    }
    .name { display: block; white-space: nowrap; margin-right: -0.12em; } /* bù khoảng giãn chữ sau ký tự cuối → tên canh giữa đúng */
    /* dòng vai trò nhỏ (trắng, không tô màu) */
    .role {
      margin: clamp(10px, 1.4vw, 20px) 0 0;
      font-family: var(--font-display); /* chữ công nghệ (Unbounded) */
      font-size: clamp(1.4rem, 2.7vw, 2.7rem);
      font-weight: 300;
      letter-spacing: 0.06em;
      line-height: 1.3;
      color: var(--text);
    }
    @media (max-width: 767px) {
      .stage { padding: 104px 0 56px; }
      /* điện thoại: tên 48–72px, được xuống dòng giữa 2 từ (không cắt giữa từ) */
      h1 { font-size: clamp(30px, calc(86vw / (var(--word, 6) * 1.18)), 72px); }
      .name { white-space: normal; }
    }
  `,
})
export class HeroComponent implements AfterViewInit {
  /** "Khám phá": máy tính (slide) → sang phần Giới thiệu; điện thoại → cuộn tới Giới thiệu. */
  explore(): void {
    if (!deckGo(1)) document.getElementById('about')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }

  readonly d = inject(PortfolioService).data;
  /** Số ký tự của tên / của từ dài nhất → CSS tự co cỡ chữ cho vừa bề ngang. */
  readonly nameChars = computed(() => Math.max(4, stripRich(this.d().profile.name).trim().length));
  readonly nameWord = computed(() => Math.max(4, ...stripRich(this.d().profile.name).trim().split(/\s+/).map((w) => w.length)));
  private readonly hero = viewChild.required<ElementRef<HTMLElement>>('hero');
  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content');
  private readonly motion = useMotion();
  readonly deck = useOrbitMode();
  /** Intro đang chờ: chữ mờ hẳn ngay từ khung hình đầu (không nháy chữ rõ rồi mới mờ). */
  readonly waiting = signal(introPending() && !prefersReducedMotion());

  /**
   * Hiệu ứng hero (GSAP):
   * - Intro (1 lần mỗi lần mở web): đợi nền hố đen vẽ được khung đầu → luồng ánh sáng từ bên phải xoáy vào tạo thành vành (~4.6 giây)
   *   → từ giây ~2.6 (hố đen vẫn đang hình thành, máy quay vẫn đang tiến lại) toàn bộ chữ hiện ra ĐỒNG LOẠT tại chỗ (mờ nhoè → rõ).
   *   Vào lại Home từ trang khác: chỉ hiện ra nhanh (~1.3 giây).
   * - Rời phần mở đầu (bấm mũi tên phải / cuộn xuống trên điện thoại): từng từ bị hố đen hút riêng ("mì ống").
   */
  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const intro = takeIntro();
    // phòng khi thư viện hiệu ứng không tải được: không để chữ mờ mãi
    const unwait = setTimeout(() => (this.waiting.set(false), setIntroNavShow(1)), 8000);
    this.motion.add({ kill: () => (clearTimeout(unwait), setIntroNavShow(1)) });
    const [{ gsap }, SplitText] = await Promise.all([loadGsap(), loadSplitText()]);
    if (this.motion.destroyed) {
      if (intro) setHoleForm(1);
      setIntroNavShow(1);
      return;
    }
    const hero = this.hero().nativeElement;
    const content = this.content().nativeElement;

    this.motion.add(
      gsap.context(() => {
        // ảnh nền (nếu có) trôi chậm khi cuộn (điện thoại)
        const bg = hero.querySelector('.bg');
        if (bg) gsap.to(bg, { yPercent: 12, scale: 1.08, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
      }, hero),
    );

    const show = { v: 0 };
    if (intro) {
      const form = { f: 0 };
      let started = false;
      const start = () => {
        if (started || this.motion.destroyed) return;
        started = true;
        const tl = gsap.timeline();
        // luồng ánh sáng từ bên phải xoáy vào (~0–2.6s) → vành bồi đầy, vòng photon bừng lên (tới 4.6s)
        tl.to(form, { f: 1, duration: 4.6, ease: 'sine.inOut', onUpdate: () => setHoleForm(form.f) }, 0);
        tl.to(show, { v: 1, duration: 1.8, ease: 'none', onUpdate: () => setIntroNavShow(show.v) }, 2.6); // hiện cùng lúc với lúc hố đen đang hình thành; menu hiện cùng nhịp
        this.motion.add(tl);
      };
      onHoleReady(start);
      const safety = setTimeout(start, 4500); // nền chậm / lỗi: vẫn hiện nội dung
      this.motion.add({ kill: () => (clearTimeout(safety), setHoleForm(1)) });
    } else {
      this.motion.add(gsap.to(show, { v: 1, duration: 1.3, ease: 'none' }));
    }

    const sw = new Swallow(content, SplitText);
    sw.dust = { extra: 0, local: true }; // xoáy từ đúng chỗ, ~nửa vòng vào rồi khuất sau quả cầu (phần phía sau bị che)
    const onResize = () => sw.invalidate();
    addEventListener('resize', onResize, { passive: true });
    const tick = () => {
      let enter = show.v;
      let exit = 0;
      if (this.deck()) {
        const st = slideState(0);
        hero.style.visibility = st.on ? '' : 'hidden';
        if (!st.on) return;
        enter = Math.min(enter, st.enter);
        exit = st.exit;
      } else {
        hero.style.visibility = '';
        const h = hero.offsetHeight || 1;
        if (scrollY > h * 1.6) return; // đã cuộn qua xa, mọi mảnh đã mất hẳn
        exit = clamp01((scrollY / h - 0.06) / 0.8);
      }
      tickHoleCam();
      const r = content.getBoundingClientRect();
      sw.frame(r.left, r.top, enter, exit, holeNow(), innerWidth, innerHeight, 'appear');
      // từng mảnh đã tự giữ độ mờ của nó → bỏ lớp mờ chung
      if (this.waiting()) this.waiting.set(false);
    };
    gsap.ticker.add(tick);
    this.motion.add({
      kill: () => {
        gsap.ticker.remove(tick);
        removeEventListener('resize', onResize);
        sw.destroy();
      },
    });
  }
}
