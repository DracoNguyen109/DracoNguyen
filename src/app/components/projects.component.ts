import { Component } from '@angular/core';
import { PROJECTS } from '../data/portfolio.data';

@Component({
  selector: 'app-projects',
  template: `
    <section id="projects" class="section section-alt">
      <div class="container">
        <h2 class="section-title">Dự án</h2>
        <div class="grid">
          @for (project of projects; track project.title) {
            <article class="card">
              <h3>{{ project.title }}</h3>
              <p>{{ project.description }}</p>
              <ul class="tags">
                @for (tag of project.tags; track tag) {
                  <li>{{ tag }}</li>
                }
              </ul>
              <div class="links">
                @if (project.demoUrl) {
                  <a [href]="project.demoUrl" target="_blank" rel="noopener">Demo ↗</a>
                }
                @if (project.repoUrl) {
                  <a [href]="project.repoUrl" target="_blank" rel="noopener">Mã nguồn ↗</a>
                }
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
      padding: 28px;
      border-radius: var(--radius);
      background: var(--bg);
      border: 1px solid var(--border);
      transition: transform 0.2s, border-color 0.2s;
    }
    .card:hover {
      transform: translateY(-4px);
      border-color: var(--primary);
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
  readonly projects = PROJECTS;
}
