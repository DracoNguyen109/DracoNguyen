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
          <div class="stat main">
            <span class="value">{{ e().years }}</span>
            <span class="label">{{ e().yearsLabel }}</span>
          </div>
          @for (h of e().highlights; track $index) {
            <div class="stat">
              <span class="value">{{ h.value }}</span>
              <span class="label">{{ h.label }}</span>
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
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 20px;
    }
    .stat {
      display: grid;
      gap: 6px;
      padding: 28px;
      border-radius: var(--radius);
      background: var(--bg-alt);
      border: 1px solid var(--border);
    }
    .stat.main {
      background: linear-gradient(135deg, var(--primary), #a855f7);
      border-color: transparent;
      color: #fff;
    }
    .value { font-size: 2.6rem; font-weight: 700; line-height: 1; }
    .label { color: var(--muted); }
    .main .label { color: rgba(255, 255, 255, 0.85); }
  `,
})
export class ExperienceComponent {
  private readonly d = inject(PortfolioService).data;
  readonly e = computed(() => this.d().experience);
}
