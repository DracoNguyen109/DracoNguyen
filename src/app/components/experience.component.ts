import { Component, computed, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';

@Component({
  selector: 'app-experience',
  template: `
    <section id="experience" class="section">
      <div class="container">
        <h2 class="section-title">{{ e().title }}</h2>
        @if (e().intro) {
          <p class="intro">{{ e().intro }}</p>
        }
        <div class="grid">
          <div class="stat glass main">
            <span class="eyebrow">{{ e().yearsLabel }}</span>
            <span class="value neon">{{ e().years }}</span>
          </div>
          @for (h of e().highlights; track $index) {
            <div class="stat glass">
              <span class="eyebrow">{{ h.label }}</span>
              <span class="value">{{ h.value }}</span>
            </div>
          }
        </div>
      </div>
    </section>
  `,
  styles: `
    .intro { color: var(--muted); margin: -16px 0 32px; max-width: 640px; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 16px;
    }
    .stat {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 26px 24px;
    }
    .stat.main {
      border-color: var(--border-strong);
      box-shadow: var(--glass-shadow), var(--glow);
    }
    .value {
      font-size: 2.6rem;
      font-weight: 800;
      line-height: 1;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
    }
    .main .value { color: var(--primary-light); }
  `,
})
export class ExperienceComponent {
  private readonly d = inject(PortfolioService).data;
  readonly e = computed(() => this.d().experience);
}
