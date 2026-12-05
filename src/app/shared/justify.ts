// Xếp ảnh kiểu "justified" như Google Photos / Flickr: giữ đúng thứ tự, ảnh hiện ĐỦ tỉ lệ (không cắt vuông),
// mỗi hàng cao bằng nhau và phủ kín chiều ngang (ảnh trong hàng tự phóng to / thu nhỏ cho vừa).

export interface JustifiedCell<T> {
  item: T;
  /** Vị trí trong danh sách gốc. */
  index: number;
  /** Chiều rộng (px) của ảnh trong hàng. */
  w: number;
}

export interface JustifiedRow<T> {
  /** Chiều cao hàng (px). */
  h: number;
  cells: JustifiedCell<T>[];
}

export interface JustifyOptions {
  /** Chiều cao mong muốn của mỗi hàng. */
  target: number;
  gap: number;
  /** Số ảnh tối đa 1 hàng. */
  max: number;
  /** Phần thêm quanh ảnh trong mỗi ô (khoảng đệm, dòng tên ảnh): ngang / dọc (px). Ảnh vẫn giữ đúng tỉ lệ. */
  padX?: number;
  padY?: number;
}

/**
 * ratios[i] = rộng / cao của ảnh i. width = chiều ngang khung.
 * Hàng cuối được kéo cho kín nếu không phải phóng quá 1.5 lần chiều cao mong muốn (tránh 1 ảnh lẻ bị phóng khổng lồ).
 */
export function justify<T>(items: readonly T[], ratios: readonly number[], width: number, o: JustifyOptions): JustifiedRow<T>[] {
  const rows: JustifiedRow<T>[] = [];
  if (!items.length || width <= 0) return rows;
  const padX = o.padX ?? 0;
  const padY = o.padY ?? 0;
  // chiều cao Ô (gồm phần đệm) để hàng start..end vừa khít chiều ngang
  const heightFor = (start: number, end: number) => {
    let sum = 0;
    for (let i = start; i < end; i++) sum += ratios[i];
    const n = end - start;
    return (width - o.gap * (n - 1) - padX * n) / sum + padY;
  };
  const push = (start: number, end: number, h: number) =>
    rows.push({ h, cells: items.slice(start, end).map((item, k) => ({ item, index: start + k, w: ratios[start + k] * (h - padY) + padX })) });

  let start = 0;
  while (start < items.length) {
    let end = start + 1;
    // thêm ảnh cho tới khi hàng (ở chiều cao mong muốn) đủ rộng, hoặc đủ số ảnh tối đa
    while (end < items.length && end - start < o.max && heightFor(start, end) > o.target) end++;
    if (end >= items.length && heightFor(start, end) > o.target) {
      // hàng cuối chưa đủ rộng: kéo cho kín nếu không quá to, không thì giữ chiều cao mong muốn
      const h = heightFor(start, end);
      push(start, end, h <= o.target * 1.5 ? h : o.target);
      break;
    }
    // chọn ngắt hàng có hoặc không có ảnh cuối, cái nào chiều cao gần mong muốn hơn
    const hWith = heightFor(start, end);
    if (end - start > 1) {
      const hWithout = heightFor(start, end - 1);
      if (Math.abs(Math.log(hWithout / o.target)) < Math.abs(Math.log(hWith / o.target)) && hWithout <= o.target * 1.6) {
        push(start, end - 1, hWithout);
        start = end - 1;
        continue;
      }
    }
    push(start, end, hWith);
    start = end;
  }
  return rows;
}
