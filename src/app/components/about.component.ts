import { Component, computed, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';

@Component({
  selector: 'app-about',
  template: `
    <section id="about" class="section section-alt">
      <div class="container grid">
        @if (d().about.avatar) {
          <img class="avatar" [src]="d().about.avatar" [alt]="d().hero.name" />
        } @else {
          <div class="avatar initials">{{ initials() }}</div>
        }
        <div>
          <h2 class="section-title">{{ d().about.title }}</h2>
          @for (paragraph of d().about.paragraphs; track $index) {
            <p>{{ paragraph }}</p>
          }
          <ul class="info">
            <li><strong>{{ d().about.locationLabel }}</strong> {{ d().about.location }}</li>
            <li>
              <strong>{{ d().about.emailLabel }}</strong>
              <a [href]="'mailto:' + d().about.email">{{ d().about.email }}</a>
            </li>
          </ul>
        </div>
      </div>
    </section>
  `,
  styles: `
    .grid {
      display: grid;
      grid-template-columns: 240px 1fr;
      gap: 56px;
      align-items: center;
    }
    .avatar {
      width: 240px;
      height: 240px;
      border-radius: 50%;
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
      .avatar { width: 180px; height: 180px; }
      .initials { font-size: 3rem; }
    }
  `,
})
export class AboutComponent {
  readonly d = inject(PortfolioService).data;
  readonly initials = computed(() =>
    this.d()
      .hero.name.split(' ')
      .filter(Boolean)
      .map((w) => w[0])
      .slice(-2)
      .join('')
      .toUpperCase(),
  );
}
