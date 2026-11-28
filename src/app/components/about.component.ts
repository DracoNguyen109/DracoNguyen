import { Component, computed, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';

@Component({
  selector: 'app-about',
  template: `
    <section id="about" class="section section-alt">
      <div class="container grid">
        <div class="avatar-frame glass">
          @if (p().avatar) {
            <img class="avatar" [src]="p().avatar" [alt]="p().name" width="280" height="350" loading="lazy" decoding="async" />
          } @else {
            <div class="avatar initials">{{ initials() }}</div>
          }
        </div>
        <div class="text glass">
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
      grid-template-columns: 300px 1fr;
      gap: 28px;
      align-items: stretch;
    }
    .avatar-frame {
      align-self: start;
      padding: 10px;
      border-color: var(--border-strong);
      box-shadow: var(--glass-shadow), var(--glow);
    }
    .avatar {
      display: block;
      width: 100%;
      height: auto;
      aspect-ratio: 4 / 5;
      border-radius: calc(var(--radius) - 6px);
      object-fit: cover;
    }
    .initials {
      display: grid;
      place-items: center;
      font-size: 4.5rem;
      font-weight: 800;
      color: #fff;
      text-shadow: var(--text-glow);
      background: radial-gradient(circle at 50% 35%, var(--primary-soft), transparent 70%), var(--surface);
    }
    .text { padding: 36px 40px; }
    p { color: var(--muted); }
    .info {
      list-style: none;
      padding: 20px 0 0;
      margin: 24px 0 0;
      display: grid;
      gap: 10px;
      border-top: 1px solid var(--border);
    }
    .info strong { color: var(--text); margin-right: 4px; }
    @media (max-width: 820px) {
      .grid { grid-template-columns: 1fr; }
      .avatar-frame { width: min(300px, 100%); justify-self: center; }
      .text { padding: 28px 24px; }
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
