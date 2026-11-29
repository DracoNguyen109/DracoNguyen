import { AfterViewInit, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe } from '../shared/rich-text';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';

@Component({
  selector: 'app-navbar',
  imports: [RichPipe],
  template: `
    <header class="navbar">
      <div class="container inner">
        <a href="#home" class="logo"><span [innerHTML]="d().site.logoText | rich"></span></a>

        <button class="toggle" (click)="open.set(!open())" aria-label="Menu" [attr.aria-expanded]="open()">
          @if (d().nav.menuIcon) {
            <img [src]="d().nav.menuIcon" alt="" width="22" height="22" />
          } @else {
            ☰
          }
        </button>

        <nav [class.open]="open()">
          @for (link of links(); track link.id) {
            <a class="pill" [href]="'#' + link.id" (click)="open.set(false)"><span [innerHTML]="link.label | rich"></span></a>
          }
        </nav>
      </div>
      <div class="progress" #progress></div>
    </header>
  `,
  styles: `
    /* Header dính trên cùng, đi theo khi cuộn trang */
    .navbar {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      z-index: 20;
      background: var(--nav-bg);
      backdrop-filter: blur(16px) saturate(160%);
      -webkit-backdrop-filter: blur(16px) saturate(160%);
      border-bottom: 1px solid var(--border);
    }
    /* Chia 2 bên: tên sát trái, các nút sát phải (tràn hết chiều ngang, không bó vào container) */
    .inner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: 72px;
      max-width: none;
      padding: 0 clamp(20px, 3vw, 40px);
    }
    /* Vạch tiến độ cuộn: GSAP chỉnh scaleX từ 0 → 1 (mặc định ẩn, chỉ là trang trí) */
    .progress {
      position: absolute;
      left: 0;
      right: 0;
      bottom: -1px;
      height: 2px;
      transform: scaleX(0);
      transform-origin: left center;
      background: linear-gradient(90deg, var(--primary-deep), var(--primary-light));
      box-shadow: var(--glow);
      pointer-events: none;
    }
    .logo {
      font-weight: 800;
      font-size: 1.2rem;
      letter-spacing: -0.01em;
      color: var(--text);
    }
    nav {
      display: flex;
      gap: 8px;
    }
    .pill {
      padding: 8px 18px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.025);
      color: var(--text);
      font-size: 0.92rem;
      font-weight: 600;
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    .pill:hover {
      border-color: var(--border-strong);
      box-shadow: var(--hover-glow);
    }
    .toggle {
      display: none;
      width: 44px;
      height: 44px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.03);
      color: var(--text);
      font-size: 1.2rem;
      cursor: pointer;
    }
    .toggle img {
      display: block;
      margin: auto;
    }
    @media (max-width: 820px) {
      .toggle { display: block; }
      nav {
        display: none;
        position: absolute;
        top: 72px;
        left: 0;
        right: 0;
        flex-direction: column;
        gap: 8px;
        padding: 16px 24px 20px;
        background: var(--nav-bg-solid);
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        border-bottom: 1px solid var(--border);
      }
      nav.open { display: flex; }
      .pill { text-align: center; padding: 12px 18px; }
    }
  `,
})
export class NavbarComponent implements AfterViewInit {
  readonly d = inject(PortfolioService).data;
  readonly open = signal(false);
  private readonly progress = viewChild.required<ElementRef<HTMLElement>>('progress');
  private readonly motion = useMotion();

  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;
    const bar = this.progress().nativeElement;
    this.motion.add(
      gsap.context(() => {
        gsap.to(bar, {
          scaleX: 1,
          ease: 'none',
          scrollTrigger: { trigger: document.documentElement, start: 'top top', end: 'bottom bottom', scrub: 0.3 },
        });
      }),
    );
  }
  readonly links = computed(() => {
    const nav = this.d().nav;
    return [
      { id: 'about', label: nav.about },
      { id: 'projects', label: nav.projects },
      { id: 'pricing', label: nav.pricing },
    ].filter((l) => l.label);
  });
}
