import { Component, computed, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe } from '../shared/rich-text';
import { RevealDirective } from '../animations/reveal.directive';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { PricingPlan } from '../data/portfolio.data';
import { BookingState, serviceName } from './booking-form.component';

@Component({
  selector: 'app-pricing',
  imports: [EditTargetDirective, RichPipe, RevealDirective],
  template: `
    <section id="pricing" class="section" appEdit="pricing:title,intro,note" appEditLabel="mục Bảng giá" appEditAdd="pricing/items" appEditAddLabel="Thêm gói chụp">
      <div class="container">
        <header class="section-head">
          <h2 class="section-title" appReveal><span [innerHTML]="pr().title | rich"></span></h2>
          @if (pr().intro) {
            <p class="intro" appReveal [revealDelay]="0.1"><span [innerHTML]="pr().intro | rich"></span></p>
          }
        </header>
        @for (g of groups(); track $index) {
        @if (g.name) {
          <h3 class="cat" appReveal><span [innerHTML]="g.name | rich"></span></h3>
        }
        <div class="grid" appReveal="stagger">
          @for (p of g.plans; track p.index) {
            @let plan = p.plan;
            <article class="plan glass" [class.highlighted]="plan.highlighted" [class.chosen]="isChosen(plan)" [appEdit]="'pricing/items/' + p.index" appEditLabel="gói chụp">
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
              <button type="button" class="btn" [class.btn-primary]="plan.highlighted || isChosen(plan)" [class.btn-light]="!plan.highlighted && !isChosen(plan)" (click)="choose(plan)">
                <span [innerHTML]="plan.buttonLabel | rich"></span>
              </button>
            </article>
          }
        </div>
        }
        @if (pr().note) {
          <p class="note"><span [innerHTML]="pr().note | rich"></span></p>
        }
      </div>
    </section>
  `,
  styles: `
    /* các gói canh giữa, mỗi thẻ rộng 300–380px (ít gói thì không bị lệch trái) */
    .grid {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 24px;
      align-items: stretch;
    }
    .plan {
      flex: 1 1 300px;
      max-width: 380px;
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
    .cat {
      margin: 48px 0 22px;
      text-align: center;
      font-size: 1.3rem;
      font-weight: 800;
      letter-spacing: -0.01em;
      color: var(--text);
      text-transform: none;
    }
    .cat:first-of-type { margin-top: 8px; }
    .plan.chosen { border-color: var(--primary-light); box-shadow: var(--glass-shadow), var(--glow-strong); }
    .plan h3 {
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
  private readonly state = inject(BookingState);
  readonly pr = computed(() => this.d().pricing);
  /** Gói gom theo loại hình chụp (thứ tự theo gói đầu tiên của mỗi loại). */
  readonly groups = computed(() => {
    const out: { name: string; plans: { plan: PricingPlan; index: number }[] }[] = [];
    this.pr().items.forEach((plan, index) => {
      const name = (plan.category ?? '').trim();
      let g = out.find((x) => x.name === name);
      if (!g) out.push((g = { name, plans: [] }));
      g.plans.push({ plan, index });
    });
    return out;
  });

  isChosen(plan: PricingPlan): boolean {
    return !!this.state.service() && this.state.service() === serviceName(plan);
  }

  /** "Chọn gói": điền gói vào form đặt lịch rồi cuộn xuống lịch + form. */
  choose(plan: PricingPlan): void {
    this.state.service.set(serviceName(plan));
    document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
