import { Component, computed, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RouterLink } from '@angular/router';
import { RichPipe } from '../shared/rich-text';
import { RevealDirective } from '../animations/reveal.directive';
import { EditTargetDirective } from '../shared/edit-target.directive';

@Component({
  selector: 'app-pricing',
  imports: [EditTargetDirective, RichPipe, RevealDirective, RouterLink],
  template: `
    <section id="pricing" class="section" appEdit="pricing:title,intro,note" appEditLabel="mục Bảng giá" appEditAdd="pricing/items" appEditAddLabel="Thêm gói chụp">
      <div class="container">
        <h2 class="section-title" appReveal><span [innerHTML]="pr().title | rich"></span></h2>
        @if (pr().intro) {
          <p class="intro" appReveal [revealDelay]="0.1"><span [innerHTML]="pr().intro | rich"></span></p>
        }
        <div class="grid" appReveal="stagger">
          @for (plan of pr().items; track $index) {
            <article class="plan glass" [class.highlighted]="plan.highlighted" [appEdit]="'pricing/items/' + $index" appEditLabel="gói chụp">
              @if (plan.badge) {
                <span class="badge"><span [innerHTML]="plan.badge | rich"></span></span>
              }
              <h3><span [innerHTML]="plan.name | rich"></span></h3>
              <div class="price">
                <span class="amount"><span [innerHTML]="plan.price | rich"></span></span>
                <span class="unit"><span [innerHTML]="plan.unit | rich"></span></span>
              </div>
              @if (plan.description) {
                <p class="desc"><span [innerHTML]="plan.description | rich"></span></p>
              }
              <ul>
                @for (f of plan.features; track $index) {
                  <li><span [innerHTML]="f | rich"></span></li>
                }
              </ul>
              <a routerLink="/bang-gia" fragment="contact" class="btn" [class.btn-primary]="plan.highlighted" [class.btn-light]="!plan.highlighted">
                <span [innerHTML]="plan.buttonLabel | rich"></span>
              </a>
            </article>
          }
        </div>
        @if (pr().note) {
          <p class="note"><span [innerHTML]="pr().note | rich"></span></p>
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
      padding: 34px 28px 28px;
    }
    .plan.highlighted {
      border-color: var(--border-strong);
      box-shadow: var(--glass-shadow), var(--glow-strong);
    }
    .badge {
      position: absolute;
      top: -13px;
      left: 28px;
      padding: 4px 14px;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      background: linear-gradient(180deg, var(--primary-hover), var(--primary-deep));
      color: #fff;
      box-shadow: var(--glow);
    }
    h3 {
      margin: 0 0 14px;
      font-size: 0.82rem;
      font-weight: 600;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .price { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
    .amount { font-size: 2.1rem; font-weight: 800; letter-spacing: -0.02em; }
    .highlighted .amount { color: var(--primary-light); text-shadow: var(--text-glow); }
    .unit { color: var(--muted); }
    .desc { color: var(--muted); margin: 12px 0 0; }
    ul {
      list-style: none;
      padding: 20px 0 0;
      margin: 20px 0 28px;
      display: grid;
      gap: 10px;
      flex: 1;
      border-top: 1px solid var(--border);
      align-content: start;
    }
    li { padding-left: 26px; position: relative; }
    li::before {
      content: '✓';
      position: absolute;
      left: 0;
      color: var(--primary-light);
      font-weight: 700;
      text-shadow: var(--text-glow);
    }
    .btn { text-align: center; }
    .note { color: var(--muted); font-size: 0.9rem; margin-top: 24px; }
  `,
})
export class PricingComponent {
  private readonly d = inject(PortfolioService).data;
  readonly pr = computed(() => this.d().pricing);
}
