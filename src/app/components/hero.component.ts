import { AfterViewInit, Component, ElementRef, computed, inject, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RouterLink } from '@angular/router';
import { RichPipe, stripRich } from '../shared/rich-text';
import { loadGsap, loadSplitText, prefersReducedMotion, useMotion } from '../animations/motion';
import { tickHoleCam } from '../shared/hole-camera';
import { clamp01 } from '../shared/orbit';
import { Swallow, holeNow } from '../shared/spaghetti';

import { EditedImgComponent } from '../shared/edited-img.component';
import { EditTargetDirective } from '../shared/edit-target.directive';

/**
 * Phần mở đầu: khung bo lớn trong suốt nhìn xuống NỀN HỐ ĐEN 3D dùng chung của cả trang (góc nhìn quen thuộc,
 * hố đen ở giữa); cuộn xuống thì chữ bị hút xoáy vào hố đen, máy quay lao vào nửa trên hố đen (mục Giới thiệu).
 * tên thương hiệu in hoa cỡ khổng lồ (Michroma), dòng vai trò nhỏ, các nút dạng viên.
 * Hố đen / vòng sáng chỉ là trang trí, chữ hiện ngay từ đầu → không làm chậm LCP.
 */
@Component({
  selector: 'app-hero',
  imports: [EditTargetDirective, RichPipe, RouterLink, EditedImgComponent],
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

        <div class="content" #content>
          <h1 [style.--chars]="nameChars()" [style.--word]="nameWord()">
            @if (d().hero.greeting) {
              <span class="greet"><span data-suck="chars" [innerHTML]="d().hero.greeting | rich"></span></span>
            }
            <span class="name" #name><span data-suck="chars" [innerHTML]="d().profile.name | rich"></span></span>
          </h1>
          <p class="role"><span data-suck="chars" [innerHTML]="d().profile.role | rich"></span></p>
          @if (d().hero.primaryButton || d().hero.secondaryButton || d().hero.contactButton) {
            <div class="actions">
              @if (d().hero.primaryButton) {
                <a routerLink="/" fragment="projects" class="btn btn-primary" data-suck="whole"><span [innerHTML]="d().hero.primaryButton | rich"></span></a>
              }
              @if (d().hero.secondaryButton) {
                <a routerLink="/bang-gia" class="btn btn-light" data-suck="whole"><span [innerHTML]="d().hero.secondaryButton | rich"></span></a>
              }
              @if (d().hero.contactButton) {
                <a routerLink="/bang-gia" fragment="contact" class="btn btn-outline" data-suck="whole"><span [innerHTML]="d().hero.contactButton | rich"></span></a>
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
   * - Khi cuộn xuống: từng ký tự / nút bị hố đen hút riêng kiểu "mì ống" (shared/spaghetti.ts).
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
        const bg = hero.querySelector('.bg');
        if (bg) gsap.to(bg, { yPercent: 12, scale: 1.08, ease: 'none', scrollTrigger: { ...scroll } });
      }, hero),
    );

    // Cuộn xuống: từng chữ, từng nút bị hố đen hút riêng (kéo dài kiểu "mì ống", xoáy vào vùng đen bên trái).
    // Chỉ bắt đầu sau khi hiệu ứng tên chạy xong (cùng tách chữ tên).
    const startSwallow = () => {
      if (this.motion.destroyed) return;
      const sw = new Swallow(content, SplitText);
      const onResize = () => sw.invalidate();
      addEventListener('resize', onResize, { passive: true });
      const tick = () => {
        const h = hero.offsetHeight || 1;
        const y = scrollY;
        if (y > h * 1.6) return; // đã cuộn qua xa, mọi mảnh đã mất hẳn
        const exit = clamp01((y / h - 0.06) / 0.8);
        tickHoleCam();
        const r = content.getBoundingClientRect();
        sw.frame(r.left, r.top, 1, exit, holeNow(), innerWidth, innerHeight);
      };
      gsap.ticker.add(tick);
      this.motion.add({
        kill: () => {
          gsap.ticker.remove(tick);
          removeEventListener('resize', onResize);
          sw.destroy();
        },
      });
    };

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
            {
              opacity: 1,
              x: 0,
              duration: 0.9,
              ease: 'power3.out',
              onComplete: () => {
                split.revert();
                startSwallow();
              },
            },
          );
        }, el),
      );
    };
    playName();
  }
}
