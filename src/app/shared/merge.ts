/**
 * Gộp 3 bản nội dung để lưu ở trang admin mà không ghi đè thay đổi từ nơi khác (app Draco Admin, máy khác):
 *  - base: bản admin đang sửa dựa trên đó,  mine: bản đang sửa,  theirs: bản mới nhất trên server.
 * Chỉ 1 bên đổi → lấy bên đó. Cả 2 cùng đổi 1 chỗ thành khác nhau → theo `prefer` và ghi tên mục vào `conflicts`.
 * Object được gộp từng ô; danh sách (mảng) coi là 1 khối, không trộn từng phần tử.
 */
export function merge3<T>(base: T, mine: T, theirs: T, prefer: 'mine' | 'theirs' = 'mine'): { value: T; conflicts: string[] } {
  const conflicts = new Set<string>();
  const walk = (b: unknown, m: unknown, t: unknown, section: string): unknown => {
    if (same(m, t) || same(b, t)) return m;
    if (same(b, m)) return t;
    if (isObject(b) && isObject(m) && isObject(t)) {
      const out: Record<string, unknown> = {};
      for (const key of new Set([...Object.keys(m), ...Object.keys(t)])) {
        const value = walk(b[key], m[key], t[key], section || key);
        if (value !== undefined) out[key] = value;
      }
      return out;
    }
    conflicts.add(section);
    return prefer === 'mine' ? m : t;
  };
  const value = structuredClone(walk(base, mine, theirs, '') as T);
  return { value, conflicts: [...conflicts] };
}

/** So nội dung (không kể thứ tự khoá: database trả về khoá theo thứ tự khác). */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
