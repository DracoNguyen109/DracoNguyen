// Tab "Trên trang web" của /admin: hiểu "đích sửa" do trang gửi lên (xem shared/edit-target.directive.ts)
// và tìm đúng chỗ trong bản nháp để khung sửa bên phải hiển thị.
import { FieldDef, ListDef, SECTIONS, SectionDef } from './admin-schema';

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
