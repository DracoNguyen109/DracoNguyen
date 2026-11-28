import { Component, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';

@Component({
  selector: 'app-skills',
  template: `
    <section id="skills" class="section">
      <div class="container">
        <h2 class="section-title">{{ d().skills.title }}</h2>
        <div class="grid">
          @for (skill of d().skills.items; track $index) {
            <div class="skill">
              <div class="label">
                <span>{{ skill.name }}</span>
                <span class="pct">{{ skill.level }}%</span>
              </div>
              <div class="bar"><div class="fill" [style.width.%]="skill.level"></div></div>
            </div>
          }
        </div>
      </div>
    </section>
  `,
  styles: `
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 28px 48px;
    }
    .label {
      display: flex;
      justify-content: space-between;
      margin-bottom: 8px;
      font-weight: 500;
    }
    .pct { color: var(--muted); }
    .bar {
      height: 8px;
      border-radius: 4px;
      background: var(--bg-alt);
      overflow: hidden;
    }
    .fill {
      height: 100%;
      border-radius: 4px;
      background: linear-gradient(90deg, var(--primary), #a855f7);
    }
  `,
})
export class SkillsComponent {
  readonly d = inject(PortfolioService).data;
}
