import { Directive, ElementRef, inject, input } from '@angular/core';
import { formatMoney } from '../../shared/money';

/** Số tiền tối đa 12 chữ số (hàng trăm tỉ). */
const MAX_DIGITS = 12;

/**
 * Ô giá tiền: thêm dấu chấm + đơn vị NGAY KHI ĐANG GÕ (7đ → 70đ → 700đ → 7.000đ), con trỏ đứng yên trước chữ "đ".
 * Có chữ khác ("Liên hệ", "Từ 1.500.000đ") thì để nguyên. Giá trị của directive = đơn vị ('đ' hoặc ''); null = tắt.
 */
@Directive({ selector: 'input[appMoney]' })
export class MoneyInputDirective {
  readonly unit = input.required<string | null>({ alias: 'appMoney' });
  private readonly el = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  /** Các chữ số của lần gõ trước (null = ô đang không phải số tiền). */
  private before: string | null = null;

  constructor() {
    this.el.addEventListener('beforeinput', () => (this.before = digitsOf(this.el.value)));
    // capture: sửa chữ trong ô TRƯỚC khi ngModel đọc → bản nháp nhận luôn giá đã định dạng, con trỏ không bị nhảy
    this.el.addEventListener('input', (e) => this.format(e as InputEvent), { capture: true });
  }

  private format(e: InputEvent): void {
    const unit = this.unit();
    if (unit === null || e.isComposing) return;
    const el = this.el;
    let digits = digitsOf(el.value);
    if (digits === null) return;
    let caret = el.value.slice(0, el.selectionStart ?? el.value.length).replace(/\D/g, '').length;
    // xoá trúng dấu chấm / chữ "đ" (tự thêm lại ngay) → xoá chữ số kế bên, không thì bấm xoá mãi không được
    if (digits && digits === this.before && e.inputType?.startsWith('delete')) {
      const at = e.inputType.endsWith('Forward') ? caret : caret - 1;
      if (at >= 0) digits = digits.slice(0, at) + digits.slice(at + 1);
      if (at < caret) caret = Math.max(0, at);
    }
    // ô chỉ còn chữ "đ": đang xoá thì xoá luôn, đang gõ ("đang cập nhật") thì để nguyên
    if (!digits) {
      if (this.before) el.value = '';
      return;
    }
    const trimmed = digits.replace(/^0+(?=\d)/, '');
    caret = Math.max(0, caret - (digits.length - trimmed.length));
    const text = formatMoney(Number(trimmed.slice(0, MAX_DIGITS)));
    el.value = text + unit;
    let pos = 0;
    for (let n = 0; pos < text.length && n < caret; pos++) if (text[pos] !== '.') n++;
    el.setSelectionRange(pos, pos);
  }
}

/** Chữ số trong ô nếu ô chỉ có số, dấu ngăn và chữ "đ"; có chữ khác → null. */
function digitsOf(text: string): string | null {
  return /^[\d.,\sđ]*$/i.test(text) ? text.replace(/\D/g, '') : null;
}
