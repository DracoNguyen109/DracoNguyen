import { Component, computed, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';

@Component({
  selector: 'app-pricing',
  template: `
    <section id="pricing" class="section">
      <div class="container">
        <h2 class="section-title">{{ pr().title }}</h2>
        @if (pr().intro) {
          <p class="intro">{{ pr().intro }}</p>
        }
        <div class="grid">
          @for (plan of pr().items; track $index) {
            <article class="plan" [class.highlighted]="plan.highlighted">
              @if (plan.badge) {
                <span class="badge">{{ plan.badge }}</span>
              }
              <h3>{{ plan.name }}</h3>
              <div class="price">
                <span class="amount">{{ plan.price }}</span>
                <span class="unit">{{ plan.unit }}</span>
              </div>
              @if (plan.description) {
                <p class="desc">{{ plan.description }}</p>
              }
              <ul>
                @for (f of plan.features; track $index) {
                  <li>{{ f }}</li>
                }
              </ul>
              <a href="#contact" class="btn" [class.btn-primary]="plan.highlighted" [class.btn-outline]="!plan.highlighted">
                {{ plan.buttonLabel }}
              </a>
            </article>
          }
        </div>
        @if (pr().note) {
          <p class="note">{{ pr().note }}</p>
        }
      </div>
    </section>
  `,
  styles: `
    .intro { color: var(--muted); margin: -16px 0 32px; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 24px;
      align-items: stretch;
    }
    .plan {
      position: relative;
      display: flex;
      flex-direction: column;
      padding: 32px 28px;
      border-radius: var(--radius);
      background: var(--bg-alt);
      border: 1px solid var(--border);
    }
    .plan.highlighted { border: 2px solid var(--primary); }
    .badge {
      position: absolute;
      top: -12px;
      left: 28px;
      padding: 3px 12px;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 600;
      background: var(--primary);
      color: #fff;
    }
    h3 { margin: 0 0 12px; font-size: 1.2rem; }
    .price { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
    .amount { font-size: 2rem; font-weight: 700; }
    .unit { color: var(--muted); }
    .desc { color: var(--muted); margin: 12px 0 0; }
    ul { list-style: none; padding: 0; margin: 20px 0 28px; display: grid; gap: 10px; flex: 1; }
    li { padding-left: 24px; position: relative; }
    li::before { content: '✓'; position: absolute; left: 0; color: var(--primary-hover); font-weight: 700; }
    .btn { text-align: center; }
    .note { color: var(--muted); font-size: 0.9rem; margin-top: 24px; }
  `,
})
export class PricingComponent {
  private readonly d = inject(PortfolioService).data;
  readonly pr = computed(() => this.d().pricing);
}
