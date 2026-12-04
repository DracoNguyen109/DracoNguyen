import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { editAspect, editLayout, parseImage } from './image-edit';

/**
 * Ảnh có thể đã được chỉnh ở /admin (cắt, xoay, lật, màu) mà KHÔNG tạo file mới:
 * giá trị ô ảnh là "link-gốc#e=..." → vẽ bản đã chỉnh bằng CSS từ ảnh gốc.
 *
 *   <app-img [src]="url" fit="cover" />    lấp đầy khung (khung do CSS bên ngoài đặt kích thước)
 *   <app-img [src]="url" fit="contain" />  nằm gọn trong khung
 *   <app-img [src]="url" fit="natural" />  theo tỉ lệ ảnh (rộng 100%, cao tự tính)
 *
 * Đặt class/kích thước lên chính thẻ <app-img> như với <img>. Ảnh không chỉnh thì chỉ là 1 thẻ <img> thường.
 * Biến CSS cho fit="natural" khi ảnh chưa chỉnh: --img-w (mặc định 100%), --img-h (auto), --img-max-h (none).
 */
@Component({
  selector: 'app-img',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.fit-cover]': "fit() === 'cover'",
    '[class.fit-contain]': "fit() === 'contain'",
    '[class.fit-natural]': "fit() === 'natural'",
    '[class.edited]': '!!edit()',
    '[style.--r]': 'ratio()',
    '[style.aspect-ratio]': "fit() === 'natural' && edit() ? ratio() : null",
  },
  template: `
    @if (layout(); as l) {
      <span class="crop">
        <span class="work" [style]="l.work">
          <img
            [src]="url()"
            [alt]="alt()"
            [style]="l.img"
            [attr.loading]="loading()"
            [attr.fetchpriority]="priority() ? 'high' : null"
            decoding="async"
            draggable="false"
          />
        </span>
      </span>
    } @else {
      <img
        class="plain"
        [src]="url()"
        [alt]="alt()"
        [attr.width]="width()"
        [attr.height]="height()"
        [attr.loading]="loading()"
        [attr.fetchpriority]="priority() ? 'high' : null"
        decoding="async"
      />
    }
  `,
  styles: `
    :host {
      display: block;
      position: relative;
      overflow: hidden;
    }
    .plain {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    :host(.fit-contain) .plain { object-fit: contain; }
    :host(.fit-natural) .plain {
      width: var(--img-w, 100%);
      height: var(--img-h, auto);
      max-width: 100%;
      max-height: var(--img-max-h, none);
    }

    /* ----- Ảnh đã chỉnh: khung cắt (tỉ lệ --r) → khung làm việc → ảnh gốc xoay/lật ----- */
    :host(.edited.fit-cover),
    :host(.edited.fit-contain) { container-type: size; }
    .crop {
      position: absolute;
      overflow: hidden;
      inset: 0;
    }
    :host(.fit-cover) .crop,
    :host(.fit-contain) .crop {
      inset: auto;
      left: 50%;
      top: 50%;
      translate: -50% -50%;
      aspect-ratio: var(--r);
    }
    :host(.fit-cover) .crop { width: max(100cqw, calc(100cqh * var(--r))); }
    :host(.fit-contain) .crop { width: min(100cqw, calc(100cqh * var(--r))); }
    .work { position: absolute; }
    .work img {
      position: absolute;
      left: 50%;
      top: 50%;
      max-width: none;
      user-select: none;
    }
  `,
})
export class EditedImgComponent {
  readonly src = input<string | null | undefined>('');
  readonly alt = input('');
  readonly fit = input<'cover' | 'contain' | 'natural'>('cover');
  readonly loading = input<'lazy' | 'eager' | null>(null);
  /** Ảnh LCP (ảnh lớn đầu trang): fetchpriority="high". */
  readonly priority = input(false);
  readonly width = input<number | null>(null);
  readonly height = input<number | null>(null);

  private readonly parsed = computed(() => parseImage(this.src()));
  readonly url = computed(() => this.parsed().url);
  readonly edit = computed(() => this.parsed().edit);
  readonly ratio = computed(() => {
    const e = this.edit();
    return e ? String(+editAspect(e).toFixed(5)) : null;
  });
  readonly layout = computed(() => {
    const e = this.edit();
    return e ? editLayout(e) : null;
  });
}
