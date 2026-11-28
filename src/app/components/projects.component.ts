import { Component, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';

@Component({
  selector: 'app-projects',
  template: `
    <section id="projects" class="section section-alt">
      <div class="container">
        <h2 class="section-title">{{ d().projects.title }}</h2>
        <div class="grid">
          @for (project of d().projects.items; track $index) {
            <article class="card">
              @if (project.image) {
                <img class="cover" [src]="project.image" [alt]="project.title" loading="lazy" />
              }
              <div class="body">
                <h3>{{ project.title }}</h3>
                <p>{{ project.description }}</p>
                <ul class="tags">
                  @for (tag of project.tags; track $index) {
                    <li>{{ tag }}</li>
                  }
                </ul>
                <div class="links">
                  @if (project.demoUrl) {
                    <a [href]="project.demoUrl" target="_blank" rel="noopener">{{ d().projects.demoLabel }}</a>
                  }
                  @if (project.repoUrl) {
                    <a [href]="project.repoUrl" target="_blank" rel="noopener">{{ d().projects.repoLabel }}</a>
                  }
                </div>
              </div>
            </article>
          }
        </div>
      </div>
    </section>
  `,
  styles: `
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
      gap: 24px;
    }
    .card {
      display: flex;
      flex-direction: column;
      overflow: hidden;
      border-radius: var(--radius);
      background: var(--bg);
      border: 1px solid var(--border);
      transition: transform 0.2s, border-color 0.2s;
    }
    .card:hover {
      transform: translateY(-4px);
      border-color: var(--primary);
    }
    .cover {
      width: 100%;
      aspect-ratio: 16 / 9;
      object-fit: cover;
      display: block;
    }
    .body {
      display: flex;
      flex-direction: column;
      flex: 1;
      padding: 28px;
    }
    h3 { margin: 0 0 12px; }
    p { color: var(--muted); flex: 1; margin: 0 0 16px; }
    .tags {
      list-style: none;
      padding: 0;
      margin: 0 0 20px;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .tags li {
      font-size: 0.8rem;
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(99, 102, 241, 0.15);
      color: var(--primary-hover);
    }
    .links { display: flex; gap: 20px; font-weight: 600; }
  `,
})
export class ProjectsComponent {
  readonly d = inject(PortfolioService).data;
}
