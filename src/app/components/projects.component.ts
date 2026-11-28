import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { Project } from '../data/portfolio.data';
import { PortfolioService } from '../services/portfolio.service';

@Component({
  selector: 'app-projects',
  template: `
    <section id="projects" class="section section-alt">
      <div class="container">
        <h2 class="section-title">{{ d().projects.title }}</h2>
        @if (d().projects.intro) {
          <p class="intro">{{ d().projects.intro }}</p>
        }
        <div class="grid">
          @for (project of d().projects.items; track $index) {
            <button type="button" class="card" (click)="openAlbum(project)" [disabled]="!photosOf(project).length">
              <div class="cover">
                @if (project.cover || project.images[0]) {
                  <img [src]="project.cover || project.images[0]" [alt]="project.title" loading="lazy" />
                }
                @if (photosOf(project).length) {
                  <span class="count">{{ photosOf(project).length }} {{ d().projects.photosLabel }}</span>
                }
              </div>
              <div class="body">
                @if (project.category) {
                  <span class="category">{{ project.category }}</span>
                }
                <h3>{{ project.title }}</h3>
                @if (project.date || project.location) {
                  <span class="meta">{{ project.date }}{{ project.date && project.location ? ' · ' : '' }}{{ project.location }}</span>
                }
                @if (project.description) {
                  <p>{{ project.description }}</p>
                }
                @if (photosOf(project).length) {
                  <span class="view">{{ d().projects.viewLabel }} →</span>
                }
              </div>
            </button>
          }
        </div>
      </div>
    </section>

    @if (album(); as a) {
      <div class="lightbox" (click)="close()">
        <button type="button" class="lb-close" (click)="close()" aria-label="Đóng">✕</button>
        <div class="lb-title">{{ a.title }} · {{ index() + 1 }}/{{ photos().length }}</div>
        @if (photos().length > 1) {
          <button type="button" class="lb-nav prev" (click)="step(-1, $event)" aria-label="Ảnh trước">‹</button>
          <button type="button" class="lb-nav next" (click)="step(1, $event)" aria-label="Ảnh sau">›</button>
        }
        <img class="lb-img" [src]="photos()[index()]" [alt]="a.title" (click)="$event.stopPropagation()" />
      </div>
    }
  `,
  styles: `
    .intro { color: var(--muted); margin: -16px 0 32px; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
      gap: 24px;
    }
    .card {
      display: flex;
      flex-direction: column;
      padding: 0;
      overflow: hidden;
      text-align: left;
      font: inherit;
      color: inherit;
      cursor: pointer;
      border-radius: var(--radius);
      background: var(--bg);
      border: 1px solid var(--border);
      transition: transform 0.2s, border-color 0.2s;
    }
    .card:disabled { cursor: default; }
    .card:not(:disabled):hover { transform: translateY(-4px); border-color: var(--primary); }
    .cover {
      position: relative;
      aspect-ratio: 4 / 3;
      background: linear-gradient(135deg, var(--bg-alt), var(--border));
    }
    .cover img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 0.4s; }
    .card:not(:disabled):hover .cover img { transform: scale(1.04); }
    .cover { overflow: hidden; }
    .count {
      position: absolute;
      right: 12px;
      bottom: 12px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 0.8rem;
      background: rgba(0, 0, 0, 0.6);
      color: #fff;
    }
    .body { display: grid; gap: 6px; padding: 22px; }
    .category {
      justify-self: start;
      font-size: 0.75rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--primary-hover);
    }
    h3 { margin: 0; font-size: 1.2rem; }
    .meta { color: var(--muted); font-size: 0.9rem; }
    p { color: var(--muted); margin: 6px 0 0; }
    .view { margin-top: 8px; font-weight: 600; color: var(--primary-hover); }

    .lightbox {
      position: fixed;
      inset: 0;
      z-index: 50;
      display: grid;
      place-items: center;
      padding: 56px 64px;
      background: rgba(0, 0, 0, 0.92);
    }
    .lb-img { max-width: 100%; max-height: calc(100vh - 112px); object-fit: contain; }
    .lb-title { position: absolute; top: 18px; left: 24px; color: #fff; }
    .lb-close, .lb-nav {
      position: absolute;
      border: none;
      background: rgba(255, 255, 255, 0.1);
      color: #fff;
      cursor: pointer;
      border-radius: 50%;
    }
    .lb-close { top: 12px; right: 16px; width: 40px; height: 40px; font-size: 1.1rem; }
    .lb-nav { top: 50%; transform: translateY(-50%); width: 48px; height: 48px; font-size: 2rem; line-height: 1; }
    .lb-nav:hover, .lb-close:hover { background: rgba(255, 255, 255, 0.25); }
    .prev { left: 8px; }
    .next { right: 8px; }
    @media (max-width: 720px) {
      .lightbox { padding: 56px 8px; }
    }
  `,
})
export class ProjectsComponent {
  readonly d = inject(PortfolioService).data;
  readonly album = signal<Project | null>(null);
  readonly index = signal(0);
  readonly photos = computed(() => {
    const a = this.album();
    return a ? this.photosOf(a) : [];
  });

  /** Ảnh của album: ảnh bìa + các ảnh trong album (không trùng). */
  photosOf(p: Project): string[] {
    return [...new Set([p.cover, ...p.images].filter(Boolean))];
  }

  openAlbum(p: Project): void {
    if (!this.photosOf(p).length) return;
    this.album.set(p);
    this.index.set(0);
    document.body.style.overflow = 'hidden';
  }

  close(): void {
    this.album.set(null);
    document.body.style.overflow = '';
  }

  step(delta: number, event?: Event): void {
    event?.stopPropagation();
    const n = this.photos().length;
    if (n) this.index.update((i) => (i + delta + n) % n);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (!this.album()) return;
    if (e.key === 'Escape') this.close();
    if (e.key === 'ArrowLeft') this.step(-1);
    if (e.key === 'ArrowRight') this.step(1);
  }
}
