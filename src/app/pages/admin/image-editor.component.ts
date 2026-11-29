import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  computed,
  effect,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { loadAnime, prefersReducedMotion, useMotion } from '../../animations/motion';

/**
 * Kết quả của hộp cắt & chỉnh ảnh:
 * - { file }: ảnh đã chỉnh (PNG, sẽ được chuyển sang WebP khi tải lên)
 * - 'original': tải ảnh gốc, không chỉnh
 * - 'originalAll': tải ảnh gốc cho ảnh này và mọi ảnh còn lại
 * - 'skip': bỏ qua ảnh này
 * - 'cancel': huỷ, không tải ảnh này và các ảnh còn lại
 */
export type EditorResult = { file: File } | 'original' | 'originalAll' | 'skip' | 'cancel';

interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

interface Aspect {
  id: string;
  label: string;
  /** Tỉ lệ rộng / cao. 0 = tự do, -1 = theo ảnh gốc. */
  ratio: number;
}

const ASPECTS: Aspect[] = [
  { id: 'free', label: 'Tự do', ratio: 0 },
  { id: 'orig', label: 'Gốc', ratio: -1 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '2:3', label: '2:3', ratio: 2 / 3 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
];

const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
/** Ảnh xuất ra tối đa 1920px cạnh dài (giống giới hạn khi tải lên). */
const MAX_DIMENSION = 1920;
/** Ảnh dùng để xem trước được thu nhỏ trước cho mượt khi kéo thanh trượt. */
const PREVIEW_DIMENSION = 1400;
/** Khung cắt nhỏ nhất (tỉ lệ so với ảnh). */
const MIN_CROP = 0.04;
const FULL: Crop = { x: 0, y: 0, w: 1, h: 1 };
const FILTER_OK = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

/**
 * Hộp cắt & chỉnh ảnh trước khi tải lên thư viện (chỉ dùng ở /admin).
 * Cắt theo tỉ lệ, xoay 90°, lật, căn thẳng (tự phóng để không lộ góc trống),
 * chỉnh độ sáng / tương phản / bão hoà. Không cần thư viện ngoài: vẽ bằng canvas.
 */
@Component({
  selector: 'app-image-editor',
  standalone: true,
  template: `
    <div class="ie-backdrop">
      <div #panel class="ie glass" role="dialog" aria-modal="true" aria-label="Cắt và chỉnh ảnh">
        <header class="ie-head">
          <div>
            <h2>Cắt &amp; chỉnh ảnh</h2>
            <small class="muted">
              @if (position()) {
                {{ position() }} ·
              }
              {{ fileName() }}
              @if (ready()) {
                · {{ outputSize() }}
              }
            </small>
          </div>
        </header>

        <div class="ie-body">
          <div #stage class="ie-stage">
            @if (error()) {
              <p class="ie-msg error">{{ error() }}</p>
            } @else if (!ready()) {
              <p class="ie-msg muted">Đang mở ảnh...</p>
            }
            <div class="ie-frame" [class.hidden]="!ready()" [style.width.px]="frame().w" [style.height.px]="frame().h">
              <canvas #canvas></canvas>
              <div
                class="ie-crop"
                [style.left.%]="crop().x * 100"
                [style.top.%]="crop().y * 100"
                [style.width.%]="crop().w * 100"
                [style.height.%]="crop().h * 100"
                (pointerdown)="startDrag($event, 'move')"
              >
                <span class="ie-grid"></span>
                @for (h of handles; track h) {
                  <span class="ie-handle" [class]="'ie-handle h-' + h" (pointerdown)="startDrag($event, h)"></span>
                }
              </div>
            </div>
          </div>

          <aside class="ie-tools">
            <div class="ie-group">
              <span class="eyebrow">Tỉ lệ khung cắt</span>
              <div class="ie-chips">
                @for (a of aspects; track a.id) {
                  <button type="button" class="ie-chip" [class.active]="aspect() === a.id" (click)="setAspect(a.id)">{{ a.label }}</button>
                }
              </div>
            </div>

            <div class="ie-group">
              <span class="eyebrow">Xoay &amp; lật</span>
              <div class="ie-row">
                <button type="button" class="btn btn-outline small" (click)="rotate(-1)">Xoay trái 90°</button>
                <button type="button" class="btn btn-outline small" (click)="rotate(1)">Xoay phải 90°</button>
                <button type="button" class="btn btn-outline small" [class.on]="flipScreenX()" (click)="flip('x')">Lật ngang</button>
                <button type="button" class="btn btn-outline small" [class.on]="flipScreenY()" (click)="flip('y')">Lật dọc</button>
              </div>
              <label class="ie-slider">
                <span>Căn thẳng <b>{{ angle() }}°</b></span>
                <input type="range" min="-45" max="45" step="0.5" [value]="angle()" (input)="angle.set(num($event))" (dblclick)="angle.set(0)" />
              </label>
            </div>

            @if (filterOk) {
              <div class="ie-group">
                <span class="eyebrow">Màu sắc</span>
                <label class="ie-slider">
                  <span>Độ sáng <b>{{ signed(brightness()) }}</b></span>
                  <input type="range" min="50" max="150" step="1" [value]="brightness()" (input)="brightness.set(num($event))" (dblclick)="brightness.set(100)" />
                </label>
                <label class="ie-slider">
                  <span>Tương phản <b>{{ signed(contrast()) }}</b></span>
                  <input type="range" min="50" max="150" step="1" [value]="contrast()" (input)="contrast.set(num($event))" (dblclick)="contrast.set(100)" />
                </label>
                <label class="ie-slider">
                  <span>Độ bão hoà <b>{{ signed(saturation()) }}</b></span>
                  <input type="range" min="0" max="200" step="1" [value]="saturation()" (input)="saturation.set(num($event))" (dblclick)="saturation.set(100)" />
                </label>
              </div>
            }

            <div class="ie-row">
              <button type="button" class="btn btn-outline small" (click)="reset()" [disabled]="!touched()">Đặt lại</button>
            </div>
            <small class="muted ie-tip">Kéo khung để di chuyển, kéo các chấm để đổi cỡ. Bấm đúp thanh trượt để về mặc định.</small>
          </aside>
        </div>

        <footer class="ie-actions">
          @if (multiple()) {
            <button type="button" class="btn btn-outline" (click)="finish('cancel')">Huỷ tất cả</button>
            <button type="button" class="btn btn-outline" (click)="finish('skip')">Bỏ qua ảnh này</button>
          } @else {
            <button type="button" class="btn btn-outline" (click)="finish('cancel')">Huỷ</button>
          }
          @if (isFile()) {
            @if (multiple()) {
              <button type="button" class="btn btn-outline" (click)="finish('originalAll')">Tải hết, không chỉnh</button>
            }
            <button type="button" class="btn btn-outline" (click)="finish('original')">Dùng ảnh gốc</button>
          }
          <button type="button" class="btn btn-primary" (click)="apply()" [disabled]="!ready() || busy() || (!isFile() && !touched())">
            {{ busy() ? 'Đang xử lý...' : isFile() ? 'Cắt & tải lên' : 'Lưu thành ảnh mới' }}
          </button>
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
      width: min(1100px, 100%);
      max-height: calc(100vh - 40px);
      display: flex;
      flex-direction: column;
      gap: 16px;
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
    .ie-body {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 300px;
      gap: 18px;
      min-height: 0;
    }
    .ie-stage {
      position: relative;
      display: grid;
      place-items: center;
      height: min(64vh, 640px);
      min-height: 260px;
      border-radius: 12px;
      background: var(--surface);
      border: 1px solid var(--border);
      overflow: hidden;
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
      overflow: hidden;
      touch-action: none;
    }
    .ie-frame.hidden {
      visibility: hidden;
    }
    .ie-frame canvas {
      display: block;
      width: 100%;
      height: 100%;
    }
    .ie-crop {
      position: absolute;
      cursor: move;
      touch-action: none;
      outline: 1px solid var(--primary-light);
      box-shadow: 0 0 0 9999px var(--overlay);
    }
    .ie-grid {
      position: absolute;
      inset: 0;
      pointer-events: none;
      background:
        linear-gradient(to right, transparent calc(33.33% - 0.5px), var(--crop-grid) calc(33.33% - 0.5px), var(--crop-grid) calc(33.33% + 0.5px), transparent calc(33.33% + 0.5px), transparent calc(66.66% - 0.5px), var(--crop-grid) calc(66.66% - 0.5px), var(--crop-grid) calc(66.66% + 0.5px), transparent calc(66.66% + 0.5px)),
        linear-gradient(to bottom, transparent calc(33.33% - 0.5px), var(--crop-grid) calc(33.33% - 0.5px), var(--crop-grid) calc(33.33% + 0.5px), transparent calc(33.33% + 0.5px), transparent calc(66.66% - 0.5px), var(--crop-grid) calc(66.66% - 0.5px), var(--crop-grid) calc(66.66% + 0.5px), transparent calc(66.66% + 0.5px));
    }
    .ie-handle {
      position: absolute;
      width: 16px;
      height: 16px;
      margin: -8px 0 0 -8px;
      border-radius: 50%;
      background: var(--text);
      border: 2px solid var(--primary);
      box-shadow: var(--glow);
      touch-action: none;
    }
    .ie-handle::after {
      content: '';
      position: absolute;
      inset: -10px; /* vùng chạm rộng hơn cho điện thoại */
    }
    .h-nw { left: 0; top: 0; cursor: nwse-resize; }
    .h-n { left: 50%; top: 0; cursor: ns-resize; }
    .h-ne { left: 100%; top: 0; cursor: nesw-resize; }
    .h-e { left: 100%; top: 50%; cursor: ew-resize; }
    .h-se { left: 100%; top: 100%; cursor: nwse-resize; }
    .h-s { left: 50%; top: 100%; cursor: ns-resize; }
    .h-sw { left: 0; top: 100%; cursor: nesw-resize; }
    .h-w { left: 0; top: 50%; cursor: ew-resize; }
    .ie-tools {
      display: flex;
      flex-direction: column;
      gap: 18px;
      min-width: 0;
    }
    .ie-group {
      display: grid;
      gap: 10px;
    }
    .ie-chips,
    .ie-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .ie-chip {
      padding: 6px 12px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--bg-alt);
      color: var(--text);
      font: inherit;
      font-size: 0.82rem;
      font-weight: 600;
      cursor: pointer;
      transition: border-color 0.2s, box-shadow 0.2s, color 0.2s;
    }
    .ie-chip:hover {
      border-color: var(--border-strong);
    }
    .ie-chip.active {
      border-color: var(--border-strong);
      background: var(--primary-soft);
      color: var(--primary-light);
      box-shadow: var(--hover-glow);
    }
    .btn.small {
      padding: 7px 14px;
      font-size: 0.85rem;
    }
    .btn.on {
      border-color: var(--border-strong);
      color: var(--primary-light);
    }
    .ie-slider {
      display: grid;
      gap: 6px;
      font-size: 0.88rem;
    }
    .ie-slider span {
      display: flex;
      justify-content: space-between;
      color: var(--muted);
    }
    .ie-slider b {
      color: var(--text);
      font-weight: 700;
    }
    .ie-slider input {
      width: 100%;
      accent-color: var(--primary);
    }
    .ie-tip {
      font-size: 0.8rem;
    }
    .ie-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 10px;
    }
    @media (max-width: 860px) {
      .ie {
        padding: 16px;
      }
      .ie-body {
        grid-template-columns: 1fr;
      }
      .ie-stage {
        height: 46vh;
      }
      .ie-actions .btn {
        flex: 1 1 auto;
      }
    }
  `,
})
export class ImageEditorComponent implements AfterViewInit, OnDestroy {
  /** Ảnh cần chỉnh: File vừa chọn, hoặc link ảnh đã có trong thư viện. */
  readonly source = input.required<File | string>();
  /** Vd "Ảnh 2/5" khi tải nhiều ảnh cùng lúc. */
  readonly position = input('');
  /** Đang tải nhiều ảnh: hiện thêm nút "Bỏ qua ảnh này", "Tải hết, không chỉnh". */
  readonly multiple = input(false);
  readonly done = output<EditorResult>();

  readonly aspects = ASPECTS;
  readonly handles = HANDLES;
  readonly filterOk = FILTER_OK;

  readonly ready = signal(false);
  readonly error = signal('');
  readonly busy = signal(false);

  /** Số lần xoay 90° theo chiều kim đồng hồ (0..3). */
  readonly quarter = signal(0);
  /** Lật theo trục của ảnh gốc (trước khi xoay). */
  readonly flipX = signal(false);
  readonly flipY = signal(false);
  readonly angle = signal(0);
  readonly brightness = signal(100);
  readonly contrast = signal(100);
  readonly saturation = signal(100);
  readonly aspect = signal('free');
  readonly crop = signal<Crop>({ ...FULL });

  /** Kích thước ảnh gốc (đã giới hạn 1920px cạnh dài). */
  private readonly base = signal({ w: 1, h: 1 });
  private readonly stageSize = signal({ w: 0, h: 0 });

  readonly isFile = computed(() => this.source() instanceof File);
  readonly fileName = computed(() => {
    const s = this.source();
    return s instanceof File ? s.name : nameFromUrl(s);
  });

  /** Kích thước khung làm việc (sau khi xoay 90°). */
  readonly work = computed(() => {
    const b = this.base();
    return this.quarter() % 2 ? { w: b.h, h: b.w } : b;
  });

  /** Kích thước khung xem trước trên màn hình, vừa với vùng hiển thị. */
  readonly frame = computed(() => {
    const { w, h } = this.work();
    const stage = this.stageSize();
    const pad = 24;
    const scale = Math.min((stage.w - pad) / w, (stage.h - pad) / h);
    if (!(scale > 0)) return { w: 0, h: 0 };
    return { w: Math.round(w * scale), h: Math.round(h * scale) };
  });

  readonly outputSize = computed(() => {
    const { w, h } = this.work();
    const c = this.crop();
    return `${Math.max(1, Math.round(c.w * w))} × ${Math.max(1, Math.round(c.h * h))} px`;
  });

  /** Nút "Lật ngang / Lật dọc" hiển thị theo màn hình, nên đổi trục khi ảnh đang xoay 90°/270°. */
  readonly flipScreenX = computed(() => (this.quarter() % 2 ? this.flipY() : this.flipX()));
  readonly flipScreenY = computed(() => (this.quarter() % 2 ? this.flipX() : this.flipY()));

  readonly touched = computed(() => {
    const c = this.crop();
    return (
      this.quarter() !== 0 ||
      this.flipX() ||
      this.flipY() ||
      this.angle() !== 0 ||
      this.brightness() !== 100 ||
      this.contrast() !== 100 ||
      this.saturation() !== 100 ||
      c.x > 0.0005 ||
      c.y > 0.0005 ||
      c.w < 0.999 ||
      c.h < 0.999
    );
  });

  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly motion = useMotion();

  private img?: HTMLImageElement;
  /** Bản thu nhỏ của ảnh để vẽ xem trước nhanh. */
  private preview?: HTMLCanvasElement;
  private objectUrl = '';
  private resizeObserver?: ResizeObserver;
  private raf = 0;
  private drag?: { handle: Handle; startX: number; startY: number; start: Crop };

  constructor() {
    // Đổi ảnh (tải nhiều ảnh, ảnh tiếp theo) → mở ảnh mới và đặt lại mọi chỉnh sửa.
    effect(() => {
      const src = this.source();
      this.open(src);
    });
    // Vẽ lại xem trước khi có thay đổi (gom vào 1 khung hình để kéo thanh trượt vẫn mượt).
    effect(() => {
      this.frame();
      this.quarter();
      this.flipX();
      this.flipY();
      this.angle();
      this.brightness();
      this.contrast();
      this.saturation();
      if (!this.ready()) return;
      cancelAnimationFrame(this.raf);
      this.raf = requestAnimationFrame(() => this.drawPreview());
    });
  }

  ngAfterViewInit(): void {
    const stage = this.stage().nativeElement;
    this.resizeObserver = new ResizeObserver(([entry]) => {
      const r = entry.contentRect;
      this.stageSize.set({ w: r.width, h: r.height });
    });
    this.resizeObserver.observe(stage);
    this.animateIn();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    cancelAnimationFrame(this.raf);
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.finish(this.multiple() ? 'skip' : 'cancel');
    } else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      if (this.ready() && !this.busy() && (this.isFile() || this.touched())) this.apply();
    }
  }

  // ---------- Mở ảnh ----------
  private open(src: File | string): void {
    this.ready.set(false);
    this.error.set('');
    this.resetState();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = '';

    const el = new Image();
    if (typeof src === 'string') {
      el.crossOrigin = 'anonymous'; // cần để xuất được ảnh đã chỉnh từ ảnh trên Supabase Storage
      el.src = src;
    } else {
      this.objectUrl = URL.createObjectURL(src);
      el.src = this.objectUrl;
    }
    el.decode().then(
      () => {
        if (this.source() !== src) return;
        const w = el.naturalWidth || 1;
        const h = el.naturalHeight || 1;
        const scale = Math.min(1, MAX_DIMENSION / Math.max(w, h));
        this.img = el;
        this.base.set({ w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) });
        this.preview = downscale(el, PREVIEW_DIMENSION);
        this.ready.set(true);
      },
      () => {
        if (this.source() === src) this.error.set('Trình duyệt không mở được ảnh này. Bạn vẫn có thể bấm "Dùng ảnh gốc".');
      },
    );
  }

  private resetState(): void {
    this.quarter.set(0);
    this.flipX.set(false);
    this.flipY.set(false);
    this.angle.set(0);
    this.brightness.set(100);
    this.contrast.set(100);
    this.saturation.set(100);
    this.aspect.set('free');
    this.crop.set({ ...FULL });
  }

  reset(): void {
    this.resetState();
  }

  // ---------- Công cụ ----------
  num(event: Event): number {
    return Number((event.target as HTMLInputElement).value);
  }

  signed(value: number): string {
    const d = value - 100;
    return d > 0 ? `+${d}` : String(d);
  }

  setAspect(id: string): void {
    this.aspect.set(id);
    const k = this.aspectK();
    if (k === null) return; // tự do: giữ khung hiện tại
    // Khung lớn nhất theo tỉ lệ, đặt giữa khung cắt hiện tại (nếu vừa), không thì giữa ảnh.
    let w = 1;
    let h = k;
    if (h > 1) {
      h = 1;
      w = 1 / k;
    }
    const c = this.crop();
    const cx = clamp(c.x + c.w / 2, w / 2, 1 - w / 2);
    const cy = clamp(c.y + c.h / 2, h / 2, 1 - h / 2);
    this.crop.set({ x: cx - w / 2, y: cy - h / 2, w, h });
  }

  rotate(dir: 1 | -1): void {
    this.quarter.update((q) => (q + dir + 4) % 4);
    // Khung làm việc đổi chiều → đặt lại khung cắt theo tỉ lệ đang chọn.
    this.crop.set({ ...FULL });
    if (this.aspectK() !== null) this.setAspect(this.aspect());
  }

  flip(axis: 'x' | 'y'): void {
    const imageAxis = this.quarter() % 2 ? (axis === 'x' ? 'y' : 'x') : axis;
    if (imageAxis === 'x') this.flipX.update((v) => !v);
    else this.flipY.update((v) => !v);
  }

  /** Hệ số h = w * k (theo toạ độ 0..1 của khung), null nếu cắt tự do. */
  private aspectK(): number | null {
    const a = ASPECTS.find((x) => x.id === this.aspect());
    if (!a || a.ratio === 0) return null;
    const { w, h } = this.work();
    const ratio = a.ratio === -1 ? w / h : a.ratio;
    return w / (ratio * h);
  }

  // ---------- Kéo khung cắt ----------
  startDrag(event: PointerEvent, handle: Handle): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    this.drag = { handle, startX: event.clientX, startY: event.clientY, start: { ...this.crop() } };
  }

  @HostListener('document:pointermove', ['$event'])
  onPointerMove(event: PointerEvent): void {
    const d = this.drag;
    if (!d) return;
    const f = this.frame();
    if (!f.w || !f.h) return;
    const dx = (event.clientX - d.startX) / f.w;
    const dy = (event.clientY - d.startY) / f.h;
    this.crop.set(d.handle === 'move' ? moveCrop(d.start, dx, dy) : resizeCrop(d.start, d.handle, dx, dy, this.aspectK()));
  }

  @HostListener('document:pointerup')
  @HostListener('document:pointercancel')
  onPointerUp(): void {
    this.drag = undefined;
  }

  // ---------- Vẽ ----------
  private drawPreview(): void {
    const canvas = this.canvas().nativeElement;
    const f = this.frame();
    if (!this.preview || !f.w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.round(f.w * dpr);
    const ch = Math.round(f.h * dpr);
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, cw, ch);
    this.render(ctx, this.preview, cw, ch);
  }

  /** Vẽ ảnh đã xoay / lật / căn thẳng / chỉnh màu vào khung làm việc kích thước cw × ch. */
  private render(ctx: CanvasRenderingContext2D, src: CanvasImageSource, cw: number, ch: number): void {
    const theta = (this.angle() * Math.PI) / 180;
    const cos = Math.abs(Math.cos(theta));
    const sin = Math.abs(Math.sin(theta));
    // Căn thẳng thì phóng ảnh vừa đủ để không lộ góc trống.
    const cover = Math.max((cw * cos + ch * sin) / cw, (cw * sin + ch * cos) / ch);
    // Kích thước ảnh (trước khi xoay 90°) trong khung.
    const odd = this.quarter() % 2 === 1;
    const iw = (odd ? ch : cw) * cover;
    const ih = (odd ? cw : ch) * cover;

    ctx.save();
    if (FILTER_OK) ctx.filter = `brightness(${this.brightness()}%) contrast(${this.contrast()}%) saturate(${this.saturation()}%)`;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(cw / 2, ch / 2);
    ctx.rotate((this.quarter() * Math.PI) / 2 + theta);
    ctx.scale(this.flipX() ? -1 : 1, this.flipY() ? -1 : 1);
    ctx.drawImage(src, -iw / 2, -ih / 2, iw, ih);
    ctx.restore();
  }

  // ---------- Xuất ảnh ----------
  async apply(): Promise<void> {
    const src = this.source();
    if (!this.img || this.busy()) return;
    if (!this.touched() && src instanceof File) {
      this.finish('original'); // không chỉnh gì → tải ảnh gốc, khỏi nén thêm 1 lần
      return;
    }
    this.busy.set(true);
    try {
      const { w, h } = this.work();
      const c = this.crop();
      const sx = Math.round(c.x * w);
      const sy = Math.round(c.y * h);
      const sw = Math.max(1, Math.min(w - sx, Math.round(c.w * w)));
      const sh = Math.max(1, Math.min(h - sy, Math.round(c.h * h)));
      const out = document.createElement('canvas');
      out.width = sw;
      out.height = sh;
      const ctx = out.getContext('2d')!;
      ctx.translate(-sx, -sy);
      this.render(ctx, this.img, w, h);
      // PNG để không mất chất lượng (giữ cả nền trong suốt); khi tải lên sẽ chuyển sang WebP đúng 1 lần.
      const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('empty');
      const base = (src instanceof File ? src.name.replace(/\.[^.]+$/, '') : nameFromUrl(src).replace(/\.[^.]+$/, '')) || 'anh';
      const name = src instanceof File ? `${base}.png` : `${base}-da-chinh.png`;
      this.finish({ file: new File([blob], name, { type: 'image/png' }) });
    } catch {
      this.error.set('Không xuất được ảnh đã chỉnh (máy chủ ảnh chặn hoặc ảnh quá lớn).');
      this.ready.set(false);
    } finally {
      this.busy.set(false);
    }
  }

  finish(result: EditorResult): void {
    this.drag = undefined;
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

function moveCrop(s: Crop, dx: number, dy: number): Crop {
  return { ...s, x: clamp(s.x + dx, 0, 1 - s.w), y: clamp(s.y + dy, 0, 1 - s.h) };
}

/**
 * Đổi cỡ khung cắt bằng 1 chấm: cạnh / góc đối diện đứng yên (kéo cạnh thì giữ tâm cạnh còn lại),
 * giữ tỉ lệ nếu có (h = w * k), không cho khung vượt ra ngoài ảnh.
 */
function resizeCrop(s: Crop, handle: Handle, dx: number, dy: number, k: number | null): Crop {
  const fx = handle.includes('w') ? 1 : handle.includes('e') ? 0 : 0.5;
  const fy = handle.includes('n') ? 1 : handle.includes('s') ? 0 : 0.5;
  const ax = s.x + s.w * fx;
  const ay = s.y + s.h * fy;
  let w = fx === 0.5 ? s.w : fx === 1 ? s.w - dx : s.w + dx;
  let h = fy === 0.5 ? s.h : fy === 1 ? s.h - dy : s.h + dy;
  const maxW = fx === 1 ? ax : fx === 0 ? 1 - ax : 2 * Math.min(ax, 1 - ax);
  const maxH = fy === 1 ? ay : fy === 0 ? 1 - ay : 2 * Math.min(ay, 1 - ay);
  if (k !== null) {
    if (fx === 0.5) w = h / k;
    else if (fy !== 0.5) w = (w + h / k) / 2;
    w = clamp(w, Math.max(MIN_CROP, MIN_CROP / k), Math.min(maxW, maxH / k));
    h = w * k;
  } else {
    w = clamp(w, MIN_CROP, maxW);
    h = clamp(h, MIN_CROP, maxH);
  }
  return { x: ax - w * fx, y: ay - h * fy, w, h };
}

function downscale(img: HTMLImageElement, max: number): HTMLCanvasElement {
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * scale));
  c.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/** "library/1712345678901-anh-cuoi.webp" → "anh-cuoi.webp" */
function nameFromUrl(url: string): string {
  const last = decodeURIComponent(url.split('?')[0].split('/').pop() || 'anh');
  return last.replace(/^\d{10,}-/, '');
}
