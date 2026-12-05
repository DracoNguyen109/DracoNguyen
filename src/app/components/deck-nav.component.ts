import { Component, ElementRef, OnDestroy, computed, effect, inject, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { PlainPipe } from '../shared/rich-text';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { loadGsap, prefersReducedMotion } from '../animations/motion';
import { SLIDE_COUNT, deckBusy, deckGo, deckIndex } from '../shared/deck';

/**
 * Nút chuyển phần của trang Home dạng slide (máy tính): CHỈ 2 mũi tên, không chữ, không chấm:
 *  - chỉ là ký tự mũi tên to, rõ (không vòng tròn / nền);
 *  - mũi tên xuống ở giữa đáy màn hình (sang phần kế);
 *  - mũi tên lên ở giữa phía trên, ngay dưới thanh menu (về phần trước) — tiêu đề các phần đã hạ thấp để chừa chỗ.
 * Đây là cách DUY NHẤT để sang phần khác (trang không cuộn).
 * Đứng yên ở 1 phần quá 3.5 giây mà chưa bấm → mũi tên xuống nhún lên xuống để gợi ý (GSAP).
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
        <span class="chev" aria-hidden="true">‹</span>
      </button>
    }
  `,
  styles: `
    /* Chỉ là mũi tên to, rõ — không vòng tròn, không nền; rê chuột thì sáng + ánh tím */
    .arrow {
      position: fixed;
      left: 50%;
      z-index: 50; /* dưới nút chatbot (55) */
      display: grid;
      place-items: center;
      width: 64px;
      height: 48px;
      margin-left: -32px;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--text);
      cursor: pointer;
      opacity: 0.85;
      text-shadow: 0 0 14px rgba(139, 92, 246, 0.7), 0 0 2px rgba(0, 0, 0, 0.8);
      transition: opacity var(--ease-ui), text-shadow var(--ease-ui);
    }
    .arrow:hover:not(:disabled) { opacity: 1; text-shadow: 0 0 20px rgba(139, 92, 246, 1), 0 0 2px rgba(0, 0, 0, 0.8); }
    .arrow:disabled { cursor: default; opacity: 0.3; }
    .arrow:focus-visible { outline: 2px solid var(--text); outline-offset: 3px; border-radius: 8px; }
    .down { bottom: 14px; }
    .up { top: 74px; } /* ngay dưới thanh menu nổi (12px + 56px) */
    .chev { display: block; font-size: 3.4rem; font-weight: 300; line-height: 1; transform: scaleX(1.5); }
    .up .chev { rotate: 90deg; }
    .down .chev { rotate: -90deg; }
  `,
})
export class DeckNavComponent implements OnDestroy {
  readonly d = inject(PortfolioService).data;
  readonly last = SLIDE_COUNT - 1;
  readonly index = computed(() => deckIndex());
  readonly busy = computed(() => deckBusy());
  private readonly down = viewChild<ElementRef<HTMLElement>>('down');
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
    if (!btn) return;
    const gen = this.gen;
    const { gsap } = await loadGsap();
    if (gen !== this.gen) return; // đã bấm / đổi phần trong lúc chờ tải thư viện
    this.hint?.kill();
    const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.6 });
    tl.to(btn, { y: 8, duration: 0.32, ease: 'sine.inOut', yoyo: true, repeat: 3 }, 0);
    this.hint = {
      kill: () => {
        tl.kill();
        gsap.set(btn, { clearProps: 'transform' });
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
