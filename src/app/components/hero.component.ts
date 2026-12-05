import { AfterViewInit, Component, ElementRef, inject, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RouterLink } from '@angular/router';
import { RichPipe } from '../shared/rich-text';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';

import { EditedImgComponent } from '../shared/edited-img.component';
import { EditTargetDirective } from '../shared/edit-target.directive';

/**
 * Phần mở đầu kiểu landing page hiện đại: vòng cung tím phát sáng phía sau, lưới mờ + hạt phim,
 * tên rất to ở giữa (trắng, KHÔNG phát sáng), "Photographer" tím, 3 nút bên dưới.
 * Vòng cung / lưới chỉ là trang trí (CSS), chữ hiện ngay từ đầu → không làm chậm LCP.
 */
@Component({
  selector: 'app-hero',
  imports: [EditTargetDirective, RichPipe, RouterLink, EditedImgComponent],
  template: `
    <section id="home" class="hero" #hero appEdit="hero|profile:name,role" appEditLabel="phần mở đầu">
      @if (d().hero.backgroundImage) {
        <!-- Ảnh hero là phần tử LCP: <img> bên trong app-img có fetchpriority="high", không lazy -->
        <app-img class="bg" [src]="d().hero.backgroundImage" fit="cover" [priority]="true" />
        <div class="overlay"></div>
      }
      <!-- trang trí: lưới mờ, vòng cung sáng, quầng sáng, hạt phim -->
      <div class="grid-lines" aria-hidden="true"></div>
      <div class="arc-wrap" aria-hidden="true">
        <div class="arc" #arc>
          <div class="arc-glow"></div>
          <div class="arc-ring"></div>
        </div>
      </div>
      <div class="floor" aria-hidden="true"></div>
      <div class="grain" aria-hidden="true"></div>

      <div class="container content" #content>
        <h1>
          @if (d().hero.greeting) {
            <span class="greet"><span [innerHTML]="d().hero.greeting | rich"></span></span>
          }
          <span class="name"><span [innerHTML]="d().profile.name | rich"></span></span>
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
    </section>
  `,
  styles: `
    .hero {
      position: relative;
      /* chừa chỗ cho header cố định (72px) */
      padding: 72px 0 40px;
      min-height: clamp(640px, 100vh, 1080px);
      min-height: clamp(640px, 100svh, 1080px);
      display: flex;
      align-items: center;
      overflow: hidden;
      isolation: isolate;
    }
    .bg {
      position: absolute;
      inset: 0;
      z-index: -4;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .overlay {
      position: absolute;
      inset: 0;
      z-index: -3;
      background: linear-gradient(180deg, var(--overlay), var(--bg));
    }

    /* Lưới mờ (như bản vẽ kỹ thuật), mờ dần ra mép */
    .grid-lines {
      position: absolute;
      inset: 0;
      z-index: -3;
      background-image:
        linear-gradient(var(--grid-line) 1px, transparent 1px),
        linear-gradient(90deg, var(--grid-line) 1px, transparent 1px);
      background-size: 72px 72px;
      background-position: center top;
      -webkit-mask-image: radial-gradient(ellipse 70% 60% at 50% 40%, #000 30%, transparent 80%);
      mask-image: radial-gradient(ellipse 70% 60% at 50% 40%, #000 30%, transparent 80%);
    }

    /* Vòng cung sáng: 1 vòng tròn rất lớn, chỉ thấy nửa trên, viền tím phát sáng */
    .arc-wrap {
      position: absolute;
      inset: 0;
      z-index: -2;
      display: flex;
      justify-content: center;
      pointer-events: none;
    }
    .arc {
      position: absolute;
      top: 16%;
      width: min(1500px, 125vw);
      aspect-ratio: 1;
    }
    .arc-ring {
      position: absolute;
      inset: 0;
      border-radius: 50%;
      border: 2px solid var(--arc-edge);
      box-shadow:
        0 0 40px 6px var(--arc-glow),
        inset 0 0 60px 10px var(--arc-glow),
        0 -20px 120px 20px var(--halo);
      /* chỉ thấy phần đỉnh vòng tròn, 2 bên mờ dần → thành vòng cung */
      -webkit-mask-image: linear-gradient(180deg, #000 0%, #000 12%, transparent 36%);
      mask-image: linear-gradient(180deg, #000 0%, #000 12%, transparent 36%);
    }
    .arc-glow {
      position: absolute;
      inset: -6%;
      border-radius: 50%;
      background: radial-gradient(closest-side, transparent 78%, var(--halo-mid) 88%, transparent 100%);
      filter: blur(24px);
      -webkit-mask-image: linear-gradient(180deg, #000 0%, #000 10%, transparent 34%);
      mask-image: linear-gradient(180deg, #000 0%, #000 10%, transparent 34%);
    }
    /* Quầng sáng dưới chân chữ */
    .floor {
      position: absolute;
      left: 50%;
      bottom: -30%;
      z-index: -2;
      width: min(1100px, 130vw);
      height: 60%;
      transform: translateX(-50%);
      border-radius: 50%;
      background: radial-gradient(closest-side, var(--halo-mid), var(--halo-low) 60%, transparent 100%);
      pointer-events: none;
    }
    /* Hạt phim rất nhẹ cho cảm giác ảnh điện ảnh */
    .grain {
      position: absolute;
      inset: 0;
      z-index: -1;
      opacity: 0.07;
      background-image: radial-gradient(var(--grain) 1px, transparent 1px);
      background-size: 3px 3px;
      pointer-events: none;
    }

    .content {
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    /* Tên: màu trắng, KHÔNG phát sáng, rất to; khối chữ rộng đúng bằng tên → lời chào canh trái thẳng mép chữ "D" */
    h1 {
      margin: 0;
      color: var(--text);
      font-size: clamp(2.8rem, 10.5vw, 8.4rem);
      font-weight: 800;
      letter-spacing: -0.04em;
      line-height: 1;
      text-align: left;
    }
    /* "Xin chào, mình là": nhỏ, 1 dòng riêng phía trên tên, canh trái theo tên. */
    .greet {
      display: block;
      margin: 0 0 0.2em 0.05em;
      font-size: 0.24em;
      font-weight: 500;
      letter-spacing: 0.02em;
      color: var(--muted);
    }
    .name {
      display: block;
      white-space: nowrap;
    }
    /* "Photographer": màu tím (gradient, không phát sáng) */
    .role {
      margin: 18px 0 0;
      font-size: clamp(1.3rem, 3.4vw, 2.4rem);
      font-weight: 700;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      line-height: 1.2;
      background: linear-gradient(90deg, var(--primary-light), var(--primary));
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }
    .actions {
      display: flex;
      gap: 14px 34px;
      margin-top: 44px;
      flex-wrap: wrap;
      justify-content: center;
    }
    .actions .btn { font-size: 1.05rem; }
    @media (max-width: 720px) {
      .arc { top: 24%; width: 170vw; }
      .grid-lines { background-size: 48px 48px; }
      .greet { font-size: 0.34em; }
      .role { letter-spacing: 0.12em; }
    }
  `,
})
export class HeroComponent implements AfterViewInit {
  readonly d = inject(PortfolioService).data;
  private readonly hero = viewChild.required<ElementRef<HTMLElement>>('hero');
  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content');
  private readonly arc = viewChild.required<ElementRef<HTMLElement>>('arc');
  private readonly motion = useMotion();

  /**
   * Hiệu ứng hero (GSAP). KHÔNG ẩn tên/ảnh lúc tải trang (giữ LCP).
   * - Vòng cung mọc lên + "thở" nhẹ (chỉ là trang trí).
   * - Khi cuộn xuống: chữ trôi lên + mờ dần, vòng cung và ảnh nền trôi chậm hơn (parallax).
   */
  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;

    const hero = this.hero().nativeElement;
    const content = this.content().nativeElement;
    const arc = this.arc().nativeElement;

    this.motion.add(
      gsap.context(() => {
        gsap.fromTo(arc, { yPercent: 12, opacity: 0, scale: 0.94 }, { yPercent: 0, opacity: 1, scale: 1, duration: 1.6, ease: 'power3.out' });
        gsap.to(arc.querySelector('.arc-glow'), { opacity: 0.55, duration: 3.2, ease: 'sine.inOut', repeat: -1, yoyo: true });

        const scroll = { trigger: hero, start: 'top top', end: 'bottom top', scrub: true };
        gsap.to(content, { yPercent: -18, opacity: 0.15, ease: 'none', scrollTrigger: scroll });
        gsap.to(arc, { yPercent: 10, ease: 'none', scrollTrigger: { ...scroll } });
        const bg = hero.querySelector('.bg');
        if (bg) gsap.to(bg, { yPercent: 12, scale: 1.08, ease: 'none', scrollTrigger: { ...scroll } });
      }, hero),
    );
  }
}
