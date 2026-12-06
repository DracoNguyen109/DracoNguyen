// Tab "Trên trang web" của /admin: hiểu "đích sửa" do trang gửi lên (xem shared/edit-target.directive.ts)
// và tìm đúng chỗ trong bản nháp để khung sửa bên phải hiển thị.
import { FieldDef, ListDef, SECTIONS, SectionDef } from './admin-schema';
import { stripRich } from '../../shared/rich-text';
import { baseImageUrl } from '../../shared/image-edit';

/** 1 khối trong khung sửa. */
export type DrawerBlock =
  | { kind: 'section'; title: string; section: SectionDef; obj: any; fields: FieldDef[]; lists: ListDef[] }
  | { kind: 'item'; title: string; crumbs: string[]; target: string; items: any[]; index: number; def: ListDef; item: any }
  | { kind: 'missing'; title: string };

/** Vị trí 1 danh sách (đích "+ Thêm") hoặc 1 mục trong danh sách. */
export interface ListRef {
  section: SectionDef;
  def: ListDef;
  items: any[];
  /** Tên các cấp phía trên (để hiện đường dẫn). */
  crumbs: string[];
}

const sectionById = (id: string) => SECTIONS.find((s) => s.id === id);

/** "projects/categories/0/groups/1" → danh sách "groups" của thể loại 0 (+ vị trí 1 nếu là mục). */
export function resolveList(draft: any, target: string): (ListRef & { index?: number }) | null {
  const [head, ...path] = target.split('/');
  const section = sectionById(head.split(':')[0]);
  if (!section || !path.length) return null;
  let def = section.lists?.find((l) => l.key === path[0]);
  let items: any[] | undefined = draft[section.id]?.[path[0]];
  const crumbs = [section.label];
  for (let i = 1; i < path.length; i += 2) {
    const index = Number(path[i]);
    if (!def || !Array.isArray(items) || !Number.isInteger(index) || !items[index]) return null;
    if (i + 1 >= path.length) return { section, def, items, crumbs, index };
    const item = items[index];
    crumbs.push(item[def.titleKey] || `(${def.itemName})`);
    const key = path[i + 1];
    def = def.lists?.find((l) => l.key === key);
    items = item[key];
  }
  return def && Array.isArray(items) ? { section, def, items, crumbs } : null;
}

/** Đích sửa (có thể ghép nhiều phần bằng "|") → các khối hiện trong khung sửa. */
export function resolveTarget(draft: any, target: string): DrawerBlock[] {
  return target.split('|').map((part): DrawerBlock => {
    const [head, ...path] = part.split('/');
    const [id, fieldList] = head.split(':');
    const section = sectionById(id);
    if (!section) return { kind: 'missing', title: id };
    if (!path.length) {
      const only = fieldList ? fieldList.split(',') : null;
      const hidden = new Set(section.offsite ?? []);
      const fields = section.fields.filter((f) => (only ? only.includes(f.key) : !hidden.has(f.key)));
      return { kind: 'section', title: section.label, section, obj: draft[section.id], fields, lists: only ? [] : (section.lists ?? []) };
    }
    const ref = resolveList(draft, part);
    if (!ref || ref.index === undefined) return { kind: 'missing', title: section.label };
    const item = ref.items[ref.index];
    return {
      kind: 'item',
      title: `${capitalize(ref.def.itemName)}: ${item[ref.def.titleKey] || '(chưa đặt tên)'}`,
      crumbs: ref.crumbs,
      target: part,
      items: ref.items,
      index: ref.index,
      def: ref.def,
      item,
    };
  });
}

/** Đổi vị trí cuối của đường dẫn mục (sau khi dời lên / xuống). */
export function withIndex(target: string, index: number): string {
  const parts = target.split('/');
  parts[parts.length - 1] = String(index);
  return parts.join('/');
}

function capitalize(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** 1 ô dữ liệu tìm được từ chỗ bấm trên trang: giá trị nằm ở holder[key] (key là số khi là 1 dòng của ô nhiều dòng). */
export interface FieldHit {
  holder: any;
  key: string | number;
  field: FieldDef;
  /** Phần tử thứ mấy (tính từ chỗ bấm đi ra) mang chữ của ô (chỉ với ô chữ). */
  depth: number;
}

const TEXT_TYPES = new Set(['text', 'textarea', 'email', 'number']);
/** Ô dạng danh sách chữ: mỗi đoạn / dòng là 1 mục, sửa riêng từng mục. */
const LIST_TYPES = new Set(['paragraphs', 'lines']);
/** So chữ: bỏ dấu câu, khoảng trắng, hoa thường (trang có thể tách "Nhãn: giá trị" thành 2 dòng, in hoa bằng CSS...). */
const norm = (t: string) => t.normalize('NFC').toLocaleLowerCase('vi').replace(/[^\p{L}\p{N}]+/gu, '');

/** Mọi ô (obj + định nghĩa) nằm trong các vùng sửa (vùng trong cùng trước). */
function fieldsOf(draft: any, targets: string[]): { obj: any; field: FieldDef }[] {
  const out: { obj: any; field: FieldDef }[] = [];
  for (const target of targets) {
    for (const b of resolveTarget(draft, target)) {
      if (b.kind === 'section' && b.obj) {
        for (const f of b.fields) out.push({ obj: b.obj, field: f });
        for (const l of b.lists) {
          const items = b.obj[l.key];
          if (Array.isArray(items)) for (const it of items) for (const f of l.fields) out.push({ obj: it, field: f });
        }
      } else if (b.kind === 'item') {
        for (const f of b.def.fields) out.push({ obj: b.item, field: f });
      }
    }
  }
  return out;
}

/**
 * Ctrl + bấm trên trang → ô dữ liệu tương ứng (để sửa tại chỗ, không mở khung sửa):
 * ảnh: ô ảnh có cùng link gốc; chữ: ô chữ có đúng nội dung của phần tử được bấm (hoặc phần tử bọc ngoài gần nhất).
 */
export function findField(draft: any, targets: string[], texts: string[], image: string | null): FieldHit | null {
  const all = fieldsOf(draft, targets.filter(Boolean));
  if (image) {
    const abs = (u: string) => {
      try {
        return new URL(u, location.href).href;
      } catch {
        return u;
      }
    };
    const want = abs(image);
    const hit = all.find((c) => c.field.type === 'image' && typeof c.obj[c.field.key] === 'string' && c.obj[c.field.key] && abs(baseImageUrl(c.obj[c.field.key])) === want);
    if (hit) return { holder: hit.obj, key: hit.field.key, field: hit.field, depth: 0 };
  }
  // các giá trị chữ có thể sửa tại chỗ: ô chữ / số, và từng dòng của ô nhiều dòng
  const values: { holder: any; key: string | number; field: FieldDef; text: string }[] = [];
  for (const c of all) {
    const v = c.obj[c.field.key];
    if (TEXT_TYPES.has(c.field.type) && (typeof v === 'string' || typeof v === 'number')) {
      values.push({ holder: c.obj, key: c.field.key, field: c.field, text: norm(stripRich(String(v))) });
    } else if (LIST_TYPES.has(c.field.type) && Array.isArray(v)) {
      v.forEach((line, k) => typeof line === 'string' && values.push({ holder: v, key: k, field: c.field, text: norm(stripRich(line)) }));
    }
  }
  for (let depth = 0; depth < texts.length; depth++) {
    const t = norm(texts[depth] ?? '');
    if (!t) continue;
    const hit = values.find((c) => c.text === t);
    if (hit) return { holder: hit.holder, key: hit.key, field: hit.field, depth };
  }
  return null;
}
