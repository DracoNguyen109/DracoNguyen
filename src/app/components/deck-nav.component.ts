import { Component, ElementRef, OnDestroy, computed, effect, inject, viewChild } from '@angular/core';
import { loadGsap, prefersReducedMotion } from '../animations/motion';
import { SLIDE_COUNT, deckBusy, deckGo, deckIndex } from '../shared/deck';
import { introNavShow, onIntroNav } from '../shared/hole-camera';

/**
 * Nút chuyển phần của trang Home dạng slide (máy tính): CHỈ 2 mũi tên, không chữ, không chấm:
 *  - chỉ là ký tự mũi tên to, rõ (không vòng tròn / nền);
 *  - mũi tên PHẢI ở mép phải, giữa chiều cao (sang phần kế);
 *  - mũi tên TRÁI ở mép trái, giữa chiều cao (về phần trước).
 * Đây là cách DUY NHẤT để sang phần khác (trang không cuộn).
 * Đứng yên ở 1 phần quá 3.5 giây mà chưa bấm → mũi tên phải nhún sang phải để gợi ý (GSAP).
 * Đang chuyển phần thì nút tạm khoá. Không có chữ / nhãn tuỳ chỉnh (aria-label cố định cho trình đọc màn hình).
 */
@Component({
  selector: 'app-deck-nav',
  template: `
    @if (index() > 0) {
      <button type="button" class="arrow prev" [disabled]="busy()" (click)="go(-1)" aria-label="Phần trước">
        <span class="chev" aria-hidden="true">‹</span>
      </button>
    }
    @if (index() < last) {
      <button type="button" class="arrow next" #down [disabled]="busy()" (click)="go(1)" aria-label="Phần kế">
        <span class="chev" aria-hidden="true">‹</span>
      </button>
    }
  `,
  styles: `
    /* khối chứa (không chiếm chỗ): nhận opacity / visibility của intro cho cả 2 mũi tên */
    :host { display: block; }
    /* Chỉ là mũi tên to, rõ — không vòng tròn, không nền; rê chuột thì sáng + ánh tím */
    .arrow {
      position: fixed;
      top: 50%;
      z-index: 50; /* dưới nút chatbot (55) */
      display: grid;
      place-items: center;
      width: 52px;
      height: 72px;
      margin-top: -36px;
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
    .prev { left: clamp(8px, 1.6vw, 28px); }
    .next { right: clamp(8px, 1.6vw, 28px); }
    .chev { display: block; font-size: 3.4rem; font-weight: 300; line-height: 1; transform: scaleY(1.5); }
    .next .chev { rotate: 180deg; }
    /* ký tự ‹ hơi lệch dưới tâm: chỉnh để 2 mũi tên cùng 1 hàng */
    .prev .chev { translate: 0 -5px; }
    .next .chev { translate: 0 5px; }
  `,
})
export class DeckNavComponent implements OnDestroy {
  readonly last = SLIDE_COUNT - 1;
  readonly index = computed(() => deckIndex());
  readonly busy = computed(() => deckBusy());
  private readonly down = viewChild<ElementRef<HTMLElement>>('down');
  private timer = 0;
  private gen = 0;
  private hint?: { kill(): unknown };

  private readonly hostEl = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private offIntro?: () => void;

  constructor() {
    // Intro hố đen hình thành: mũi tên ẩn từ đầu, hiện cùng lúc với menu + chữ hero (tiến độ từ hero, hole-camera.ts)
    if (introNavShow() < 1) {
      const apply = (v: number) => {
        this.hostEl.style.opacity = v >= 0.999 ? '' : v.toFixed(3);
        this.hostEl.style.visibility = v < 0.01 ? 'hidden' : '';
      };
      apply(introNavShow());
      this.offIntro = onIntroNav(apply);
    }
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
    tl.to(btn, { x: 8, duration: 0.32, ease: 'sine.inOut', yoyo: true, repeat: 3 }, 0);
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
    this.offIntro?.();
    this.stopHint();
  }
}
