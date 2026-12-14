import { Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe } from '../shared/rich-text';
import { loadGsap, prefersReducedMotion } from '../animations/motion';
import { DlJob, cancelDownload, dismissDownload, downloadJobs, downloadsCollapsed } from '../shared/downloads';

/**
 * Khung tiến trình tải ZIP ở GÓC DƯỚI PHẢI (máy tính), dùng chung cho mọi trang (gắn trong site-layout)
 * → sang Home vẫn thấy tiến độ. Nút › xoay xuống = thu nhỏ (chỉ còn hàng tiêu đề + % tổng), xoay lên = mở lại.
 * Thu nhỏ bằng cách trượt cả khung xuống (GSAP, chỉ transform). Nút chatbot tự nhấc lên trên khung (--dl-h, styles.css).
 */
@Component({
  selector: 'app-download-panel',
  imports: [RichPipe],
  template: `
    <aside #dock class="dock glass" role="region" [attr.aria-label]="g().dlTitle">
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
        @for (j of jobs(); track j.id) {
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

  /** Hàng tiêu đề: % của lượt đang chạy (+ số lượt chờ), hoặc tình trạng lượt cuối. */
  readonly summary = computed(() => {
    const list = this.jobs();
    const run = list.find((j) => j.status === 'running' || j.status === 'saving');
    const wait = list.filter((j) => j.status === 'queued').length;
    if (run) return `${run.done}/${run.total} · ${this.pct(run.progress)}${wait ? ` (+${wait})` : ''}`;
    if (wait) return this.g().dlQueuedLabel;
    const last = list[list.length - 1];
    return last ? this.statusText(last) : '';
  });

  constructor() {
    const destroy = inject(DestroyRef);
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
        this.place(false);
        if (!prefersReducedMotion()) gsap.from(dock, { autoAlpha: 0, y: `+=${24}`, duration: 0.35, ease: 'power2.out' });
      });
      this.place(false);
    });
    effect(() => {
      this.collapsed();
      this.place(true);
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

  /** Thu nhỏ = trượt khung xuống đúng bằng chiều cao phần danh sách → chỉ còn hàng tiêu đề trên màn hình. */
  private place(animate: boolean): void {
    const dockRef = this.dock();
    const bodyRef = this.body();
    if (!dockRef || !bodyRef) return;
    const dock = dockRef.nativeElement;
    const y = this.collapsed() ? bodyRef.nativeElement.offsetHeight : 0;
    const visible = dock.offsetHeight - y;
    document.documentElement.style.setProperty('--dl-h', `${visible + 12}px`);
    if (y === this.y && !animate) return;
    this.y = y;
    if (!this.gsap) {
      dock.style.transform = `translateY(${y}px)`;
      return;
    }
    if (animate && !prefersReducedMotion()) this.gsap.to(dock, { y, duration: 0.35, ease: 'power2.inOut', overwrite: 'auto' });
    else this.gsap.set(dock, { y });
  }
}
