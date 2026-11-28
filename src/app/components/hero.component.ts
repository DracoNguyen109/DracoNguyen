import { Component, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';

@Component({
  selector: 'app-hero',
  template: `
    <section id="home" class="hero">
      @if (d().hero.backgroundImage) {
        <!-- Ảnh hero là phần tử LCP: dùng <img> + fetchpriority="high", không lazy -->
        <img class="bg" [src]="d().hero.backgroundImage" alt="" fetchpriority="high" decoding="async" />
        <div class="overlay"></div>
      }
      <div class="glow"></div>
      <div class="container content">
        <span class="eyebrow">{{ d().hero.greeting }}</span>
        <h1 class="neon">{{ d().profile.name }}</h1>
        <h2>{{ d().profile.role }}</h2>
        <p class="tagline">{{ d().hero.tagline }}</p>
        <div class="actions">
          <a href="#projects" class="btn btn-primary">{{ d().hero.primaryButton }}</a>
          <a href="#pricing" class="btn btn-light">{{ d().hero.secondaryButton }}</a>
        </div>
      </div>
    </section>
  `,
  styles: `
    .hero {
      position: relative;
      min-height: clamp(560px, calc(100vh - 72px), 960px);
      min-height: clamp(560px, calc(100svh - 72px), 960px);
      display: flex;
      align-items: center;
      overflow: hidden;
      isolation: isolate;
    }
    .bg {
      position: absolute;
      inset: 0;
      z-index: -3;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .overlay {
      position: absolute;
      inset: 0;
      z-index: -2;
      background: linear-gradient(180deg, var(--overlay), var(--bg));
    }
    .glow {
      position: absolute;
      left: 50%;
      top: 42%;
      z-index: -1;
      width: min(720px, 90vw);
      height: 340px;
      transform: translate(-50%, -50%);
      /* Nhiều điểm dừng để ánh sáng tắt dần mượt, không tạo viền vòng tròn */
      background: radial-gradient(
        closest-side,
        var(--halo),
        var(--halo-mid) 40%,
        var(--halo-low) 70%,
        transparent
      );
      pointer-events: none;
    }
    .content {
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    h1 {
      font-size: clamp(3rem, 10vw, 6.5rem);
      font-weight: 800;
      letter-spacing: -0.035em;
      line-height: 1.02;
      margin: 14px 0 10px;
    }
    h2 {
      font-size: clamp(1.3rem, 3.6vw, 2rem);
      font-weight: 600;
      color: var(--muted);
      margin: 0 0 18px;
    }
    .tagline {
      max-width: 580px;
      font-size: 1.08rem;
      color: var(--muted);
      margin: 0;
    }
    .actions {
      display: flex;
      gap: 14px;
      margin-top: 36px;
      flex-wrap: wrap;
      justify-content: center;
    }
  `,
})
export class HeroComponent {
  readonly d = inject(PortfolioService).data;
}
