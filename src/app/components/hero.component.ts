import { AfterViewInit, Component, ElementRef, inject, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RouterLink } from '@angular/router';
import { RichPipe } from '../shared/rich-text';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';

import { EditedImgComponent } from '../shared/edited-img.component';
@Component({
  selector: 'app-hero',
  imports: [RichPipe, RouterLink, EditedImgComponent],
  template: `
    <section id="home" class="hero" #hero>
      @if (d().hero.backgroundImage) {
        <!-- Ảnh hero là phần tử LCP: <img> bên trong app-img có fetchpriority="high", không lazy -->
        <app-img class="bg" [src]="d().hero.backgroundImage" fit="cover" [priority]="true" />
        <div class="overlay"></div>
      }
      <div class="container content" #content>
        <h1>
          @if (d().hero.greeting) {
            <span class="greet"><span [innerHTML]="d().hero.greeting | rich"></span></span>
          }
          <span class="name"><span [innerHTML]="d().profile.name | rich"></span></span>
        </h1>
        <p class="role"><span [innerHTML]="d().profile.role | rich"></span></p>
        @if (d().hero.tagline) {
          <p class="tagline"><span [innerHTML]="d().hero.tagline | rich"></span></p>
        }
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
      padding-top: 72px;
      min-height: clamp(620px, 100vh, 1000px);
      min-height: clamp(620px, 100svh, 1000px);
      display: flex;
      align-items: center;
      overflow: hidden;
      isolation: isolate;
    }
    .bg {
      position: absolute;
      inset: 0;
      z-index: -2;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .overlay {
      position: absolute;
      inset: 0;
      z-index: -1;
      background: linear-gradient(180deg, var(--overlay), var(--bg));
    }
    .content {
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    /* "Mình là Draco Nguyen": màu trắng, KHÔNG phát sáng */
    h1 {
      margin: 0;
      color: var(--text);
      font-size: clamp(2.6rem, 8.5vw, 6.2rem);
      font-weight: 800;
      letter-spacing: -0.035em;
      line-height: 1.04;
    }
    /* "Xin chào, mình là" 1 dòng riêng, tên nằm trọn ở dòng dưới (không bị ngắt giữa tên). */
    .greet {
      display: block;
      font-weight: 400;
      color: var(--text);
    }
    .name {
      display: block;
      white-space: nowrap;
    }
    /* "Photographer": màu tím */
    .role {
      margin: 14px 0 0;
      font-size: clamp(1.5rem, 4.4vw, 3rem);
      font-weight: 700;
      letter-spacing: -0.01em;
      line-height: 1.15;
      background: linear-gradient(90deg, var(--primary-light), var(--primary));
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }
    .tagline {
      max-width: 560px;
      margin: 22px 0 0;
      font-size: 1.08rem;
      color: var(--muted);
    }
    .actions {
      display: flex;
      gap: 14px;
      margin-top: 38px;
      flex-wrap: wrap;
      justify-content: center;
    }
    @media (max-width: 560px) {
      .greet { display: block; margin: 0 0 4px; font-size: 0.5em; }
    }
  `,
})
export class HeroComponent implements AfterViewInit {
  readonly d = inject(PortfolioService).data;
  private readonly hero = viewChild.required<ElementRef<HTMLElement>>('hero');
  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content');
  private readonly motion = useMotion();

  /**
   * Hiệu ứng hero (GSAP). KHÔNG ẩn tên/ảnh lúc tải trang (giữ LCP).
   * Khi cuộn xuống: chữ trôi lên + mờ dần, ảnh nền trôi chậm hơn (parallax).
   */
  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;

    const hero = this.hero().nativeElement;
    const content = this.content().nativeElement;

    this.motion.add(
      gsap.context(() => {
        const scroll = { trigger: hero, start: 'top top', end: 'bottom top', scrub: true };
        gsap.to(content, { yPercent: -18, opacity: 0.15, ease: 'none', scrollTrigger: scroll });
        const bg = hero.querySelector('.bg');
        if (bg) gsap.to(bg, { yPercent: 12, scale: 1.08, ease: 'none', scrollTrigger: { ...scroll } });
      }, hero),
    );
  }
}
