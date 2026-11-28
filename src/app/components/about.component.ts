import { Component } from '@angular/core';
import { PROFILE } from '../data/portfolio.data';

@Component({
  selector: 'app-about',
  template: `
    <section id="about" class="section section-alt">
      <div class="container grid">
        <div class="avatar">{{ initials }}</div>
        <div>
          <h2 class="section-title">Giới thiệu</h2>
          @for (paragraph of profile.about; track $index) {
            <p>{{ paragraph }}</p>
          }
          <ul class="info">
            <li><strong>Địa điểm:</strong> {{ profile.location }}</li>
            <li><strong>Email:</strong> <a [href]="'mailto:' + profile.email">{{ profile.email }}</a></li>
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
      .avatar { width: 180px; height: 180px; font-size: 3rem; }
    }
  `,
})
export class AboutComponent {
  readonly profile = PROFILE;
  readonly initials = PROFILE.name
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .slice(-2)
    .join('')
    .toUpperCase();
}
