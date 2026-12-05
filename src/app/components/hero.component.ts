import { AfterViewInit, Component, ElementRef, computed, inject, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RouterLink } from '@angular/router';
import { RichPipe, stripRich } from '../shared/rich-text';
import { loadGsap, loadSplitText, prefersReducedMotion, useMotion } from '../animations/motion';

import { EditedImgComponent } from '../shared/edited-img.component';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { BlackHoleComponent } from './black-hole.component';

/**
 * Phần mở đầu: thẻ đen bo lớn, HỐ ĐEN 3D (WebGL, ánh sáng bị bẻ cong, vành vật chất tím xoay) phía sau,
 * tên thương hiệu in hoa cỡ khổng lồ (Michroma), dòng vai trò nhỏ, các nút dạng viên.
 * Hố đen / vòng sáng chỉ là trang trí, chữ hiện ngay từ đầu → không làm chậm LCP.
 */
@Component({
  selector: 'app-hero',
  imports: [EditTargetDirective, RichPipe, RouterLink, EditedImgComponent, BlackHoleComponent],
  template: `
    <section id="home" class="hero" #hero appEdit="hero|profile:name,role" appEditLabel="phần mở đầu">
      <div class="stage">
        @if (d().hero.backgroundImage) {
          <!-- Ảnh hero là phần tử LCP: <img> bên trong app-img có fetchpriority="high", không lazy -->
          <app-img class="bg" [src]="d().hero.backgroundImage" fit="cover" [priority]="true" />
          <div class="overlay"></div>
        }
        <!-- trang trí: vòng sáng CSS (dự phòng, hiện ngay) → hố đen 3D WebGL hiện dần đè lên khi trình duyệt rảnh -->
        <div class="halo-wrap" aria-hidden="true">
          <div class="halo"><span class="ring"></span></div>
        </div>
        <app-black-hole class="bh" />
        <div class="vignette" aria-hidden="true"></div>

        <div class="content" #content>
          <h1 [style.--chars]="nameChars()" [style.--word]="nameWord()">
            @if (d().hero.greeting) {
              <span class="greet"><span [innerHTML]="d().hero.greeting | rich"></span></span>
            }
            <span class="name" #name><span [innerHTML]="d().profile.name | rich"></span></span>
          </h1>
          <p class="role"><span [innerHTML]="d().profile.role | rich"></span></p>
          @if (d().hero.primaryButton || d().hero.secondaryButton || d().hero.contactButton) {
            <div class="actions">
              @if (d().hero.primaryButton) {
                <a routerLink="/" fragment="projects" class="btn btn-primary"><span [innerHTML]="d().hero.primaryButton | rich"></span></a>
              }
              @if (d().hero.secondaryButton) {
                <a routerLink="/bang-gia" class="btn btn-light"><span [innerHTML]="d().hero.secondaryButton | rich"></span></a>
              }
              @if (d().hero.contactButton) {
                <a routerLink="/" fragment="contact" class="btn btn-outline"><span [innerHTML]="d().hero.contactButton | rich"></span></a>
              }
            </div>
          }
        </div>
      </div>
    </section>
  `,
  styles: `
    /* Thẻ bo lớn nền đen chứa toàn bộ phần mở đầu (như mẫu) */
    .hero {
      position: relative;
      padding: 8px;
      background: var(--bg);
    }
    .stage {
      position: relative;
      min-height: clamp(620px, calc(100vh - 16px), 1080px);
      min-height: clamp(620px, calc(100svh - 16px), 1080px);
      padding: 112px 0 72px;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      isolation: isolate;
      border-radius: clamp(20px, 2.6vw, 36px);
      border: 1px solid var(--border);
      background: var(--hero-bg);
    }
    .bg { position: absolute; inset: 0; z-index: -5; width: 100%; height: 100%; object-fit: cover; }
    .overlay { position: absolute; inset: 0; z-index: -4; background: linear-gradient(180deg, var(--overlay), var(--hero-bg)); }

    /* Quầng sáng: vòng tròn rất lớn (rộng ≥ 130% màn hình), đỉnh vòng sát mép trên → 2 vai sáng ở 2 bên */
    .halo-wrap { position: absolute; inset: 0; z-index: -2; pointer-events: none; }
    .halo {
      position: absolute;
      left: 50%;
      top: 56%;
      width: max(140vw, 1100px);
      aspect-ratio: 1;
      translate: -50% -50%;
    }
    .ring { position: absolute; inset: 0; border-radius: 50%; }
    /* trong suốt 38% → lõi trắng tím 39.5% → tím điện 43% → tím sâu 50% → trong suốt 62% */
    .ring {
      background: radial-gradient(circle, transparent 38%, var(--ring-hot) 39.5%, var(--ring-core) 43%, var(--ring-bloom) 50%, transparent 62%);
      filter: blur(22px);
    }
    /* hố đen 3D (canvas WebGL) nằm trên vòng sáng dự phòng */
    .bh { z-index: -2; }
    /* vignette đen ở nửa dưới */
    .vignette { position: absolute; inset: 0; z-index: -1; background: var(--vignette); pointer-events: none; }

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
      font-size: clamp(32px, min(12vw, calc(92vw / (var(--chars, 6) * 1.18))), 200px);
      font-weight: 400;
      letter-spacing: 0.12em;
      line-height: 1.05;
      text-transform: uppercase;
      text-align: left;
      text-shadow: 0 0 40px rgba(0, 0, 0, 0.7); /* tách chữ khỏi vòng sáng phía sau */
    }
    .greet {
      display: block;
      margin: 0 0 1.4rem 0.08em;
      font-family: var(--font-body);
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 0.18em;
      line-height: 1.4;
      text-transform: uppercase;
      color: var(--label);
    }
    .name { display: block; white-space: nowrap; margin-right: -0.12em; }
    /* dòng vai trò nhỏ (trắng, không tô màu) */
    .role {
      margin: clamp(28px, 3.6vw, 48px) 0 0;
      font-family: var(--font-body);
      font-size: clamp(1.05rem, 1.7vw, 1.4rem);
      font-weight: 500;
      letter-spacing: 0.01em;
      line-height: 1.3;
      color: var(--text);
    }
    .actions {
      display: flex;
      gap: 12px;
      margin-top: 32px;
      flex-wrap: wrap;
      justify-content: center;
    }
    @media (max-width: 767px) {
      .stage { padding: 104px 0 56px; }
      .halo { top: 47%; width: max(190vw, 680px); }
      .ring { filter: blur(14px); }
      /* điện thoại: tên 48–72px, được xuống dòng giữa 2 từ (không cắt giữa từ) */
      h1 { font-size: clamp(30px, calc(86vw / (var(--word, 6) * 1.18)), 72px); }
      .name { white-space: normal; }
      .actions { flex-direction: column; align-items: stretch; width: 100%; max-width: 280px; }
      .actions .btn { width: 100%; }
    }
  `,
})
export class HeroComponent implements AfterViewInit {
  readonly d = inject(PortfolioService).data;
  /** Số ký tự của tên / của từ dài nhất → CSS tự co cỡ chữ cho vừa bề ngang. */
  readonly nameChars = computed(() => Math.max(4, stripRich(this.d().profile.name).trim().length));
  readonly nameWord = computed(() => Math.max(4, ...stripRich(this.d().profile.name).trim().split(/\s+/).map((w) => w.length)));
  private readonly hero = viewChild.required<ElementRef<HTMLElement>>('hero');
  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content');
  private readonly name = viewChild.required<ElementRef<HTMLElement>>('name');
  private readonly motion = useMotion();

  /**
   * Hiệu ứng hero (GSAP). KHÔNG ẩn tên lúc tải trang (giữ LCP): tên chỉ mờ nhẹ rồi rõ dần.
   * - Vào trang: tên rõ dần + khoảng cách chữ co từ .3em về .12em (900ms, chỉ dùng transform từng chữ → không gây CLS).
   * - Quầng sáng "thở" (opacity .85 ↔ 1, chu kỳ 8 giây), lớp ánh trắng xoay 80 giây/vòng.
   * - Khi cuộn xuống: chữ trôi lên + mờ dần, quầng sáng trôi chậm hơn.
   */
  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const [{ gsap }, SplitText] = await Promise.all([loadGsap(), loadSplitText()]);
    if (this.motion.destroyed) return;

    const hero = this.hero().nativeElement;
    const content = this.content().nativeElement;

    this.motion.add(
      gsap.context(() => {

        const scroll = { trigger: hero, start: 'top top', end: 'bottom top', scrub: true };
        gsap.to(content, { yPercent: -14, opacity: 0.15, ease: 'none', scrollTrigger: scroll });
        const bg = hero.querySelector('.bg');
        if (bg) gsap.to(bg, { yPercent: 12, scale: 1.08, ease: 'none', scrollTrigger: { ...scroll } });
      }, hero),
    );

    // Tên: các chữ khép lại từ xa về đúng khoảng cách.
    const playName = () => {
      if (this.motion.destroyed) return;
      const el = this.name().nativeElement;
      const split = new SplitText(el, { type: 'chars' });
      const n = split.chars.length;
      const mid = (n - 1) / 2;
      this.motion.add(
        gsap.context(() => {
          gsap.fromTo(
            split.chars,
            { opacity: 0.25, x: (i: number) => `${(i - mid) * 0.18}em` },
            { opacity: 1, x: 0, duration: 0.9, ease: 'power3.out', onComplete: () => split.revert() },
          );
        }, el),
      );
    };
    playName();
  }
}
