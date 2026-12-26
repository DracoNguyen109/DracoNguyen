import { Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe } from '../shared/rich-text';
import { loadGsap } from '../animations/motion';
import { DlJob, cancelDownload, dismissDownload, downloadJobs, downloadPanelShown, downloadsCollapsed } from '../shared/downloads';

/**
 * Khung tiến trình tải ZIP ở GÓC DƯỚI PHẢI (máy tính), dùng chung cho mọi trang (gắn trong site-layout)
 * → sang Home vẫn thấy tiến độ. Nút › xoay xuống = thu nhỏ (chỉ còn hàng tiêu đề + % tổng), xoay lên = mở lại.
 * Thu nhỏ bằng cách trượt cả khung xuống (GSAP, chỉ transform). Nút chatbot tự nhấc lên trên khung (--dl-h, styles.css).
 */
@Component({
  selector: 'app-download-panel',
  imports: [RichPipe],
  template: `
    <aside #dock class="dock glass dense" role="region" [attr.aria-label]="g().dlTitle">
      <div class="head">
        <span class="title" [innerHTML]="g().dlTitle | rich"></span>
        <span class="sum">{{ summary() }}</span>
        <button
          type="button"
          class="chev"
          [class.up]="collapsed()"
          (click)="toggle()"
          [attr.aria-expanded]="!collapsed()"
          [attr.aria-label]="collapsed() ? g().dlExpandLabel : g().dlCollapseLabel"
          [attr.title]="collapsed() ? g().dlExpandLabel : g().dlCollapseLabel"
        >›</button>
      </div>
      <div #body class="body" [attr.inert]="collapsed() ? '' : null">
        @for (j of view(); track j.id) {
          <div class="job" [class.end]="j.status === 'done'" [class.bad]="j.status === 'error'">
            <div class="row">
              <span class="name" [attr.title]="j.name + '.zip'">{{ j.name }}.zip</span>
              @if (active(j)) {
                <button type="button" class="act" (click)="cancel(j)"><span [innerHTML]="g().cancelLabel | rich"></span></button>
              } @else {
                <button type="button" class="act" (click)="dismiss(j)"><span [innerHTML]="g().closeLabel | rich"></span></button>
              }
            </div>
            <div class="track" aria-hidden="true"><i [style.transform]="'scaleX(' + j.progress + ')'"></i></div>
            <div class="st">
              <span>{{ statusText(j) }}</span>
              @if (j.status === 'running') {
                <span class="pct">{{ pct(j.progress) }}</span>
              }
            </div>
            @if (j.failed && j.status === 'done') {
              <div class="st warn">{{ fill(g().dlFailedLabel, j) }}</div>
            }
          </div>
        }
      </div>
    </aside>
  `,
  styles: `
    .dock {
      position: fixed;
      right: 24px;
      bottom: 24px;
      z-index: 56;
      width: min(340px, calc(100vw - 32px));
      border-radius: var(--radius-sm);
      color: var(--text);
      font-size: 0.85rem;
      overflow: hidden;
      /* trạng thái ban đầu: nằm dưới mép màn hình → GSAP đẩy lên (không hiện "cái đùng") */
      transform: translateY(calc(100% + 28px));
    }
    .head {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 8px 10px 16px;
    }
    .title {
      font-family: var(--font-display);
      font-size: 0.8rem;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .sum {
      flex: 1;
      color: var(--primary-light);
      font-variant-numeric: tabular-nums;
      text-align: right;
    }
    .chev {
      width: 32px;
      height: 32px;
      display: grid;
      place-items: center;
      border: 0;
      background: none;
      color: var(--action);
      font-size: 1.5rem;
      line-height: 1;
      cursor: pointer;
      transform: rotate(90deg); /* › hướng xuống = thu nhỏ */
      transition: transform 0.25s ease, text-shadow 0.15s;
    }
    .chev.up { transform: rotate(-90deg); } /* › hướng lên = mở lại */
    .chev:hover { text-shadow: var(--neon-strong); color: #fff; }
    .body {
      max-height: min(320px, 50vh);
      overflow-y: auto;
      padding: 0 16px 6px;
      border-top: 1px solid var(--border);
    }
    .job { padding: 12px 0; }
    .job + .job { border-top: 1px solid var(--border); }
    .row { display: flex; align-items: center; gap: 10px; }
    .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .act {
      border: 0;
      background: none;
      color: var(--action);
      font: inherit;
      font-size: 0.8rem;
      cursor: pointer;
      padding: 2px 0;
      transition: text-shadow 0.15s;
    }
    .act:hover { color: #fff; text-shadow: var(--neon-strong); }
    .track {
      height: 3px;
      margin: 8px 0 6px;
      border-radius: 2px;
      background: var(--border);
      overflow: hidden;
    }
    .track i {
      display: block;
      height: 100%;
      transform-origin: left;
      background: var(--primary-light);
      box-shadow: var(--neon);
      transition: transform 0.2s linear;
    }
    .st { display: flex; justify-content: space-between; color: var(--muted); font-size: 0.78rem; }
    .st.warn { color: var(--primary-light); margin-top: 2px; }
    .pct { font-variant-numeric: tabular-nums; }
    .bad .st { color: var(--primary-light); }
  `,
})
export class DownloadPanelComponent {
  private readonly data = inject(PortfolioService).data;
  readonly g = computed(() => this.data().gallery);
  readonly jobs = downloadJobs;
  readonly collapsed = downloadsCollapsed;
  private readonly dock = viewChild<ElementRef<HTMLElement>>('dock');
  private readonly body = viewChild<ElementRef<HTMLElement>>('body');
  private gsap: Awaited<ReturnType<typeof loadGsap>>['gsap'] | null = null;
  private y = 0;
  /** enter = vừa gắn, chờ GSAP để đẩy lên; shown = đang hiện; leaving = đang trượt xuống để gỡ. */
  private phase: 'enter' | 'shown' | 'leaving' = 'enter';
  /** Nội dung đang vẽ: giữ lượt cuối cùng trong lúc khung trượt xuống (danh sách thật đã trống). */
  readonly view = signal<DlJob[]>(downloadJobs());

  /** Hàng tiêu đề: % của lượt đang chạy (+ số lượt chờ), hoặc tình trạng lượt cuối. */
  readonly summary = computed(() => {
    const list = this.view();
    const run = list.find((j) => j.status === 'running' || j.status === 'saving');
    const wait = list.filter((j) => j.status === 'queued').length;
    if (run) return `${run.done}/${run.total} · ${this.pct(run.progress)}${wait ? ` (+${wait})` : ''}`;
    if (wait) return this.g().dlQueuedLabel;
    const last = list[list.length - 1];
    return last ? this.statusText(last) : '';
  });

  constructor() {
    const destroy = inject(DestroyRef);
    // hết lượt tải → giữ nguyên nội dung cuối, trượt xuống khỏi màn hình rồi mới gỡ khung; có lượt mới thì đẩy lên lại
    effect(() => {
      const list = this.jobs();
      untracked(() => {
        if (list.length) {
          this.view.set(list);
          if (this.phase === 'leaving') this.enter();
        } else this.leave();
      });
    });
    afterNextRender(() => {
      const dock = this.dock()!.nativeElement;
      const body = this.body()!.nativeElement;
      const ro = new ResizeObserver(() => this.place(false));
      ro.observe(body);
      ro.observe(dock);
      destroy.onDestroy(() => {
        ro.disconnect();
        this.gsap?.killTweensOf(dock);
        document.documentElement.style.removeProperty('--dl-h');
      });
      loadGsap().then(({ gsap }) => {
        this.gsap = gsap;
        gsap.set(dock, { y: this.offY() }); // bắt đầu ngay dưới mép màn hình (CSS đã đặt sẵn) → đẩy lên
        if (this.phase === 'enter') this.enter();
        else {
          this.phase = 'enter'; // đã hết lượt trong lúc chờ GSAP → trượt xuống luôn
          this.leave();
        }
      });
    });
    effect(() => {
      this.collapsed();
      untracked(() => this.place(true));
    });
  }

  toggle(): void {
    this.collapsed.update((v) => !v);
  }

  active(j: DlJob): boolean {
    return j.status === 'queued' || j.status === 'running' || j.status === 'saving';
  }

  cancel(j: DlJob): void {
    cancelDownload(j.id);
  }

  dismiss(j: DlJob): void {
    dismissDownload(j.id);
  }

  pct(p: number): string {
    return `${Math.floor(p * 100)}%`;
  }

  fill(text: string, j: DlJob): string {
    return text
      .replaceAll('{done}', String(j.done))
      .replaceAll('{total}', String(j.total))
      .replaceAll('{n}', String(j.failed));
  }

  statusText(j: DlJob): string {
    const g = this.g();
    const t = {
      queued: g.dlQueuedLabel,
      running: g.dlZipLabel,
      saving: g.dlSavingLabel,
      done: g.dlDoneLabel,
      error: g.dlErrorLabel,
      cancelled: g.dlCancelledLabel,
    }[j.status];
    return this.fill(t, j);
  }

  /** Khung nằm hẳn dưới mép màn hình (lúc xuất hiện / biến mất). */
  private offY(): number {
    const dock = this.dock()?.nativeElement;
    if (!dock) return 0;
    return dock.offsetHeight + (parseFloat(getComputedStyle(dock).bottom) || 0) + 4;
  }

  /** Vị trí nghỉ: mở = 0; thu nhỏ = trượt xuống đúng bằng danh sách + khoảng cách tới đáy (đường ngang chạm mép dưới). */
  private restY(): number {
    const dock = this.dock()?.nativeElement;
    const body = this.body()?.nativeElement;
    if (!dock || !body || !this.collapsed()) return 0;
    return body.offsetHeight + (parseFloat(getComputedStyle(dock).bottom) || 0);
  }

  /** Nút chatbot nằm ngay trên phần khung đang thấy (đọc vị trí thật khi đang trượt). */
  private syncLift(): void {
    const dock = this.dock()?.nativeElement;
    if (!dock || !this.gsap) return;
    const y = Number(this.gsap.getProperty(dock, 'y')) || 0;
    document.documentElement.style.setProperty('--dl-h', `${Math.max(0, dock.offsetHeight - y + 12)}px`);
  }

  private tween(y: number, ease: string, done?: () => void): void {
    const dock = this.dock()?.nativeElement;
    if (!dock || !this.gsap) return;
    this.gsap.to(dock, { y, duration: 0.4, ease, overwrite: true, onUpdate: () => this.syncLift(), onComplete: () => (this.syncLift(), done?.()) });
  }

  private enter(): void {
    this.phase = 'shown';
    this.y = this.restY();
    this.tween(this.y, 'power2.out');
  }

  private leave(): void {
    if (this.phase === 'leaving' && this.gsap) return;
    this.phase = 'leaving';
    if (!this.gsap) return; // GSAP chưa tải xong: rời ngay khi tải xong (xem constructor)
    this.tween(this.offY(), 'power2.in', () => {
      if (this.phase === 'leaving' && !this.jobs().length) downloadPanelShown.set(false);
    });
  }

  /** Đổi thu nhỏ / mở, hoặc khung đổi cao: về vị trí nghỉ mới. */
  private place(animate: boolean): void {
    if (this.phase !== 'shown' || !this.gsap) return;
    const y = this.restY();
    if (y === this.y && !animate) return this.syncLift();
    this.y = y;
    if (animate) this.tween(y, 'power2.inOut');
    else {
      this.gsap.set(this.dock()!.nativeElement, { y });
      this.syncLift();
    }
  }
}
