import { Component, ElementRef, OnDestroy, computed, effect, inject, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { PlainPipe } from '../shared/rich-text';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { loadGsap, prefersReducedMotion } from '../animations/motion';
import { SLIDE_COUNT, deckBusy, deckGo, deckIndex } from '../shared/deck';

/**
 * Nút chuyển phần của trang Home dạng slide (máy tính): CHỈ 2 mũi tên, không chữ, không chấm:
 *  - mũi tên xuống ở giữa đáy màn hình (sang phần kế);
 *  - mũi tên lên ở giữa phía trên, ngay dưới thanh menu (về phần trước) — tiêu đề các phần đã hạ thấp để chừa chỗ.
 * Đây là cách DUY NHẤT để sang phần khác (trang không cuộn).
 * Đứng yên ở 1 phần quá 3.5 giây mà chưa bấm → mũi tên xuống nhún + vòng sáng lan ra để gợi ý (GSAP).
 * Đang chuyển phần thì nút tạm khoá. Nhãn đọc cho trình đọc màn hình sửa ở /admin → Phần mở đầu.
 */
@Component({
  selector: 'app-deck-nav',
  imports: [PlainPipe, EditTargetDirective],
  template: `
    @if (index() > 0) {
      <button type="button" class="arrow up" appEdit="hero:prevLabel,nextLabel" appEditLabel="nút chuyển phần" [disabled]="busy()" (click)="go(-1)" [attr.aria-label]="d().hero.prevLabel | plain" [title]="d().hero.prevLabel | plain">
        <span class="chev" aria-hidden="true">‹</span>
      </button>
    }
    @if (index() < last) {
      <button type="button" class="arrow down" #down appEdit="hero:nextLabel,prevLabel" appEditLabel="nút chuyển phần" [disabled]="busy()" (click)="go(1)" [attr.aria-label]="d().hero.nextLabel | plain" [title]="d().hero.nextLabel | plain">
        <span class="pulse" #pulse aria-hidden="true"></span>
        <span class="chev" aria-hidden="true">‹</span>
      </button>
    }
  `,
  styles: `
    .arrow {
      position: fixed;
      left: 50%;
      z-index: 50; /* dưới nút chatbot (55) */
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      margin-left: -22px;
      padding: 0;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.45);
      background: transparent;
      color: var(--text);
      cursor: pointer;
      box-shadow: 0 0 18px rgba(139, 92, 246, 0.3);
      transition: border-color var(--ease-ui), box-shadow var(--ease-ui), opacity var(--ease-ui);
    }
    .arrow:hover:not(:disabled) { border-color: rgba(255, 255, 255, 0.85); box-shadow: 0 0 26px rgba(139, 92, 246, 0.55); }
    .arrow:disabled { cursor: default; opacity: 0.35; }
    .down { bottom: 20px; }
    .up { top: 78px; } /* ngay dưới thanh menu nổi (12px + 56px) */
    .chev { display: block; font-size: 1.5rem; line-height: 1; margin-top: -2px; }
    .up .chev { rotate: 90deg; }
    .down .chev { rotate: -90deg; }
    /* vòng sáng lan ra (gợi ý bấm) */
    .pulse { position: absolute; inset: -1px; border-radius: inherit; border: 1px solid var(--primary-light); opacity: 0; pointer-events: none; }
  `,
})
export class DeckNavComponent implements OnDestroy {
  readonly d = inject(PortfolioService).data;
  readonly last = SLIDE_COUNT - 1;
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
