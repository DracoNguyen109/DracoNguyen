import { Directive, ElementRef, OnDestroy, OnInit, effect, inject, input } from '@angular/core';
import type { ZoomController } from './zoom-core';

/**
 * Phóng to ảnh trong cửa sổ xem ảnh. Đặt lên lớp phủ (lightbox); phần được phóng là phần tử con khớp `zoomTarget`.
 * - Máy tính: rê chuột lên ảnh = kính lúp; bấm đúp = phóng 150% tại chỗ con trỏ, bấm đúp lần nữa = về ban đầu;
 *   lăn chuột = phóng to / thu nhỏ quanh con trỏ (KHÔNG cuộn trang phía sau); đã phóng thì kéo để di chuyển.
 * - Cảm ứng (`zoomTouch`): chụm 2 ngón, 1 ngón kéo khi đã phóng, chạm 2 lần = 150% / về ban đầu.
 * - `zoomKey` đổi (sang ảnh khác) → về ban đầu.
 * Phần xử lý nằm ở zoom-core.ts, chỉ tải khi cửa sổ ảnh mở (không làm nặng gói tải ban đầu của trang chủ).
 */
@Directive({ selector: '[appZoom]' })
export class ZoomDirective implements OnInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly zoomTarget = input('.zoom-target');
  readonly zoomKey = input<unknown>(null);
  /** Cho phép chụm / kéo bằng tay (tắt khi cửa sổ đã dùng vuốt để chuyển ảnh). */
  readonly zoomTouch = input(true);
  private ctrl: ZoomController | null = null;
  private dead = false;

  constructor() {
    effect(() => {
      this.zoomKey();
      this.ctrl?.reset();
    });
  }

  ngOnInit(): void {
    // lăn chuột không cuộn trang phía sau ngay cả khi phần xử lý chưa tải xong
    this.host.addEventListener('wheel', this.block, { passive: false });
    if (this.zoomTouch()) this.host.style.touchAction = 'none';
    import('./zoom-core').then(({ ZoomController }) => {
      if (this.dead) return;
      this.host.removeEventListener('wheel', this.block);
      this.ctrl = new ZoomController(this.host, this.zoomTarget(), this.zoomTouch());
    });
  }

  private readonly block = (e: Event) => e.preventDefault();

  ngOnDestroy(): void {
    this.dead = true;
    this.host.removeEventListener('wheel', this.block);
    this.ctrl?.destroy();
  }
}