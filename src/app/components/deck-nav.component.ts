import { Component, ElementRef, OnDestroy, computed, effect, inject, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, PlainPipe } from '../shared/rich-text';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { loadGsap, prefersReducedMotion } from '../animations/motion';
import { SLIDE_COUNT, deckBusy, deckGo, deckIndex } from '../shared/deck';

/**
 * Nút chuyển phần của trang Home dạng slide (máy tính): viên kính ở giữa đáy màn hình
 * [˄] ● ○ ○ ○ [Tiếp ˅]. Đây là cách DUY NHẤT để sang phần khác (trang không cuộn).
 * Đứng yên ở 1 phần quá 3.5 giây mà chưa bấm → nút ˅ nhún lên xuống + vòng sáng lan ra để gợi ý (GSAP).
 * Đang chuyển phần thì nút tạm khoá. Chữ nút sửa ở /admin → Phần mở đầu.
 */
@Component({
  selector: 'app-deck-nav',
  imports: [RichPipe, PlainPipe, EditTargetDirective],
  template: `
    <nav class="deck-nav" appEdit="hero:nextLabel,prevLabel" appEditLabel="nút chuyển phần" [attr.aria-label]="d().hero.nextLabel | plain">
      @if (index() > 0) {
        <button type="button" class="nav-btn up" [disabled]="busy()" (click)="go(-1)" [attr.aria-label]="d().hero.prevLabel | plain" [title]="d().hero.prevLabel | plain">
          <span class="chev" aria-hidden="true">‹</span>
        </button>
      }
      <span class="dots" aria-hidden="true">
        @for (k of slides; track k) {
          <span class="dot" [class.on]="k === index()"></span>
        }
      </span>
      @if (index() < slides.length - 1) {
        <button type="button" class="nav-btn down" #down [disabled]="busy()" (click)="go(1)" [attr.aria-label]="d().hero.nextLabel | plain">
          <span class="pulse" #pulse aria-hidden="true"></span>
          @if (d().hero.nextLabel) {
            <span class="label"><span [innerHTML]="d().hero.nextLabel | rich"></span></span>
          }
          <span class="chev" aria-hidden="true">‹</span>
        </button>
      }
    </nav>
  `,
  styles: `
    .deck-nav {
      position: fixed;
      left: 50%;
      bottom: 18px;
      z-index: 50; /* dưới nút chatbot (55) */
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 5px;
      translate: -50% 0;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--nav-bg);
      backdrop-filter: blur(14px) saturate(150%);
      -webkit-backdrop-filter: blur(14px) saturate(150%);
    }
    .nav-btn {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      height: 40px;
      min-width: 40px;
      padding: 0 12px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--muted);
      font: inherit;
      font-size: 0.82rem;
      font-weight: 500;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      cursor: pointer;
      transition: color var(--ease-ui), border-color var(--ease-ui), box-shadow var(--ease-ui);
    }
    .nav-btn:hover:not(:disabled) { color: var(--text); border-color: var(--border-ghost); }
    .nav-btn:disabled { cursor: default; opacity: 0.45; }
    .up { padding: 0; width: 40px; }
    /* nút chính: viền trắng → tím phát sáng như nút trong suốt của trang */
    .down { padding: 0 14px 0 18px; color: var(--text); border-color: rgba(255, 255, 255, 0.5); box-shadow: 0 0 18px rgba(139, 92, 246, 0.35); }
    .down:hover:not(:disabled) { border-color: rgba(255, 255, 255, 0.8); box-shadow: 0 0 26px rgba(139, 92, 246, 0.55); }
    .chev { display: inline-block; font-size: 1.35rem; line-height: 1; }
    .up .chev { rotate: 90deg; }
    .down .chev { rotate: -90deg; }
    /* vòng sáng lan ra (gợi ý bấm) */
    .pulse { position: absolute; inset: -1px; border-radius: inherit; border: 1px solid var(--primary-light); opacity: 0; pointer-events: none; }
    .dots { display: flex; gap: 6px; padding: 0 4px; }
    .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--border-ghost); transition: background-color var(--ease-ui), box-shadow var(--ease-ui); }
    .dot.on { background: var(--primary-light); box-shadow: var(--glow); }
  `,
})
export class DeckNavComponent implements OnDestroy {
  readonly d = inject(PortfolioService).data;
  readonly slides = Array.from({ length: SLIDE_COUNT }, (_, i) => i);
  readonly index = computed(() => deckIndex());
  readonly busy = computed(() => deckBusy());
  private readonly down = viewChild<ElementRef<HTMLElement>>('down');
  private readonly pulse = viewChild<ElementRef<HTMLElement>>('pulse');
  private timer = 0;
  private gen = 0;
  private hint?: { kill(): unknown };

  constructor() {
    // dừng ở 1 phần (không đang chuyển) 3.5 giây → bắt đầu gợi ý bấm nút ˅
    effect(() => {
      const idle = !this.busy();
      deckIndex();
      this.stopHint();
      if (idle && !prefersReducedMotion()) this.timer = window.setTimeout(() => this.startHint(), 3500);
    });
  }

  go(dir: number): void {
    this.stopHint();
    deckGo(deckIndex() + dir);
  }

  private async startHint(): Promise<void> {
    const btn = this.down()?.nativeElement;
    const ring = this.pulse()?.nativeElement;
    if (!btn || !ring) return;
    const gen = this.gen;
    const { gsap } = await loadGsap();
    if (gen !== this.gen) return; // đã bấm / đổi phần trong lúc chờ tải thư viện
    this.hint?.kill();
    const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.6 });
    tl.to(btn, { y: 5, duration: 0.32, ease: 'sine.inOut', yoyo: true, repeat: 3 }, 0);
    tl.fromTo(ring, { opacity: 0.8, scale: 1 }, { opacity: 0, scale: 1.45, duration: 1.1, ease: 'power2.out' }, 0);
    this.hint = {
      kill: () => {
        tl.kill();
        gsap.set([btn, ring], { clearProps: 'transform,opacity' });
      },
    };
  }

  private stopHint(): void {
    this.gen++;
    clearTimeout(this.timer);
    this.hint?.kill();
    this.hint = undefined;
  }

  ngOnDestroy(): void {
    this.stopHint();
  }
}
