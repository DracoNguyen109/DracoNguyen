import { Component } from '@angular/core';
import { PROFILE } from '../data/portfolio.data';

@Component({
  selector: 'app-hero',
  template: `
    <section id="home" class="hero">
      <div class="container">
        <p class="hello">Xin chào, mình là</p>
        <h1>{{ profile.name }}</h1>
        <h2>{{ profile.role }}</h2>
        <p class="tagline">{{ profile.tagline }}</p>
        <div class="actions">
          <a href="#projects" class="btn btn-primary">Xem dự án</a>
          <a href="#contact" class="btn btn-outline">Liên hệ</a>
        </div>
      </div>
    </section>
  `,
  styles: `
    .hero {
      min-height: calc(100vh - 64px);
      display: flex;
      align-items: center;
      background: radial-gradient(circle at 80% 20%, rgba(99, 102, 241, 0.25), transparent 50%);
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
  readonly profile = PROFILE;
}
