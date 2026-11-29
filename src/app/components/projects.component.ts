import { Component, ElementRef, HostListener, computed, inject, signal } from '@angular/core';
import { Project } from '../data/portfolio.data';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, PlainPipe } from '../shared/rich-text';
import { RevealDirective } from '../animations/reveal.directive';
import { loadGsap, prefersReducedMotion } from '../animations/motion';

@Component({
  selector: 'app-projects',
  imports: [RichPipe, PlainPipe, RevealDirective],
  template: `
    <section id="projects" class="section section-alt">
      <div class="container">
        <h2 class="section-title" appReveal><span [innerHTML]="d().projects.title | rich"></span></h2>
        @if (d().projects.intro) {
          <p class="intro" appReveal [revealDelay]="0.1"><span [innerHTML]="d().projects.intro | rich"></span></p>
        }
        <div class="grid" appReveal="stagger">
          @for (project of d().projects.items; track $index) {
            <button type="button" class="card glass" (click)="openAlbum(project)" [disabled]="!photosOf(project).length">
              <div class="cover">
                @if (project.cover || project.images[0]) {
                  <img [src]="project.cover || project.images[0]" [alt]="project.title | plain" width="400" height="300" loading="lazy" decoding="async" />
                }
                @if (photosOf(project).length) {
                  <span class="count">{{ photosOf(project).length }} <span [innerHTML]="d().projects.photosLabel | rich"></span></span>
                }
              </div>
              <div class="body">
                @if (project.category) {
                  <span class="chip category"><span [innerHTML]="project.category | rich"></span></span>
                }
                <h3><span [innerHTML]="project.title | rich"></span></h3>
                @if (project.date || project.location) {
                  <span class="meta"><span [innerHTML]="project.date | rich"></span>{{ project.date && project.location ? ' · ' : '' }}<span [innerHTML]="project.location | rich"></span></span>
                }
                @if (project.description) {
                  <p><span [innerHTML]="project.description | rich"></span></p>
                }
                @if (photosOf(project).length) {
                  <span class="view"><span [innerHTML]="d().projects.viewLabel | rich"></span> →</span>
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
        <div class="lb-title"><span [innerHTML]="a.title | rich"></span> · {{ index() + 1 }}/{{ photos().length }}</div>
        @if (photos().length > 1) {
          <button type="button" class="lb-nav prev" (click)="step(-1, $event)" aria-label="Ảnh trước">‹</button>
          <button type="button" class="lb-nav next" (click)="step(1, $event)" aria-label="Ảnh sau">›</button>
        }
        <img class="lb-img" [src]="photos()[index()]" [alt]="a.title | plain" (click)="$event.stopPropagation()" />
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
      transition: transform 0.25s, border-color 0.25s, box-shadow 0.25s;
    }
    .card:disabled { cursor: default; }
    .card:not(:disabled):hover {
      transform: translateY(-4px);
      border-color: var(--border-strong);
      box-shadow: var(--glass-shadow), var(--glow);
    }
    .cover {
      position: relative;
      overflow: hidden;
      aspect-ratio: 4 / 3;
      background: radial-gradient(circle at 50% 40%, var(--primary-soft), transparent 70%), var(--surface);
    }
    .cover img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transition: transform 0.5s;
    }
    .card:not(:disabled):hover .cover img { transform: scale(1.04); }
    .count {
      position: absolute;
      right: 12px;
      bottom: 12px;
      padding: 4px 12px;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 600;
      background: var(--nav-bg);
      border: 1px solid var(--border);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      color: var(--text);
    }
    .body { display: grid; gap: 6px; padding: 22px 22px 24px; }
    .category { justify-self: start; margin-bottom: 4px; }
    h3 { margin: 0; font-size: 1.2rem; font-weight: 700; }
    .meta { color: var(--muted); font-size: 0.88rem; }
    p { color: var(--muted); margin: 6px 0 0; }
    .view { margin-top: 10px; font-weight: 600; color: var(--primary-light); }

    .lightbox {
      position: fixed;
      inset: 0;
      z-index: 50;
      display: grid;
      place-items: center;
      padding: 64px 72px;
      background: var(--nav-bg-solid);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
    }
    .lb-img {
      max-width: 100%;
      max-height: calc(100vh - 128px);
      object-fit: contain;
      border-radius: 12px;
      box-shadow: 0 0 60px var(--halo);
    }
    .lb-title { position: absolute; top: 20px; left: 24px; color: var(--muted); font-weight: 600; }
    .lb-close, .lb-nav {
      position: absolute;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.05);
      color: var(--text);
      cursor: pointer;
      border-radius: 50%;
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    .lb-close { top: 14px; right: 16px; width: 42px; height: 42px; font-size: 1rem; }
    .lb-nav { top: 50%; transform: translateY(-50%); width: 50px; height: 50px; font-size: 1.8rem; line-height: 1; }
    .lb-nav:hover, .lb-close:hover { border-color: var(--border-strong); box-shadow: var(--hover-glow); }
    .prev { left: 8px; }
    .next { right: 8px; }
    @media (max-width: 720px) {
      .lightbox { padding: 56px 8px; }
    }
  `,
})
export class ProjectsComponent {
  readonly d = inject(PortfolioService).data;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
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
    this.animate('open');
  }

  async close(): Promise<void> {
    if (!this.album()) return;
    await this.animate('close');
    this.album.set(null);
    document.body.style.overflow = '';
  }

  step(delta: number, event?: Event): void {
    event?.stopPropagation();
    const n = this.photos().length;
    if (!n) return;
    this.index.update((i) => (i + delta + n) % n);
    this.animate(delta > 0 ? 'next' : 'prev');
  }

  /** Hiệu ứng album (GSAP): mở/đóng mờ dần, chuyển ảnh trượt nhẹ. Chỉ transform + opacity. */
  private async animate(kind: 'open' | 'close' | 'next' | 'prev'): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    await new Promise(requestAnimationFrame); // chờ Angular vẽ lightbox / ảnh mới
    const box = this.host.nativeElement.querySelector<HTMLElement>('.lightbox');
    const img = this.host.nativeElement.querySelector<HTMLElement>('.lb-img');
    if (!box || !img) return;
    gsap.killTweensOf([box, img]);
    if (kind === 'open') {
      gsap.fromTo(box, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power2.out' });
      gsap.fromTo(img, { opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'power3.out' });
    } else if (kind === 'close') {
      await gsap.to(box, { opacity: 0, duration: 0.22, ease: 'power2.in' });
    } else {
      const x = kind === 'next' ? 40 : -40;
      gsap.fromTo(img, { opacity: 0, x }, { opacity: 1, x: 0, duration: 0.4, ease: 'power3.out' });
    }
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (!this.album()) return;
    if (e.key === 'Escape') this.close();
    if (e.key === 'ArrowLeft') this.step(-1);
    if (e.key === 'ArrowRight') this.step(1);
  }
}
