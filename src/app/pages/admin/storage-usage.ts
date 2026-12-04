// Tính chi tiết dung lượng ảnh theo từng mục nội dung (dựa vào admin-schema).
import { PortfolioData } from '../../data/portfolio.data';
import { LibraryImage } from '../../services/admin-api.service';
import { baseImageUrl } from '../../shared/image-edit';
import { FieldDef, ListDef, SECTIONS } from './admin-schema';

export interface ImageRef {
  section: string;
  item?: string;
  field: string;
}

export interface BreakdownRow {
  label: string;
  count: number;
  bytes: number;
  children: BreakdownRow[];
}

export interface StorageBreakdown {
  rows: BreakdownRow[];
  usedBytes: number;
  usedCount: number;
  unused: LibraryImage[];
  unusedBytes: number;
  libraryBytes: number;
  missing: string[];
}

/** Tìm mọi ảnh đang được dùng trong nội dung, kèm vị trí (mục › dự án › ô). */
export function collectImageRefs(data: PortfolioData): Map<string, ImageRef[]> {
  const refs = new Map<string, ImageRef[]>();
  const add = (url: unknown, ref: ImageRef) => {
    if (typeof url !== 'string' || !url) return;
    const key = baseImageUrl(url); // "link-gốc#e=..." (ảnh đã chỉnh) vẫn là ảnh gốc trong thư viện
    const list = refs.get(key);
    if (list) list.push(ref);
    else refs.set(key, [ref]);
  };
  const scan = (obj: any, fields: FieldDef[], section: string, item?: string) => {
    for (const f of fields) {
      if (f.type === 'image') add(obj?.[f.key], { section, item, field: f.label });
      if (f.type === 'images') for (const url of obj?.[f.key] ?? []) add(url, { section, item, field: f.label });
    }
  };
  // Danh sách lồng nhau (Thể loại → Thể loại con → Album): tên mục ghi đủ đường dẫn "Tốt nghiệp › Lễ tốt nghiệp › UMP".
  const scanList = (owner: any, l: ListDef, section: string, prefix: string) => {
    (owner?.[l.key] ?? []).forEach((it: any, i: number) => {
      const name = it?.[l.titleKey] || `${l.itemName} ${i + 1}`;
      const path = prefix ? `${prefix} › ${name}` : `${i + 1}. ${name}`;
      scan(it, l.fields, section, path);
      for (const sub of l.lists ?? []) scanList(it, sub, section, prefix ? path : name);
    });
  };
  for (const s of SECTIONS) {
    const group: any = (data as any)[s.id];
    scan(group, s.fields, s.label);
    for (const l of s.lists ?? []) scanList(group, l, s.label, '');
  }
  return refs;
}

/** Gom dung lượng theo mục → từng dự án/gói..., tìm ảnh không dùng. */
export function buildBreakdown(refs: Map<string, ImageRef[]>, images: LibraryImage[]): StorageBreakdown {
  const sizeOf = new Map(images.map((i) => [i.url, i.size || 0]));
  const sum = (urls: Set<string>) => [...urls].reduce((t, u) => t + (sizeOf.get(u) ?? 0), 0);

  const sections = new Map<string, { urls: Set<string>; items: Map<string, Set<string>> }>();
  for (const [url, list] of refs) {
    for (const r of list) {
      let s = sections.get(r.section);
      if (!s) sections.set(r.section, (s = { urls: new Set(), items: new Map() }));
      s.urls.add(url);
      const childKey = r.item ?? r.field;
      let child = s.items.get(childKey);
      if (!child) s.items.set(childKey, (child = new Set()));
      child.add(url);
    }
  }

  const rows: BreakdownRow[] = [...sections]
    .map(([label, s]) => ({
      label,
      count: s.urls.size,
      bytes: sum(s.urls),
      children: [...s.items]
        .map(([childLabel, urls]) => ({ label: childLabel, count: urls.size, bytes: sum(urls), children: [] }))
        .sort((a, b) => b.bytes - a.bytes),
    }))
    .sort((a, b) => b.bytes - a.bytes);

  const usedUrls = new Set([...refs.keys()].filter((u) => sizeOf.has(u)));
  const unused = images.filter((i) => !refs.has(i.url)).sort((a, b) => b.size - a.size);
  return {
    rows,
    usedBytes: sum(usedUrls),
    usedCount: usedUrls.size,
    unused,
    unusedBytes: unused.reduce((t, i) => t + (i.size || 0), 0),
    libraryBytes: images.reduce((t, i) => t + (i.size || 0), 0),
    missing: [...refs.keys()].filter((u) => !sizeOf.has(u) && !u.startsWith('/')), // '/...' = ảnh mặc định có sẵn trong web
  };
}
