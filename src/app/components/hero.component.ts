import { AfterViewInit, Component, ElementRef, inject, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RouterLink } from '@angular/router';
import { RichPipe } from '../shared/rich-text';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';

import { EditedImgComponent } from '../shared/edited-img.component';
import { EditTargetDirective } from '../shared/edit-target.directive';

/**
 * Phần mở đầu kiểu landing page (theo mẫu): vòng sáng "nhật thực" khổng lồ (lõi trắng loang tím, 2 vai sáng nhất),
 * lưới mờ, tên IN HOA chữ rộng giãn cách tràn ngang (trắng, KHÔNG phát sáng), "Photographer" tím, 3 nút dạng viên.
 * Vòng sáng / lưới chỉ là trang trí (CSS), chữ hiện ngay từ đầu → không làm chậm LCP.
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
      <!-- trang trí: lưới mờ + vòng sáng kiểu "nhật thực" (lõi trắng loang tím, 2 vai sáng nhất) + quầng tím -->
      <div class="grid-lines" aria-hidden="true"></div>
      <div class="ring-wrap" aria-hidden="true">
        <div class="ring" #ring>
          <span class="r bloom"></span>
          <span class="r core"></span>
          <span class="r hot"></span>
        </div>
      </div>
      <div class="haze" aria-hidden="true"></div>

      <div class="content" #content>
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
      padding: 96px 0 64px;
      min-height: clamp(640px, 100vh, 1100px);
      min-height: clamp(640px, 100svh, 1100px);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      isolation: isolate;
      background: var(--bg);
    }
    .bg { position: absolute; inset: 0; z-index: -4; width: 100%; height: 100%; object-fit: cover; }
    .overlay { position: absolute; inset: 0; z-index: -3; background: linear-gradient(180deg, var(--overlay), var(--bg)); }

    .grid-lines {
      position: absolute;
      inset: 0;
      z-index: -3;
      background-image:
        linear-gradient(var(--grid-line) 1px, transparent 1px),
        linear-gradient(90deg, var(--grid-line) 1px, transparent 1px);
      background-size: 80px 80px;
      background-position: center top;
      -webkit-mask-image: radial-gradient(ellipse 80% 70% at 50% 45%, #000 20%, transparent 85%);
      mask-image: radial-gradient(ellipse 80% 70% at 50% 45%, #000 20%, transparent 85%);
    }

    /* Vòng sáng: 1 vòng tròn rất lớn, đỉnh sát mép trên, 2 vai sáng nhất rồi tắt dần xuống dưới */
    .ring-wrap {
      position: absolute;
      inset: 0;
      z-index: -2;
      pointer-events: none;
      -webkit-mask-image: linear-gradient(180deg, #000 0%, #000 42%, transparent 72%);
      mask-image: linear-gradient(180deg, #000 0%, #000 42%, transparent 72%);
    }
    .ring {
      position: absolute;
      top: 3%;
      left: 50%;
      width: max(118vw, 900px);
      aspect-ratio: 1;
      transform: translateX(-50%);
      mix-blend-mode: screen;
      /* 2 vai (khoảng 10–2 giờ) sáng nhất, đỉnh và 2 bên dưới mờ hơn */
      -webkit-mask-image: conic-gradient(from 0deg, rgba(0,0,0,.55) 0deg, #000 35deg, #000 60deg, rgba(0,0,0,.35) 95deg, transparent 130deg, transparent 230deg, rgba(0,0,0,.35) 265deg, #000 300deg, #000 325deg, rgba(0,0,0,.55) 360deg);
      mask-image: conic-gradient(from 0deg, rgba(0,0,0,.55) 0deg, #000 35deg, #000 60deg, rgba(0,0,0,.35) 95deg, transparent 130deg, transparent 230deg, rgba(0,0,0,.35) 265deg, #000 300deg, #000 325deg, rgba(0,0,0,.55) 360deg);
    }
    .r { position: absolute; inset: 0; border-radius: 50%; }
    /* quầng tím rất dày, nhoè mạnh */
    .bloom {
      background: radial-gradient(closest-side, transparent 76%, var(--ring-deep) 86%, var(--ring-bloom) 94%, transparent 100%);
      filter: blur(48px);
    }
    /* dải tím sáng */
    .core {
      background: radial-gradient(closest-side, transparent 90%, var(--ring-core) 96.5%, transparent 100%);
      filter: blur(14px);
    }
    /* lõi trắng nóng */
    .hot {
      background: radial-gradient(closest-side, transparent 95.6%, var(--ring-hot) 98%, transparent 100%);
      filter: blur(3px);
    }
    /* quầng tím mờ bên trong vòng, quanh chữ */
    .haze {
      position: absolute;
      left: 50%;
      top: 18%;
      z-index: -2;
      width: min(1200px, 140vw);
      height: 70%;
      transform: translateX(-50%);
      border-radius: 50%;
      background: radial-gradient(closest-side, var(--halo-mid), var(--halo-low) 55%, transparent 100%);
      pointer-events: none;
    }

    .content {
      width: 100%;
      padding: 0 clamp(16px, 4vw, 48px);
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
    }
    /* Tên: chữ rộng kiểu hình học, IN HOA, giãn chữ, rất to; trắng, KHÔNG phát sáng; không bao giờ xuống dòng giữa tên.
       Khối chữ rộng đúng bằng tên → lời chào canh trái thẳng mép chữ đầu. */
    h1 {
      margin: 0;
      color: var(--text);
      font-family: var(--font-display);
      font-size: clamp(1.6rem, 7.2vw, 7.4rem);
      font-weight: 800;
      letter-spacing: 0.1em;
      line-height: 1;
      text-transform: uppercase;
      text-align: left;
    }
    .greet {
      display: block;
      margin: 0 0 0.9em 0.08em;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      font-size: max(0.16em, 0.9rem);
      font-weight: 500;
      letter-spacing: 0.04em;
      text-transform: none;
      color: var(--muted);
    }
    .name { display: block; white-space: nowrap; margin-right: -0.1em; }
    /* "Photographer": tiêu đề phụ màu tím (gradient, không phát sáng) */
    .role {
      margin: clamp(28px, 4vw, 56px) 0 0;
      font-size: clamp(1.3rem, 2.6vw, 2.1rem);
      font-weight: 600;
      letter-spacing: 0.01em;
      line-height: 1.2;
      background: linear-gradient(90deg, var(--primary-light), var(--primary));
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }
    .actions {
      display: flex;
      gap: 14px;
      margin-top: 34px;
      flex-wrap: wrap;
      justify-content: center;
    }
    @media (max-width: 720px) {
      .ring { top: 14%; width: 190vw; }
      .grid-lines { background-size: 52px 52px; }
      .bloom { filter: blur(30px); }
      .actions .btn { flex: 1 1 140px; }
    }
  `,
})
export class HeroComponent implements AfterViewInit {
  readonly d = inject(PortfolioService).data;
  private readonly hero = viewChild.required<ElementRef<HTMLElement>>('hero');
  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content');
  private readonly ring = viewChild.required<ElementRef<HTMLElement>>('ring');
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
    const ring = this.ring().nativeElement;

    this.motion.add(
      gsap.context(() => {
        // vòng sáng bừng lên khi vào trang, rồi quầng tím "thở" nhẹ (chỉ là trang trí, chữ đã hiện sẵn)
        gsap.fromTo(ring, { opacity: 0, scale: 0.92 }, { opacity: 1, scale: 1, duration: 1.8, ease: 'power3.out' });
        gsap.to(ring.querySelector('.bloom'), { opacity: 0.6, duration: 3.4, ease: 'sine.inOut', repeat: -1, yoyo: true });

        const scroll = { trigger: hero, start: 'top top', end: 'bottom top', scrub: true };
        gsap.to(content, { yPercent: -16, opacity: 0.15, ease: 'none', scrollTrigger: scroll });
        gsap.to(ring, { yPercent: 8, ease: 'none', scrollTrigger: { ...scroll } });
        const bg = hero.querySelector('.bg');
        if (bg) gsap.to(bg, { yPercent: 12, scale: 1.08, ease: 'none', scrollTrigger: { ...scroll } });
      }, hero),
    );
  }
}
