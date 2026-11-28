import { Component, computed, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';

@Component({
  selector: 'app-hero',
  template: `
    <section id="home" class="hero" [style.background-image]="background()">
      <div class="container">
        <p class="hello">{{ d().hero.greeting }}</p>
        <h1>{{ d().profile.name }}</h1>
        <h2>{{ d().profile.role }}</h2>
        <p class="tagline">{{ d().hero.tagline }}</p>
        <div class="actions">
          <a href="#projects" class="btn btn-primary">{{ d().hero.primaryButton }}</a>
          <a href="#pricing" class="btn btn-outline">{{ d().hero.secondaryButton }}</a>
        </div>
      </div>
    </section>
  `,
  styles: `
    .hero {
      min-height: calc(100vh - 64px);
      display: flex;
      align-items: center;
      background-image: radial-gradient(circle at 80% 20%, rgba(99, 102, 241, 0.25), transparent 50%);
      background-size: cover;
      background-position: center;
    }
    .hello {
      color: var(--primary-hover);
      font-weight: 600;
      margin: 0;
    }
    h1 {
      font-size: clamp(2.5rem, 7vw, 4.5rem);
      margin: 8px 0;
      line-height: 1.1;
    }
    h2 {
      font-size: clamp(1.4rem, 4vw, 2.2rem);
      color: var(--muted);
      margin: 0 0 20px;
      font-weight: 500;
    }
    .tagline {
      max-width: 560px;
      font-size: 1.1rem;
      color: var(--muted);
    }
    .actions {
      display: flex;
      gap: 16px;
      margin-top: 32px;
      flex-wrap: wrap;
    }
  `,
})
export class HeroComponent {
  readonly d = inject(PortfolioService).data;
  readonly background = computed(() => {
    const img = this.d().hero.backgroundImage;
    return img ? `linear-gradient(rgba(15, 23, 42, 0.7), rgba(15, 23, 42, 0.92)), url("${img}")` : null;
  });
}
