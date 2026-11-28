import { Component, computed, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';

@Component({
  selector: 'app-about',
  template: `
    <section id="about" class="section section-alt">
      <div class="container grid">
        @if (p().avatar) {
          <img class="avatar" [src]="p().avatar" [alt]="p().name" />
        } @else {
          <div class="avatar initials">{{ initials() }}</div>
        }
        <div>
          <h2 class="section-title">{{ d().about.title }}</h2>
          @for (paragraph of p().bio; track $index) {
            <p>{{ paragraph }}</p>
          }
          <ul class="info">
            @if (p().location) {
              <li><strong>{{ d().about.locationLabel }}</strong> {{ p().location }}</li>
            }
            @if (p().email) {
              <li>
                <strong>{{ d().about.emailLabel }}</strong>
                <a [href]="'mailto:' + p().email">{{ p().email }}</a>
              </li>
            }
            @if (p().phone) {
              <li>
                <strong>{{ d().about.phoneLabel }}</strong>
                <a [href]="tel()">{{ p().phone }}</a>
              </li>
            }
          </ul>
        </div>
      </div>
    </section>
  `,
  styles: `
    .grid {
      display: grid;
      grid-template-columns: 280px 1fr;
      gap: 56px;
      align-items: center;
    }
    .avatar {
      width: 280px;
      height: 350px;
      border-radius: var(--radius);
      object-fit: cover;
    }
    .initials {
      display: grid;
      place-items: center;
      font-size: 4rem;
      font-weight: 700;
      color: #fff;
      background: linear-gradient(135deg, var(--primary), #a855f7);
    }
    p { color: var(--muted); }
    .info {
      list-style: none;
      padding: 0;
      margin: 24px 0 0;
      display: grid;
      gap: 8px;
    }
    @media (max-width: 720px) {
      .grid { grid-template-columns: 1fr; justify-items: center; }
      .avatar { width: 220px; height: 275px; }
      .initials { font-size: 3rem; }
    }
  `,
})
export class AboutComponent {
  readonly d = inject(PortfolioService).data;
  readonly p = computed(() => this.d().profile);
  readonly tel = computed(() => 'tel:' + this.p().phone.replace(/[^\d+]/g, ''));
  readonly initials = computed(() =>
    this.p()
      .name.split(' ')
      .filter(Boolean)
      .map((w) => w[0])
      .slice(-2)
      .join('')
      .toUpperCase(),
  );
}
