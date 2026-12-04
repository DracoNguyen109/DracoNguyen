import { Directive, input } from '@angular/core';
import { EDIT_PREVIEW } from './edit-mode';

/**
 * Đánh dấu 1 vùng trên trang để sửa trực tiếp ở /admin (tab "Trên trang web").
 * Trên trang thật không làm gì (không thêm thuộc tính nào). Ở khung xem trước của /admin:
 * rê chuột vào vùng → hiện nút "Sửa {appEditLabel}" và/hoặc "+ {appEditAddLabel}".
 *
 * Cú pháp đích sửa (xem resolveSpec() trong pages/admin/visual-edit.ts):
 *   "hero"                              cả mục (ô + danh sách)
 *   "profile:name,role"                 chỉ vài ô của mục
 *   "hero|profile:name,role"            ghép nhiều mục trong 1 khung sửa
 *   "projects/categories/0/groups/1"    1 mục trong danh sách (lồng nhiều cấp)
 * Đích thêm mới: đường dẫn tới danh sách, vd "experience/highlights".
 */
@Directive({
  selector: '[appEdit],[appEditAdd]',
  host: {
    '[attr.data-edit]': 'on ? appEdit() || null : null',
    '[attr.data-edit-label]': 'on && appEdit() ? appEditLabel() : null',
    '[attr.data-edit-add]': 'on ? appEditAdd() || null : null',
    '[attr.data-edit-add-label]': 'on && appEditAdd() ? appEditAddLabel() : null',
  },
})
export class EditTargetDirective {
  readonly on = EDIT_PREVIEW;
  readonly appEdit = input<string>('');
  readonly appEditLabel = input<string>('');
  readonly appEditAdd = input<string>('');
  readonly appEditAddLabel = input<string>('');
}
