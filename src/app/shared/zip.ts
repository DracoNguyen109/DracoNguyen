// Ghép file zip ngay trong trình duyệt (không cần thư viện). Kiểu "store" = KHÔNG nén lại: ảnh JPG / video đã nén sẵn,
// nén thêm chỉ tốn CPU mà gần như không nhỏ đi. Mỗi file thành 1 Blob riêng ngay khi thêm vào (trình duyệt tự đẩy Blob
// lớn xuống ổ đĩa) → không giữ toàn bộ dữ liệu trong bộ nhớ JS. Không có ZIP64: nơi gọi tự chia zip ≤ ~1.9 GB mỗi phần.

let table: Uint32Array | null = null;
function crcTable(): Uint32Array {
  if (table) return table;
  table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
}

/** CRC-32 của dữ liệu; nhường luồng chính mỗi 4 MB để trang vẫn mượt khi tính file lớn. */
async function crc32(data: Uint8Array): Promise<number> {
  const t = crcTable();
  let c = 0xffffffff;
  const STEP = 4 << 20;
  for (let start = 0; start < data.length; start += STEP) {
    const end = Math.min(data.length, start + STEP);
    for (let i = start; i < end; i++) c = t[(c ^ data[i]) & 0xff] ^ (c >>> 8);
    if (end < data.length) await new Promise((r) => setTimeout(r));
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Ngày giờ kiểu DOS (định dạng zip). */
function dosTime(d: Date): { time: number; date: number } {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

interface Entry {
  name: Uint8Array;
  crc: number;
  size: number;
  offset: number;
}

export class ZipWriter {
  private readonly parts: BlobPart[] = [];
  private readonly entries: Entry[] = [];
  private readonly names = new Set<string>();
  private readonly stamp = dosTime(new Date());
  /** Số byte đã ghi (để nơi gọi biết khi nào nên tách sang zip phần mới). */
  size = 0;

  get count(): number {
    return this.entries.length;
  }

  /** Thêm 1 file. Trùng tên thì tự thêm " (2)", " (3)"... trước phần đuôi. */
  async add(fileName: string, data: Uint8Array): Promise<void> {
    const name = this.unique(fileName.replace(/[\\/:*?"<>|]+/g, '_') || 'file');
    const bytes = new TextEncoder().encode(name);
    const crc = await crc32(data);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 0x0800, true); // tên file UTF-8 (tiếng Việt)
    head.setUint16(8, 0, true); // store
    head.setUint16(10, this.stamp.time, true);
    head.setUint16(12, this.stamp.date, true);
    head.setUint32(14, crc, true);
    head.setUint32(18, data.length, true);
    head.setUint32(22, data.length, true);
    head.setUint16(26, bytes.length, true);
    head.setUint16(28, 0, true);
    this.entries.push({ name: bytes, crc, size: data.length, offset: this.size });
    this.parts.push(new Blob([head.buffer, bytes, data as Uint8Array<ArrayBuffer>]));
    this.size += 30 + bytes.length + data.length;
  }

  /** Kết thúc: thêm mục lục cuối file → Blob zip hoàn chỉnh. */
  finish(): Blob {
    const start = this.size;
    let cdSize = 0;
    const cd: BlobPart[] = [];
    for (const e of this.entries) {
      const h = new DataView(new ArrayBuffer(46));
      h.setUint32(0, 0x02014b50, true);
      h.setUint16(4, 20, true);
      h.setUint16(6, 20, true);
      h.setUint16(8, 0x0800, true);
      h.setUint16(10, 0, true);
      h.setUint16(12, this.stamp.time, true);
      h.setUint16(14, this.stamp.date, true);
      h.setUint32(16, e.crc, true);
      h.setUint32(20, e.size, true);
      h.setUint32(24, e.size, true);
      h.setUint16(28, e.name.length, true);
      // 30..41: extra, comment, disk, thuộc tính = 0
      h.setUint32(42, e.offset, true);
      cd.push(h.buffer, e.name as Uint8Array<ArrayBuffer>);
      cdSize += 46 + e.name.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, this.entries.length, true);
    end.setUint16(10, this.entries.length, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, start, true);
    return new Blob([...this.parts, ...cd, end.buffer], { type: 'application/zip' });
  }

  private unique(name: string): string {
    let out = name;
    const dot = name.lastIndexOf('.');
    const base = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '';
    for (let i = 2; this.names.has(out.toLowerCase()); i++) out = `${base} (${i})${ext}`;
    this.names.add(out.toLowerCase());
    return out;
  }
}
