import { AfterViewInit, Component, ElementRef, HostListener, OnDestroy, computed, effect, input, output, signal, viewChild } from '@angular/core';
import { loadAnime, prefersReducedMotion, useMotion } from '../../animations/motion';
import { ImageEdit } from '../../shared/image-edit';

/**
 * Kết quả của hộp căn ảnh vào khung (KHÔNG tạo file mới):
 * - { edit }: thông số khung cắt để lưu vào ô ảnh ("link-gốc#e=..."); edit = null → dùng nguyên ảnh
 * - 'cancel': huỷ, giữ nguyên ô ảnh
 */
/** 'other' = chọn ảnh khác, 'remove' = bỏ ảnh (chỉ khi mở từ ô ảnh đang có ảnh, `extra`). */
export type EditorResult = { edit: ImageEdit | null } | 'cancel' | 'other' | 'remove';

/** Phóng to tối đa (so với lúc ảnh vừa phủ kín khung). */
const MAX_ZOOM = 6;

/**
 * Hộp căn ảnh vào khung có tỉ lệ bắt buộc (bìa album, ảnh đại diện...), chỉ dùng ở /admin.
 * Chỉ có KÉO để di chuyển và THU PHÓNG (thanh trượt, con lăn chuột, chụm 2 ngón).
 * Kết quả chỉ là thông số khung cắt (ảnh gốc trong thư viện giữ nguyên). Trang web vẽ lại bằng CSS.
 */
@Component({
  selector: 'app-image-editor',
  standalone: true,
  template: `
    <div class="ie-backdrop">
      <div #panel class="ie glass" role="dialog" aria-modal="true" aria-label="Căn ảnh vào khung">
        <header class="ie-head">
          <h2>Căn ảnh vào khung {{ label() }}</h2>
          <small class="muted">Kéo ảnh để di chuyển, cuộn chuột / chụm 2 ngón hoặc kéo thanh trượt để thu phóng.</small>
        </header>

        <div #stage class="ie-stage" (wheel)="onWheel($event)">
          @if (error()) {
            <p class="ie-msg error">{{ error() }}</p>
          } @else if (!ready()) {
            <p class="ie-msg muted">Đang mở ảnh...</p>
          }
          <div
            class="ie-frame"
            [class.hidden]="!ready()"
            [style.width.px]="frame().w"
            [style.height.px]="frame().h"
            (pointerdown)="onPointerDown($event)"
          >
            <img
              [src]="source()"
              alt=""
              draggable="false"
              [style.width.px]="view().dw"
              [style.height.px]="view().dh"
              [style.transform]="'translate(' + view().left + 'px,' + view().top + 'px)'"
            />
            <span class="ie-grid"></span>
          </div>
        </div>

        <label class="ie-zoom">
          <span>Thu phóng</span>
          <input type="range" min="1" [max]="maxZoom" step="0.01" [value]="zoom()" (input)="zoomAt(num($event), 0, 0)" [disabled]="!ready()" />
          <b>{{ zoom().toFixed(1) }}×</b>
        </label>

        <footer class="ie-actions">
          @if (extra()) {
            <button type="button" class="btn btn-outline" (click)="finish('other')">Chọn ảnh khác</button>
            <button type="button" class="btn danger" (click)="finish('remove')">Bỏ ảnh</button>
            <span class="ie-gap"></span>
          }
          <button type="button" class="btn btn-outline" (click)="finish('cancel')">Huỷ</button>
          <button type="button" class="btn btn-primary" (click)="apply()" [disabled]="!ready() && !error()">Đồng ý</button>
        </footer>
      </div>
    </div>
  `,
  styles: `
    .ie-backdrop {
      position: fixed;
      inset: 0;
      z-index: 60;
      display: grid;
      place-items: center;
      padding: 20px;
      background: var(--overlay);
    }
    .ie {
      width: min(760px, 100%);
      max-height: calc(100dvh - 40px);
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 22px;
      border-radius: var(--radius);
      background: var(--nav-bg-solid);
      border: 1px solid var(--border);
      overflow: auto;
    }
    .ie-head h2 {
      margin: 0 0 4px;
      font-size: 1.25rem;
      font-weight: 800;
    }
    .ie-stage {
      position: relative;
      display: grid;
      place-items: center;
      height: min(60dvh, 560px);
      min-height: 260px;
      border-radius: 12px;
      background: var(--surface);
      border: 1px solid var(--border);
      overflow: hidden;
      touch-action: none;
    }
    .ie-msg {
      position: absolute;
      margin: 0;
      padding: 0 20px;
      text-align: center;
    }
    .ie-msg.error {
      color: var(--danger);
    }
    .ie-frame {
      position: relative;
      cursor: grab;
      touch-action: none;
    }
    .ie-frame:active {
      cursor: grabbing;
    }
    .ie-frame.hidden {
      visibility: hidden;
    }
    .ie-frame img {
      position: absolute;
      left: 0;
      top: 0;
      max-width: none;
      user-select: none;
      pointer-events: none;
    }
    .ie-grid {
      position: absolute;
      inset: 0;
      pointer-events: none;
      outline: 1px solid var(--primary-light);
      /* Phần ảnh nằm ngoài khung vẫn thấy mờ mờ để dễ căn. */
      box-shadow: 0 0 0 9999px var(--overlay);
      background:
        linear-gradient(to right, transparent calc(33.33% - 0.5px), var(--crop-grid) calc(33.33% - 0.5px), var(--crop-grid) calc(33.33% + 0.5px), transparent calc(33.33% + 0.5px), transparent calc(66.66% - 0.5px), var(--crop-grid) calc(66.66% - 0.5px), var(--crop-grid) calc(66.66% + 0.5px), transparent calc(66.66% + 0.5px)),
        linear-gradient(to bottom, transparent calc(33.33% - 0.5px), var(--crop-grid) calc(33.33% - 0.5px), var(--crop-grid) calc(33.33% + 0.5px), transparent calc(33.33% + 0.5px), transparent calc(66.66% - 0.5px), var(--crop-grid) calc(66.66% - 0.5px), var(--crop-grid) calc(66.66% + 0.5px), transparent calc(66.66% + 0.5px));
    }
    .ie-zoom {
      display: grid;
      grid-template-columns: auto 1fr 3.5em;
      align-items: center;
      gap: 12px;
      font-size: 0.9rem;
      color: var(--muted);
    }
    .ie-zoom input {
      width: 100%;
      accent-color: var(--primary);
    }
    .ie-zoom b {
      color: var(--text);
      text-align: right;
    }
    .ie-actions {
      display: flex;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 10px;
    }
    .ie-gap { flex: 1 1 auto; }
    .ie-actions .danger { color: var(--danger); border: 1px solid var(--danger); background: transparent; }
    @media (max-width: 700px) {
      .ie {
        padding: 16px;
      }
      .ie-stage {
        height: 52dvh;
      }
      .ie-actions .btn {
        flex: 1 1 auto;
      }
    }
  `,
})
export class ImageEditorComponent implements AfterViewInit, OnDestroy {
  /** Link ảnh gốc trong thư viện. */
  readonly source = input.required<string>();
  /** Tỉ lệ khung bắt buộc, vd "4:5". */
  readonly aspect = input.required<string>();
  /** Khung đang áp dụng ở ô ảnh (mở lại để căn tiếp). */
  readonly initial = input<ImageEdit | null>(null);
  /** Mở từ ô ảnh đang có ảnh: thêm nút "Chọn ảnh khác" / "Bỏ ảnh". */
  readonly extra = input(false);
  readonly done = output<EditorResult>();

  readonly maxZoom = MAX_ZOOM;
  readonly ready = signal(false);
  readonly error = signal('');

  /** Phóng to (1 = ảnh vừa phủ kín khung). */
  readonly zoom = signal(1);
  /** Tâm khung trên ảnh (0..1 theo chiều rộng / cao ảnh). */
  readonly center = signal({ x: 0.5, y: 0.5 });

  /** Tỉ lệ rộng / cao của ảnh gốc. */
  private readonly imageRatio = signal(1);
  private readonly stageSize = signal({ w: 0, h: 0 });

  readonly ratio = computed(() => parseAspect(this.aspect()));
  readonly label = computed(() => this.aspect().replace(/\s/g, ''));

  /** Kích thước khung trên màn hình. */
  readonly frame = computed(() => {
    const r = this.ratio();
    const s = this.stageSize();
    const pad = 48;
    const w = Math.max(0, Math.min(s.w - pad, (s.h - pad) * r));
    return { w: Math.round(w), h: Math.round(w / r) };
  });

  /** Kích thước khung cắt theo ảnh (0..1) khi zoom = 1. */
  private readonly full = computed(() => {
    const R = this.ratio();
    const A = this.imageRatio();
    return { w: Math.min(1, R / A), h: Math.min(1, A / R) };
  });

  /** Khung cắt hiện tại theo ảnh (0..1). */
  readonly crop = computed(() => {
    const f = this.full();
    const z = this.zoom();
    const w = f.w / z;
    const h = f.h / z;
    const c = this.center();
    return { x: c.x - w / 2, y: c.y - h / 2, w, h };
  });

  /** Vị trí / cỡ ảnh trên màn hình so với khung. */
  readonly view = computed(() => {
    const fr = this.frame();
    const c = this.crop();
    const dw = fr.w / c.w;
    const dh = fr.h / c.h;
    return { dw, dh, left: -c.x * dw, top: -c.y * dh };
  });

  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly motion = useMotion();
  private resizeObserver?: ResizeObserver;
  /** Các ngón tay / chuột đang giữ trên khung. */
  private readonly pointers = new Map<number, { x: number; y: number }>();

  constructor() {
    effect(() => this.open(this.source()));
  }

  ngAfterViewInit(): void {
    this.resizeObserver = new ResizeObserver(([entry]) => {
      const r = entry.contentRect;
      this.stageSize.set({ w: r.width, h: r.height });
    });
    this.resizeObserver.observe(this.stage().nativeElement);
    this.animateIn();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.finish('cancel');
    } else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      if (this.ready()) this.apply();
    }
  }

  // ---------- Mở ảnh ----------
  private open(src: string): void {
    this.ready.set(false);
    this.error.set('');
    this.zoom.set(1);
    this.center.set({ x: 0.5, y: 0.5 });
    const el = new Image();
    el.src = src;
    el.decode().then(
      () => {
        if (this.source() !== src) return;
        this.imageRatio.set((el.naturalWidth || 1) / (el.naturalHeight || 1));
        this.applyInitial();
        this.ready.set(true);
      },
      () => {
        if (this.source() === src) this.error.set('Trình duyệt không mở được ảnh này. Bấm "Đồng ý" để dùng nguyên ảnh.');
      },
    );
  }

  /** Mở lại ô đã căn: đặt zoom + vị trí sao cho khung cắt cũ nằm gọn trong khung. */
  private applyInitial(): void {
    const e = this.initial();
    if (!e || e.q !== 0 || e.angle !== 0) return;
    const f = this.full();
    this.setView(Math.min(f.w / e.w, f.h / e.h), { x: e.x + e.w / 2, y: e.y + e.h / 2 });
  }

  /** Đặt zoom + tâm, giữ khung luôn nằm trong ảnh (không lộ khoảng trống). */
  private setView(zoom: number, center: { x: number; y: number }): void {
    const z = clamp(zoom, 1, MAX_ZOOM);
    const f = this.full();
    const w = f.w / z;
    const h = f.h / z;
    this.zoom.set(z);
    this.center.set({ x: clamp(center.x, w / 2, 1 - w / 2), y: clamp(center.y, h / 2, 1 - h / 2) });
  }

  num(event: Event): number {
    return Number((event.target as HTMLInputElement).value);
  }

  /** Thu phóng giữ nguyên điểm (ux, uy) (px, so với tâm khung) dưới con trỏ. */
  zoomAt(zoom: number, ux: number, uy: number): void {
    const v = this.view();
    const c = this.center();
    const px = c.x + ux / v.dw;
    const py = c.y + uy / v.dh;
    const k = clamp(zoom, 1, MAX_ZOOM) / this.zoom();
    this.setView(zoom, { x: px - ux / (v.dw * k), y: py - uy / (v.dh * k) });
  }

  onWheel(event: WheelEvent): void {
    if (!this.ready()) return;
    event.preventDefault();
    const { ux, uy } = this.fromFrameCenter(event.clientX, event.clientY);
    this.zoomAt(this.zoom() * Math.exp(-event.deltaY * 0.0015), ux, uy);
  }

  // ---------- Kéo / chụm ----------
  onPointerDown(event: PointerEvent): void {
    if (!this.ready() || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }

  @HostListener('document:pointermove', ['$event'])
  onPointerMove(event: PointerEvent): void {
    const prev = this.pointers.get(event.pointerId);
    if (!prev) return;
    if (this.pointers.size >= 2) {
      // Chụm 2 ngón: thu phóng quanh điểm giữa + di chuyển theo điểm giữa.
      const other = [...this.pointers.entries()].find(([id]) => id !== event.pointerId)![1];
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
      const mid = this.fromFrameCenter((event.clientX + other.x) / 2, (event.clientY + other.y) / 2);
      if (before > 0) this.zoomAt(this.zoom() * (after / before), mid.ux, mid.uy);
      this.pan((event.clientX - prev.x) / 2, (event.clientY - prev.y) / 2);
    } else {
      this.pan(event.clientX - prev.x, event.clientY - prev.y);
    }
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }

  @HostListener('document:pointerup', ['$event'])
  @HostListener('document:pointercancel', ['$event'])
  onPointerUp(event: PointerEvent): void {
    this.pointers.delete(event.pointerId);
  }

  private pan(dx: number, dy: number): void {
    const v = this.view();
    const c = this.center();
    this.setView(this.zoom(), { x: c.x - dx / v.dw, y: c.y - dy / v.dh });
  }

  private fromFrameCenter(clientX: number, clientY: number): { ux: number; uy: number } {
    const r = this.stage().nativeElement.getBoundingClientRect();
    return { ux: clientX - (r.left + r.width / 2), uy: clientY - (r.top + r.height / 2) };
  }

  // ---------- Kết quả: chỉ là thông số khung cắt (không xuất file) ----------
  apply(): void {
    if (!this.ready()) {
      this.finish({ edit: null });
      return;
    }
    const c = this.crop();
    this.finish({
      edit: { x: c.x, y: c.y, w: c.w, h: c.h, q: 0, fx: false, fy: false, angle: 0, b: 100, c: 100, s: 100, a: this.imageRatio() },
    });
  }

  finish(result: EditorResult): void {
    this.pointers.clear();
    this.done.emit(result);
  }

  private async animateIn(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { animate } = await loadAnime();
    if (this.motion.destroyed) return;
    this.motion.add(animate(this.panel().nativeElement, { opacity: [0, 1], scale: [0.97, 1], duration: 260, ease: 'outQuart' }));
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

/** "4:5" → 0.8; sai định dạng → 1. */
export function parseAspect(value: string | undefined): number {
  const [w, h] = (value ?? '').split(':').map(Number);
  return w > 0 && h > 0 ? w / h : 1;
}
