import type { Hole, Seed } from './spaghetti';
import { holeCam } from './hole-camera';
import { Basis, SpaceRef, liveBasis, project, unproject } from './space';

/**
 * BỤI: mọi thành phần trên trang Home "được tạo từ nhiều đốm nhỏ" — khi bị hố đen hút, mỗi mảnh (từ, nút, ô số, album...)
 * tan ra thành hạt bụi đúng theo hình dạng VÀ MÀU của nó; cả phần tan LẦN LƯỢT TỪ TRÁI SANG PHẢI (theo vị trí trên màn hình),
 * hạt xoáy vòng rồi rơi vào vùng đen.
 *
 * - Lấy mẫu hình dạng (1 lần / mảnh): chữ được vẽ lại lên canvas ẩn đúng font + đúng màu chữ → lấy các điểm có mực;
 *   khung / vạch / nền kính → điểm trên viền + rải thưa bên trong, đúng màu viền / nền;
 *   ảnh (album) → màu lấy từ chính điểm ảnh (ảnh thu nhỏ 48px; ảnh khác domain tải lại kiểu CORS, chưa kịp thì dùng màu trắng tím).
 * - Vẽ: 1 canvas cố định phủ màn hình (không bắt chuột), mỗi khung hình vẽ lại toàn bộ hạt đang bay.
 *   Vị trí hạt tính thẳng từ tiến độ bị hút (không mô phỏng theo thời gian) → cuộn ngược / đổi hướng vẫn khớp.
 * - Chỉ dùng khi có hiệu ứng (giảm chuyển động thì không chạy). Hạt không bắt sự kiện, không ảnh hưởng bố cục.
 */

interface Layer {
  color: string;
  n: number;
  /** toạ độ so với tâm mảnh lúc nghỉ (px) */
  x: Float32Array;
  y: Float32Array;
  /** độ đậm riêng */
  a: Float32Array;
  /** số ngẫu nhiên riêng của hạt */
  r1: Float32Array;
  r2: Float32Array;
  r3: Float32Array;
  size: number;
  /** màu của luồng sáng qua từng chặng: màu thành phần → màu đĩa bồi tụ (tính 1 lần) */
  stages?: string[];
}

/**
 * Kiểu bị hút của 1 phần: extra = số vòng THÊM (ngoài lần đi từ chỗ hạt tới phía sau hố đen); -1 = tự tính theo khoảng cách
 * (xa hố nhiều vòng hơn). outside = bắt đầu xoay từ vòng NGOÀI CÙNG của đĩa sáng rồi xoáy dần vào (MỌI phần đều dùng).
 */
export interface DustOpts {
  extra: number;
  outside?: boolean;
  /** xoáy từ ĐÚNG CHỖ của mảnh (vòng sát mép quả cầu), không bay ra vòng ngoài đĩa */
  local?: boolean;
  /** vẽ dây sáng PHÍA SAU mọi nội dung (canvas riêng nằm ngay trên nền hố đen), vd album trôi nổi tan vào đĩa */
  back?: boolean;
  /**
   * HOÀ VÀO ĐĨA (album): tách thành HẠT (đốm, không phải dây), mỗi hạt nằm trên elip của đĩa đi qua đúng chỗ của nó
   * rồi trôi theo chiều quay của đĩa một đoạn ngắn — KHÔNG xoáy vào hố đen; màu đổi dần từ màu thành phần sang
   * màu đĩa, mờ dần rồi tắt.
   */
  blend?: boolean;
  /**
   * Mảnh thuộc 1 phần đặt trong HỆ TOẠ ĐỘ 3D chung (shared/space.ts): toạ độ cx, cy là vị trí lúc nghỉ của phần đó
   * → mỗi hạt có vị trí thật trong không gian; đường bay tính trong 3D (xoáy trên mặt phẳng đĩa y = 0, co dần vào
   * chân trời) rồi chiếu ra màn hình bằng đúng máy quay đang vẽ hố đen; phía sau quả cầu thì bị che.
   */
  space?: SpaceRef;
}
const AUTO: DustOpts = { extra: -1 };

export interface Cloud {
  layers: Layer[];
  /** bán kính mảnh */
  radius: number;
  /** mép trái / phải của các hạt so với tâm mảnh (px) */
  minX: number;
  maxX: number;
}

const MAX_PER_PIECE = 2600;
let off: CanvasRenderingContext2D | null = null;

function offCtx(): CanvasRenderingContext2D {
  if (!off) off = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  return off;
}

function alphaOf(color: string): number {
  const m = color.match(/rgba?\(([^)]+)\)/);
  if (!m) return color === 'transparent' ? 0 : 1;
  const p = m[1].split(/[,\s/]+/).filter(Boolean);
  return p.length > 3 ? parseFloat(p[3]) : 1;
}

/** Màu đặc (bỏ độ trong) của 1 màu CSS. */
function rgbOf(color: string): string {
  const m = color.match(/rgba?\(([^)]+)\)/);
  if (!m) return color;
  const p = m[1].split(/[,\s/]+/).filter(Boolean);
  return `rgb(${p[0]},${p[1]},${p[2]})`;
}

interface Px {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}
/** Điểm ảnh thu nhỏ của từng ảnh (theo link); 'loading' = đang tải lại kiểu CORS; null = không đọc được. */
const imgCache = new Map<string, Px | null | 'loading'>();

function grab(im: HTMLImageElement): Px | null {
  if (!im.complete || !im.naturalWidth) return null;
  const w = 48;
  const h = Math.max(1, Math.round((48 * im.naturalHeight) / im.naturalWidth));
  // canvas riêng mỗi lần: ảnh khác domain làm "bẩn" canvas → không dùng chung với canvas lấy mẫu chữ
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) return null;
  try {
    x.drawImage(im, 0, 0, w, h);
    return { w, h, data: x.getImageData(0, 0, w, h).data };
  } catch {
    return null;
  }
}

/** Điểm ảnh của 1 thẻ <img> (null nếu chưa có: lần đầu sẽ tải lại ảnh kiểu CORS chạy ngầm). */
function pixelsOf(img: HTMLImageElement): Px | null {
  const src = img.currentSrc || img.src;
  if (!src) return null;
  const c = imgCache.get(src);
  if (c !== undefined) return c === 'loading' ? null : c;
  const got = grab(img);
  if (got) {
    imgCache.set(src, got);
    return got;
  }
  if (!img.complete) return null; // ảnh chưa tải xong → thử lại lần sau
  imgCache.set(src, 'loading');
  const im = new Image();
  im.crossOrigin = 'anonymous';
  im.decoding = 'async';
  im.onload = () => imgCache.set(src, grab(im));
  im.onerror = () => imgCache.set(src, null);
  im.src = src;
  return null;
}

/** Đọc sẵn màu các ảnh trong 1 khối (gọi lúc rảnh, trước khi khối bị hút). */
export function warmImages(root: Element): void {
  root.querySelectorAll('img').forEach((im) => pixelsOf(im));
}

/** Gom màu về 16 mức / kênh để ít lượt đổi màu khi vẽ. */
function quant(v: number): number {
  return Math.min(255, Math.round(v / 16) * 16);
}

class Builder {
  private map = new Map<string, { x: number[]; y: number[]; a: number[]; size: number }>();
  count = 0;
  add(color: string, x: number, y: number, a: number, size: number): void {
    const key = color + '|' + size.toFixed(1);
    let g = this.map.get(key);
    if (!g) this.map.set(key, (g = { x: [], y: [], a: [], size }));
    g.x.push(x);
    g.y.push(y);
    g.a.push(a);
    this.count++;
    if (x < this.minX) this.minX = x;
    if (x > this.maxX) this.maxX = x;
  }
  minX = 0;
  maxX = 0;
  build(radius: number): Cloud {
    // quá nhiều điểm → bỏ bớt đều tay để giữ nhẹ
    const keep = this.count > MAX_PER_PIECE ? MAX_PER_PIECE / this.count : 1;
    const layers: Layer[] = [];
    for (const [key, g] of this.map) {
      const idx: number[] = [];
      for (let i = 0; i < g.x.length; i++) if (keep >= 1 || Math.random() < keep) idx.push(i);
      const n = idx.length;
      if (!n) continue;
      const L: Layer = {
        color: key.split('|')[0],
        n,
        x: new Float32Array(n),
        y: new Float32Array(n),
        a: new Float32Array(n),
        r1: new Float32Array(n),
        r2: new Float32Array(n),
        r3: new Float32Array(n),
        size: g.size,
      };
      idx.forEach((k, j) => {
        L.x[j] = g.x[k];
        L.y[j] = g.y[k];
        L.a[j] = g.a[k];
        L.r1[j] = Math.random();
        L.r2[j] = Math.random();
        L.r3[j] = Math.random();
      });
      layers.push(L);
    }
    return { layers, radius, minX: this.minX, maxX: this.maxX };
  }
}

/** Các điểm có mực của 1 dòng chữ, vẽ khít vào khung rect (toạ độ trả về so với tâm mảnh cx, cy). */
function inkText(b: Builder, text: string, st: CSSStyleDeclaration, r: DOMRect, cx: number, cy: number): void {
  const t = st.textTransform === 'uppercase' ? text.toUpperCase() : st.textTransform === 'lowercase' ? text.toLowerCase() : text;
  if (!t.trim() || r.width < 1 || r.height < 1) return;
  const ctx = offCtx();
  const font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
  ctx.font = font;
  (ctx as unknown as { letterSpacing: string }).letterSpacing = st.letterSpacing === 'normal' ? '0px' : st.letterSpacing;
  const m = ctx.measureText(t);
  const tw = Math.max(1, m.width);
  const fs = parseFloat(st.fontSize) || 16;
  const asc = m.actualBoundingBoxAscent || fs * 0.75;
  const desc = m.actualBoundingBoxDescent || fs * 0.2;
  const cw = Math.ceil(tw) + 8;
  const ch = Math.ceil(Math.max(r.height, asc + desc)) + 8;
  const c = ctx.canvas;
  if (c.width < cw) c.width = cw;
  if (c.height < ch) c.height = ch;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.font = font;
  (ctx as unknown as { letterSpacing: string }).letterSpacing = st.letterSpacing === 'normal' ? '0px' : st.letterSpacing;
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';
  const base = 4 + (ch - 8 - (asc + desc)) / 2 + asc;
  ctx.fillText(t, 4, base);
  const data = ctx.getImageData(0, 0, cw, ch).data;
  // bước lấy mẫu theo cỡ chữ: chữ to → hạt dày hơn
  const step = Math.max(1.5, Math.min(4, fs / 26));
  const sx = r.width / tw;
  // chữ tô gradient (màu chữ trong suốt) → hạt màu trắng tím
  const ca = alphaOf(st.color);
  const color = ca < 0.1 ? 'rgb(236,230,255)' : rgbOf(st.color);
  const tint = ca < 0.1 ? 1 : Math.max(0.35, ca);
  const size = Math.max(1.1, step * 0.85);
  for (let py = 0; py < ch; py += step) {
    for (let px = 0; px < cw; px += step) {
      const al = data[(Math.floor(py) * cw + Math.floor(px)) * 4 + 3];
      if (al < 100) continue;
      const x = r.left + (px - 4) * sx;
      const y = r.top + r.height / 2 + (py - (4 + (ch - 8) / 2));
      b.add(color, x - cx, y - cy, (al / 255) * tint, size);
    }
  }
}

/** Viền / nền / ảnh của 1 phần tử → điểm trên viền + rải bên trong, đúng màu của phần tử. */
function inkBox(b: Builder, el: HTMLElement, r: DOMRect, cx: number, cy: number): void {
  const st = getComputedStyle(el);
  const bw = parseFloat(st.borderTopWidth) || 0;
  const bc = st.borderTopColor;
  const bg = st.backgroundColor;
  const glass = (st.backdropFilter && st.backdropFilter !== 'none') || el.classList.contains('glass');
  const img = el.querySelector('img');
  const W = r.width;
  const H = r.height;
  // vạch mảnh (nền đặc, rất thấp / hẹp)
  if (alphaOf(bg) > 0.05 && (H <= 3 || W <= 3)) {
    for (let x = 0; x < W; x += 2) for (let y = 0; y < Math.max(1, H); y += 2) b.add(rgbOf(bg), r.left + x - cx, r.top + y - cy, Math.max(0.4, alphaOf(bg)), 1.4);
    return;
  }
  const hasBorder = bw > 0 && alphaOf(bc) > 0.02;
  if (hasBorder) {
    // viền mờ (vd trắng 12%) vẫn cùng màu, chỉ đậm hơn chút để nhìn thấy hạt
    const col = rgbOf(bc);
    const a = Math.min(1, Math.max(0.4, alphaOf(bc) * 4));
    const gap = 4;
    for (let x = 0; x < W; x += gap) {
      b.add(col, r.left + x - cx, r.top - cy, a, 1.4);
      b.add(col, r.left + x - cx, r.bottom - cy, a, 1.4);
    }
    for (let y = 0; y < H; y += gap) {
      b.add(col, r.left - cx, r.top + y - cy, a, 1.4);
      b.add(col, r.right - cx, r.top + y - cy, a, 1.4);
    }
  }
  if (img) {
    const px = pixelsOf(img);
    const ir = img.getBoundingClientRect();
    const nw = img.naturalWidth || 1;
    const nh = img.naturalHeight || 1;
    // ảnh hiện kiểu cover: tính chỗ của từng hạt trên ảnh gốc
    const sc = Math.max(ir.width / nw, ir.height / nh);
    const dw = nw * sc;
    const dh = nh * sc;
    const ox = ir.left + (ir.width - dw) / 2;
    const oy = ir.top + (ir.height - dh) / 2;
    const gap = 5;
    for (let x = gap / 2; x < W; x += gap) {
      for (let y = gap / 2; y < H; y += gap) {
        const sx = r.left + x + (Math.random() - 0.5) * 2;
        const sy = r.top + y + (Math.random() - 0.5) * 2;
        let col: string;
        if (px) {
          const u = Math.min(px.w - 1, Math.max(0, Math.floor(((sx - ox) / dw) * px.w)));
          const v = Math.min(px.h - 1, Math.max(0, Math.floor(((sy - oy) / dh) * px.h)));
          const k = (v * px.w + u) * 4;
          col = `rgb(${quant(px.data[k])},${quant(px.data[k + 1])},${quant(px.data[k + 2])})`;
        } else {
          const q = Math.random();
          col = q < 0.5 ? 'rgb(236,230,255)' : q < 0.8 ? 'rgb(167,139,250)' : 'rgb(124,58,237)';
        }
        b.add(col, sx - cx, sy - cy, px ? 0.95 : 0.6, 2);
      }
    }
  } else if (glass || alphaOf(bg) > 0.04) {
    // nền kính: rải thưa bằng màu viền / nền của chính khung
    const gap = glass ? 14 : 6;
    const col = alphaOf(bg) > 0.04 ? rgbOf(bg) : hasBorder ? rgbOf(bc) : 'rgb(255,255,255)';
    const a = glass ? 0.2 : Math.min(1, Math.max(0.3, alphaOf(bg) * 2.5));
    for (let x = gap / 2; x < W; x += gap) for (let y = gap / 2; y < H; y += gap) b.add(col, r.left + x + (Math.random() - 0.5) * gap * 0.6 - cx, r.top + y + (Math.random() - 0.5) * gap * 0.6 - cy, a, 1.4);
  }
}

/**
 * Lấy mẫu hình dạng 1 mảnh ở trạng thái nghỉ (gọi khi mảnh KHÔNG có transform, vd ngay sau khi đo).
 * Toạ độ hạt tính so với tâm khung của mảnh trên màn hình.
 */
export function sampleCloud(el: HTMLElement): Cloud {
  // mảnh có thể đang bị ẩn tạm (đang bay / đã bị hút): bỏ ẩn trong lúc đo (cùng khung hình, không nháy)
  const vis = el.style.visibility;
  el.style.visibility = '';
  try {
    return sampleNow(el);
  } finally {
    el.style.visibility = vis;
  }
}

function sampleNow(el: HTMLElement): Cloud {
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const b = new Builder();
  if (getComputedStyle(el).visibility !== 'hidden' && r.width && r.height) {
    inkBox(b, el, r, cx, cy);
    // khung con có viền (vd ô số) → cũng lấy viền
    el.querySelectorAll<HTMLElement>('.date, .foot, .ring-no').forEach((c) => {
      if (c.classList.contains('ring-no')) inkBox(b, c, c.getBoundingClientRect(), cx, cy);
    });
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? '';
      if (!text.trim() || !node.parentElement) continue;
      const st = getComputedStyle(node.parentElement);
      if (st.visibility === 'hidden' || st.display === 'none') continue;
      range.selectNodeContents(node);
      const rects = range.getClientRects();
      if (rects.length === 1) inkText(b, text.trim(), st, rects[0], cx, cy);
      else {
        // chữ xuống nhiều dòng: chia chữ theo tỉ lệ bề ngang từng dòng
        const words = text.trim().split(/\s+/);
        const total = Array.from(rects).reduce((s, q) => s + q.width, 0) || 1;
        let wi = 0;
        for (const q of Array.from(rects)) {
          const take = Math.max(1, Math.round((q.width / total) * words.length));
          const part = words.slice(wi, wi + take).join(' ');
          wi += take;
          if (part) inkText(b, part, st, q, cx, cy);
        }
      }
    }
  }
  return b.build(Math.max(8, Math.hypot(r.width, r.height) / 2));
}

/* ---------------- Vẽ ---------------- */

interface Job {
  cloud: Cloud;
  cx: number;
  cy: number;
  rot: number;
  /** 'out' = tan ra, bị hút (p = tiến độ hút); 'in' = bay vào từ phải, ghép thành hình (p = tiến độ xuất hiện) */
  mode: 'out' | 'in';
  p: number;
  seed: Seed;
  hole: Hole;
  opt: DustOpts;
}

/**
 * CHIỀU: phía trước đĩa bồi tụ (shader) quay từ TRÁI sang PHẢI → mọi thứ xuất hiện từ TRÁI, bị hút vòng sang PHẢI.
 * Hạt ở toạ độ x (màn hình) bắt đầu bong ra khi tiến độ hút chung = sweepAt(x): PHẢI trước, trái sau.
 */
const SWEEP = 0.34;
/** Mỗi hạt bay ~WINDOW tiến độ (+ trễ ngẫu nhiên tới JITTER). */
const WINDOW = 0.56;
const JITTER = 0.1;
export function sweepAt(x: number, W: number): number {
  return SWEEP * Math.min(1, Math.max(0, 1 - x / Math.max(1, W)));
}
/** Lúc hạt ĐẦU TIÊN của mảnh (mép phải) bong ra. */
const firstOut = (left: number, right: number, W: number) => Math.min(sweepAt(left, W), sweepAt(right, W));

/**
 * Độ đậm còn lại của mảnh THẬT (DOM) lúc bị hút: tắt ngay trước khi hạt đầu tiên của nó bong ra
 * (hình bụi đã hiện thế chỗ). left / right = mép mảnh trên màn hình.
 */
export function dustKeep(left: number, right: number, exit: number, W: number): number {
  const st = firstOut(left, right, W);
  return 1 - smooth(st - 0.02, st + 0.16, exit);
}

/** 2 lớp vẽ: front = trên các phần của trang (z 5, dưới thanh menu z 20); back = ngay trên nền hố đen (z 0), dưới mọi nội dung. */
interface Surface {
  canvas: HTMLCanvasElement | null;
  ctx: CanvasRenderingContext2D | null;
  dirty: boolean;
  dpr: number;
  z: number;
}
const front: Surface = { canvas: null, ctx: null, dirty: false, dpr: 1, z: 5 };
const back: Surface = { canvas: null, ctx: null, dirty: false, dpr: 1, z: 0 };
let jobs: Job[] = [];
let scheduled = false;
let dirty = false;

function ensureCanvas(sf: Surface): CanvasRenderingContext2D | null {
  if (sf.ctx) return sf.ctx;
  sf.canvas = document.createElement('canvas');
  sf.canvas.setAttribute('aria-hidden', 'true');
  sf.canvas.style.cssText = `position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:${sf.z}`;
  document.body.appendChild(sf.canvas);
  sf.ctx = sf.canvas.getContext('2d');
  return sf.ctx;
}

/** Mảnh này đang tan (cần vẽ / cần lấy mẫu)? */
export function dustActive(left: number, right: number, exit: number, W: number): boolean {
  return exit > firstOut(left, right, W) - 0.07 && exit < Math.max(sweepAt(left, W), sweepAt(right, W)) + WINDOW + JITTER;
}

/**
 * Xếp 1 mảnh đang tan vào lượt vẽ của khung hình này. exit = tiến độ hút CHUNG của cả phần (0..1);
 * mỗi hạt tự tính lúc bong ra theo vị trí ngang trên màn hình (phải → trái). rot: độ.
 */
export function drawDust(cloud: Cloud, cx: number, cy: number, exit: number, seed: Seed, hole: Hole, rot = 0, opt: DustOpts = AUTO): void {
  if (exit <= 0 || !cloud.layers.length) return;
  const W = innerWidth;
  if (!dustActive(cx + cloud.minX, cx + cloud.maxX, exit, W)) return;
  jobs.push({ cloud, cx, cy, rot: (rot * Math.PI) / 180, mode: 'out', p: exit, seed, hole, opt });
  if (!scheduled) {
    scheduled = true;
    // vẽ 1 lần sau khi mọi hiệu ứng của khung hình này đã chạy xong
    queueMicrotask(flush);
  }
}

/** Gọi mỗi khung hình (kể cả khi không có hạt) để xoá hạt còn sót. */
export function dustTick(): void {
  if (!scheduled && dirty) {
    scheduled = true;
    queueMicrotask(flush);
  }
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* ---- Xuất hiện: hạt bay vào từ ngoài mép TRÁI, ghép thành hình (phải trước, trái sau), rồi mảnh thật hiện thế chỗ ---- */

const IN_SWEEP = 0.42;
const IN_WINDOW = 0.4;
function inStart(x: number, W: number): number {
  return IN_SWEEP * Math.min(1, Math.max(0, 1 - x / Math.max(1, W)));
}
/** Lúc hạt đầu tiên của mảnh (mép phải) bắt đầu bay vào. */
function inFirst(left: number, right: number, W: number): number {
  return Math.min(inStart(left, W), inStart(right, W));
}
/** Lúc hạt cuối cùng của mảnh (mép trái) đã về chỗ. */
function inDone(left: number, right: number, W: number): number {
  return Math.min(1, Math.max(inStart(left, W), inStart(right, W)) + JITTER + IN_WINDOW);
}

/** Độ đậm của mảnh THẬT lúc xuất hiện: chỉ hiện khi các hạt đã ghép đủ hình. left/right = mép mảnh trên màn hình. */
export function assembleShow(left: number, right: number, enter: number, W: number): number {
  return smooth(inFirst(left, right, W) + 0.12, inDone(left, right, W) - 0.04, enter);
}

/** Mảnh này đang ghép từ bụi (cần vẽ / cần lấy mẫu)? */
export function assembleActive(left: number, right: number, enter: number, W: number): boolean {
  return enter > inFirst(left, right, W) && enter < inDone(left, right, W);
}

/** Xếp 1 mảnh đang ghép từ bụi vào lượt vẽ. enter = tiến độ xuất hiện CHUNG của cả phần (0..1). */
export function drawAssemble(cloud: Cloud, cx: number, cy: number, enter: number, seed: Seed, rot = 0, opt: DustOpts = AUTO): void {
  if (enter <= 0 || enter >= 1 || !cloud.layers.length) return;
  const W = innerWidth;
  if (!assembleActive(cx + cloud.minX, cx + cloud.maxX, enter, W)) return;
  jobs.push({ cloud, cx, cy, rot: (rot * Math.PI) / 180, mode: 'in', p: enter, seed, hole: opt.space ? holeNowLite() : { x: 0, y: 0, r: 0 }, opt });
  if (!scheduled) {
    scheduled = true;
    queueMicrotask(flush);
  }
}

function inPath(out: Float32Array, q: number, bx: number, by: number, sx: number, sy: number, kx: number, ky: number): void {
  const e = 1 - (1 - q) ** 3;
  const u = 1 - e;
  out[0] = u * u * sx + 2 * u * e * kx + e * e * bx;
  out[1] = u * u * sy + 2 * u * e * ky + e * e * by;
}

function drawIn(c: CanvasRenderingContext2D, j: Job, W: number, H: number): void {
  if (j.opt.space) return drawIn3D(c, j, W, H);
  const { cloud, cx, cy, p: enter } = j;
  const cos = Math.cos(j.rot);
  const sin = Math.sin(j.rot);
  // vệt mờ dần khi mảnh thật hiện lên thế chỗ
  const fade = 1 - assembleShow(cx + cloud.minX, cx + cloud.maxX, enter, W);
  c.lineCap = 'round';
  for (const L of cloud.layers) {
    const lines = buckets();
    const sz = L.size;
    for (let i = 0; i < L.n; i++) {
      const ox = L.x[i] * cos - L.y[i] * sin;
      const oy = L.x[i] * sin + L.y[i] * cos;
      const bx = cx + ox;
      const by = cy + oy;
      const d = inStart(bx, W) + JITTER * L.r1[i];
      const q = Math.min(1, Math.max(0, (enter - d) / IN_WINDOW));
      if (q <= 0 || q >= 0.995 || L.r3[i] > STREAK_SHARE) continue;
      const a = L.a[i] * Math.min(1, q * 4) * (1 - smooth(0.85, 1, q)) * fade;
      if (a < 0.03) continue;
      // đường cong riêng: từ ngoài mép TRÁI, lượn rồi đáp đúng chỗ; vệt dài khi bay nhanh, co lại khi đáp
      const sx = -30 - L.r2[i] * W * 0.35;
      const sy = by + (L.r3[i] - 0.5) * H * 0.7;
      const kx = (sx + bx) / 2;
      const ky = (sy + by) / 2 - (L.r1[i] - 0.5) * 260;
      const tail = Math.max(0, q - 0.06 * (1 - q));
      inPath(P2, q, bx, by, sx, sy, kx, ky);
      inPath(P0, tail, bx, by, sx, sy, kx, ky);
      if (P2[0] < -40 && P0[0] < -40) continue;
      const b = lines[inStage(q) * LEVELS + level(a)];
      b.moveTo(P0[0], P0[1]);
      b.lineTo(P2[0], P2[1]);
    }
    flushBuckets(c, L, lines, Math.min(1.5, Math.max(0.8, sz * 0.55)));
  }
}

function flush(): void {
  scheduled = false;
  const W = innerWidth;
  const H = innerHeight;
  dirty = jobs.length > 0;
  if (jobs.some((j) => j.opt.space)) live = liveBasis();
  for (const sf of [front, back]) {
    const mine = jobs.filter((j) => !!j.opt.back === (sf === back));
    if (!mine.length && !sf.dirty) continue;
    const c = ensureCanvas(sf);
    if (!c || !sf.canvas) continue;
    const want = Math.min(2, devicePixelRatio || 1);
    if (sf.canvas.width !== Math.round(W * want) || sf.canvas.height !== Math.round(H * want) || sf.dpr !== want) {
      sf.dpr = want;
      sf.canvas.width = Math.round(W * want);
      sf.canvas.height = Math.round(H * want);
    }
    c.setTransform(sf.dpr, 0, 0, sf.dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    sf.dirty = mine.length > 0;
    for (const j of mine) (j.mode === 'in' ? drawIn : j.opt.blend ? drawBlend : drawJob)(c, j, W, H);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }
  jobs = [];
}

/** Gom luồng sáng theo độ đậm (5 mức) để mỗi lớp màu chỉ stroke / fill vài lần mỗi khung hình. */
const LEVELS = 5;
/** Tỉ lệ điểm được vẽ thành luồng sáng (còn lại bỏ) và độ đậm tối đa của luồng: ít + mờ, không chói. */
const STREAK_SHARE = 0.22;
const STREAK_ALPHA = 0.4;
function buckets(): Path2D[] {
  return Array.from({ length: LEVELS * STAGES }, () => new Path2D());
}

/**
 * Màu đĩa bồi tụ như đang thấy trên màn hình (tím xám dịu, đã qua lớp phủ tối): tím trầm ở rìa ngoài →
 * tím xám → oải hương → trắng tím ở sát trong. Luồng sáng bị hút đổi màu DẦN theo thứ tự này
 * (càng vào trong càng nóng) để hoà vào dải sáng của hố đen.
 */
const DISK: [number, number, number][] = [
  [104, 74, 168],
  [146, 128, 190],
  [190, 180, 218],
  [232, 226, 244],
];
/** Số bước pha màu: màu thành phần → màu vòng ngoài của đĩa (5 bước, bước 0 = màu thành phần). */
const MIX = 5;
/** Tổng số chặng màu: MIX bước pha + 4 màu đĩa (chỉ số MIX..MIX+3: vòng ngoài → sát trong). */
const STAGES = MIX + DISK.length;

/** Chặng màu khi đang NHẬP vào đĩa (jq 0..1) rồi khi đã nằm trên đĩa theo vị trí trong đĩa (inner 0 = vòng ngoài, 1 = sát trong). */
function joinStage(jq: number, inner: number): number {
  if (jq < 1) return Math.min(MIX - 1, Math.floor(jq * MIX));
  return MIX + Math.max(0, Math.min(DISK.length - 1, Math.round(inner * (DISK.length - 1))));
}

/** Chặng màu (0 = màu thành phần → pha dần → màu đĩa) theo tiến độ bị hút (kiểu 2D, điện thoại). */
function outStage(q: number, joinEnd: number): number {
  const jq = smooth(0.1, 1, q / joinEnd);
  // trên đĩa: vòng ngoài tím trầm → vào trong sáng dần (bán kính co theo q)
  return joinStage(jq, smooth(0.3, 0.9, q));
}
/** Xuất hiện: ngược lại — bay tới với màu đĩa, về gần chỗ thì pha dần sang màu thành phần. */
function inStage(q: number): number {
  return joinStage(1 - smooth(0.3, 0.88, q), 0.33 * (1 - smooth(0, 0.3, q)));
}

/** Màu của luồng sáng qua từng chặng: màu thành phần → pha dần (MIX bước) → các màu của đĩa (tính 1 lần / lớp). */
function stagesOf(L: Layer): string[] {
  if (L.stages) return L.stages;
  const m = L.color.match(/\d+(\.\d+)?/g);
  const [r, g, b] = m ? m.slice(0, 3).map(Number) : [236, 230, 255];
  const d = DISK[0];
  const out: string[] = [];
  for (let k = 0; k < MIX; k++) {
    const t = k / MIX;
    out.push(`rgb(${Math.round(r + (d[0] - r) * t)},${Math.round(g + (d[1] - g) * t)},${Math.round(b + (d[2] - b) * t)})`);
  }
  return (L.stages = [...out, ...DISK.map((c) => `rgb(${c[0]},${c[1]},${c[2]})`)]);
}
function level(a: number): number {
  return Math.min(LEVELS - 1, Math.floor(a * LEVELS));
}
function flushBuckets(c: CanvasRenderingContext2D, L: Layer, lines: Path2D[], width: number, dots = false): void {
  const st = stagesOf(L);
  // hoà sáng kiểu "screen" như ánh sáng của đĩa (không phủ màu đặc lên đĩa)
  c.globalCompositeOperation = 'screen';
  c.lineWidth = width;
  for (let g = 0; g < st.length; g++) {
    c.strokeStyle = st[g];
    c.fillStyle = st[g];
    for (let k = 0; k < LEVELS; k++) {
      c.globalAlpha = ((k + 0.75) / LEVELS) * (dots ? DOT_ALPHA : STREAK_ALPHA);
      if (dots) c.fill(lines[g * LEVELS + k]);
      else c.stroke(lines[g * LEVELS + k]);
    }
  }
}

/** Hạt (kiểu hoà vào đĩa): tỉ lệ điểm được vẽ + độ đậm tối đa. */
const DOT_SHARE = 0.5;
const DOT_ALPHA = 0.6;

/**
 * Phối cảnh: máy quay càng xa (hố đen càng nhỏ trên màn hình) thì hạt / dây sáng càng mờ;
 * hạt chạy ra nửa SAU của đĩa (xa máy quay, sin góc < 0) cũng mờ hơn nửa trước.
 */
function zoomOf(hole: Hole): number {
  // cỡ hố so với chiều cao màn hình: Mở đầu ~0.18, Giới thiệu / Dự án ~0.3, Bảng giá (máy quay rất xa) ~0.07
  const rel = hole.r / Math.max(1, innerHeight);
  const t = smooth(0.06, 0.2, rel);
  return 0.45 + 0.55 * t; // ở xa: còn ~45–50% độ sáng
}
function depthK(sn: number): number {
  return 0.4 + 0.6 * (0.5 + 0.5 * Math.max(-1, Math.min(1, sn)));
}

/** Album hoà vào đĩa: các hạt trôi theo elip của đĩa đi qua đúng chỗ của hạt (không co vào hố). */
function drawBlend(c: CanvasRenderingContext2D, j: Job, W: number, H: number): void {
  const { cloud, cx, cy, p: exit, hole } = j;
  const cos = Math.cos(j.rot);
  const sin = Math.sin(j.rot);
  const cam = holeCam();
  const k = Math.max(0.1, Math.sin(cam.tilt));
  const dimK = 1 - 0.6 * cam.dim;
  const st0 = firstOut(cx + cloud.minX, cx + cloud.maxX, W);
  const show = smooth(st0 - 0.07, st0, exit);
  const zoomK = zoomOf(hole);
  for (const L of cloud.layers) {
    const dots = buckets();
    const s = Math.min(2.2, Math.max(1.1, L.size * 0.8));
    for (let i = 0; i < L.n; i++) {
      if (L.r3[i] > DOT_SHARE) continue;
      const bx = cx + L.x[i] * cos - L.y[i] * sin;
      const by = cy + L.x[i] * sin + L.y[i] * cos;
      const d = sweepAt(bx, W) + JITTER * L.r1[i];
      const q = Math.min(1, Math.max(0, (exit - d) / WINDOW));
      if (q <= 0) continue;
      // elip của đĩa đi qua hạt: (dx/R)² + (dy/(kR))² = 1; x = tâm − R·cosθ (phía trước đĩa chạy sang phải)
      const dx = bx - hole.x;
      const dy = by - hole.y;
      const R = Math.hypot(dx, dy / k);
      const th0 = Math.atan2(dy / k, -dx);
      // trôi theo đĩa: trong nhanh ngoài chậm (như đĩa thật), chỉ 1 đoạn cung ngắn; bán kính gần như giữ nguyên
      const rel = Math.max(1, R / Math.max(1, hole.r));
      const th = th0 + (0.5 + 0.5 * L.r2[i]) * Math.min(1.6, 2.2 / Math.pow(rel, 0.75)) * q;
      const Rr = R * (1 - 0.06 * q);
      // tách khỏi chỗ cũ mượt (chưa nằm ngay trên đĩa lúc đầu)
      const jn = smooth(0, 0.25, q);
      const ex = hole.x - Rr * Math.cos(th);
      const ey = hole.y + Math.sin(th) * Rr * k;
      const x = bx + (ex - bx) * jn + (L.r1[i] - 0.5) * 18 * jn * (1 - q);
      const y = by + (ey - by) * jn + (L.r2[i] - 0.5) * 10 * jn * (1 - q);
      // khuất sau quả cầu (nửa sau, trong bóng) → không vẽ
      if (Math.sin(th) < 0 && Math.hypot(x - hole.x, y - hole.y) < hole.r * 0.98) continue;
      if (x < -10 || x > W + 10 || y < -10 || y > H + 10) continue;
      // màu thành phần → màu đĩa; mờ dần tới khi tắt hẳn
      const a = L.a[i] * show * smooth(0, 0.06, q) * (1 - smooth(0.25, 1, q)) * (q > 0.3 ? dimK : 1) * zoomK * depthK(Math.sin(th) * jn + (1 - jn));
      if (a < 0.03) continue;
      const stage = q < 0.18 ? 0 : q < 0.38 ? 1 : q < 0.6 ? 2 : q < 0.8 ? 3 : 4;
      dots[stage * LEVELS + level(a)].rect(x - s / 2, y - s / 2, s, s);
    }
    flushBuckets(c, L, dots, 1, true);
  }
}

/**
 * Đường bay của 1 hạt bị hút (q: 0..1), theo ĐĨA BỒI TỤ:
 * rời chỗ → nhập vào đĩa ở đầu TRÁI → chạy dọc phía TRƯỚC đĩa sang phải (nửa vòng) → vòng lên phía SAU hố đen
 * (nửa sau đĩa hiện thành vòm sáng phía trên vùng đen, giống ảnh bị bẻ cong trong shader) → bán kính co dần rồi tắt.
 * k = độ dẹt của đĩa trên màn hình (sin góc nghiêng máy quay).
 */
/**
 * Đường bay của 1 hạt bị hút (q: 0..1) trên MẶT PHẲNG ĐĨA (hố đen là quả cầu đen):
 * bắt đầu là vòng tròn quanh hố đi qua chỗ hạt → dẹt dần thành elip của đĩa (k = sin góc nghiêng máy quay);
 * góc tăng = phía TRƯỚC chạy sang PHẢI (cùng chiều đĩa trong shader), phía SAU chạy sang trái; bán kính co dần tới sát quả cầu.
 * out[2] = 1 nếu điểm đang ở nửa SAU và nằm trong bóng quả cầu (bị che).
 */
function orbitPath(out: Float32Array, q: number, bx: number, by: number, hole: Hole, k: number, R0: number, th0: number, sweep: number, joinEnd: number): void {
  const th = th0 + sweep * q ** 1.3; // càng vào trong càng quay nhanh
  const R = R0 + (hole.r * 0.92 - R0) * q ** 1.25; // co dần, cuối cùng nằm hẳn sau quả cầu
  const kk = 1 + (k - 1) * smooth(0, 0.5, q);
  const sn = Math.sin(th);
  const ox = hole.x - R * Math.cos(th);
  const oy = hole.y + sn * R * kk;
  const jn = joinEnd > 0 ? smooth(0, joinEnd, q) : 1;
  const x = bx + (ox - bx) * jn;
  const y = by + (oy - by) * jn;
  out[0] = x;
  out[1] = y;
  // đang đi về nửa SAU đĩa (kể cả lúc mới rời chỗ, vd chữ nằm đè lên hố) mà nằm trong bóng quả cầu → bị quả cầu che
  out[2] = sn < 0 && Math.hypot(x - hole.x, y - hole.y) < hole.r ? 1 : 0;
  out[3] = sn * jn + (1 - jn); // độ gần (phối cảnh): 1 = phía trước, −1 = phía sau đĩa
}

const P0 = new Float32Array(4);
const P1 = new Float32Array(4);
const P2 = new Float32Array(4);

function drawJob(c: CanvasRenderingContext2D, j: Job, W: number, H: number): void {
  if (j.opt.space) return drawJob3D(c, j, W, H);
  const { cloud, cx, cy, p: exit, seed, hole } = j;
  const cos = Math.cos(j.rot);
  const sin = Math.sin(j.rot);
  const cam = holeCam();
  const k = Math.max(0.1, Math.sin(cam.tilt));
  // nền hố đen bị phủ tối (--dim) ở từng phần → dây sáng tối theo cùng mức để cùng màu với đĩa đang thấy
  const dimK = 1 - 0.6 * cam.dim;
  // hình bụi hiện lên đúng chỗ ngay lúc mảnh thật mờ đi (mép trái của mảnh sắp bong)
  const st0 = firstOut(cx + cloud.minX, cx + cloud.maxX, W);
  const show = smooth(st0 - 0.07, st0, exit);
  const zoomK = zoomOf(hole);
  c.lineCap = 'round';
  for (const L of cloud.layers) {
    const lines = buckets();
    const sz = L.size;
    for (let i = 0; i < L.n; i++) {
      const ox = L.x[i] * cos - L.y[i] * sin;
      const oy = L.x[i] * sin + L.y[i] * cos;
      const bx = cx + ox;
      const by = cy + oy;
      // phải → trái: hạt bên phải màn hình bong ra trước
      const d = sweepAt(bx, W) + JITTER * L.r1[i];
      const q = Math.min(1, Math.max(0, (exit - d) / WINDOW));
      // chỉ ~1/4 số điểm thành luồng sáng (ít, mờ); không vẽ đốm
      if (q <= 0 || L.r3[i] > STREAK_SHARE) continue;
      let a = L.a[i] * show;
      // Quỹ đạo bắt đầu ĐÚNG CHỖ của hạt (vòng tròn quanh hố đi qua hạt). Hạt phía trên tâm hố → điểm đối xứng xuống
      // nửa TRƯỚC (rơi xuống đĩa trước) để không bao giờ chạy sang trái trước.
      const dx = bx - hole.x;
      const dy = by - hole.y;
      const dist = Math.hypot(dx, dy);
      const out = !!j.opt.outside;
      // outside: vòng đầu nằm NGOÀI cả đĩa sáng (đĩa ~4 lần bán kính quả cầu)
      const loc = !out && !!j.opt.local;
      const R0 = Math.max(dist, hole.r * (out ? 4.6 + 1.2 * L.r2[i] : loc ? 1.03 + 0.15 * L.r2[i] : 1.4 + 0.5 * L.r2[i]));
      const th0 = Math.atan2(Math.abs(dy), -dx); // ∈ [0, π]: nửa trước (x = tâm − R·cos)
      const joinEnd = R0 > dist + 1 ? (out ? 0.24 : loc ? 0.12 : 0.16) : dy < 0 ? (loc ? 0.12 : 0.16) : 0;
      // luôn kết thúc ở PHÍA SAU quả cầu (góc 1.5π = giữa phía sau) → bị che hẳn rồi mới tắt; cộng thêm số vòng
      const far = Math.min(1, Math.max(0, (R0 / hole.r - 1.5) / 3));
      const extra = j.opt.extra >= 0 ? j.opt.extra + (out ? Math.round(L.r1[i]) : 0) : Math.round(1.5 * far + 0.5 * L.r1[i]);
      const sweep = 1.5 * Math.PI - th0 + 2 * Math.PI * extra;
      // vệt "mì ống": đuôi kéo dài dần theo tiến độ
      const tail = Math.max(0, q - (0.03 + 0.05 * q));
      orbitPath(P2, q, bx, by, hole, k, R0, th0, sweep, joinEnd);
      // đầu vệt đang khuất sau quả cầu → không vẽ (hiện lại ở mép bên kia khi ra khỏi bóng)
      if (P2[2]) continue;
      // đuôi vệt nằm trong bóng quả cầu (phía sau) → cắt đuôi tại đúng mép bóng, không vẽ phần bị che
      let qs = tail;
      orbitPath(P0, qs, bx, by, hole, k, R0, th0, sweep, joinEnd);
      if (P0[2]) {
        let lo = tail;
        let hi = q;
        for (let it = 0; it < 7; it++) {
          const m = (lo + hi) / 2;
          orbitPath(P1, m, bx, by, hole, k, R0, th0, sweep, joinEnd);
          if (P1[2]) lo = m;
          else hi = m;
        }
        qs = hi;
        orbitPath(P0, qs, bx, by, hole, k, R0, th0, sweep, joinEnd);
      }
      orbitPath(P1, (q + qs) / 2, bx, by, hole, k, R0, th0, sweep, joinEnd);
      if (P1[2]) {
        P1[0] = (P0[0] + P2[0]) / 2;
        P1[1] = (P0[1] + P2[1]) / 2;
      }
      a *= smooth(0, 0.08, q) * (1 - smooth(0.88, 1, q)) * (q > (joinEnd || 0.16) * 0.8 ? dimK : 1);
      // càng vào gần hố càng mờ: sát mép quả cầu thì gần như không thấy
      a *= 0.04 + 0.96 * smooth(1.05, 2.6, Math.hypot(P2[0] - hole.x, P2[1] - hole.y) / Math.max(1, hole.r)) * (1 - 0.55 * q);
      // phối cảnh: máy quay xa + vòng ra phía sau đĩa → mờ hơn
      a *= zoomK * depthK(P2[3]);
      if (a < 0.03) continue;
      const hx = P2[0];
      const hy = P2[1];
      if ((hx < -40 && P0[0] < -40) || (hx > W + 40 && P0[0] > W + 40) || (hy < -40 && P0[1] < -40) || (hy > H + 40 && P0[1] > H + 40)) continue;
      // màu: giữ màu thành phần lúc rời chỗ → chuyển sang màu ĐĨA đúng lúc nhập vào đĩa → càng vào trong càng sáng (như đĩa)
      const b = lines[outStage(q, joinEnd || 0.16) * LEVELS + level(a)];
      b.moveTo(P0[0], P0[1]);
      b.quadraticCurveTo(2 * P1[0] - (P0[0] + hx) / 2, 2 * P1[1] - (P0[1] + hy) / 2, hx, hy);
    }
    flushBuckets(c, L, lines, Math.min(1.5, Math.max(0.8, sz * 0.55)));
  }
}

/* ---------------- Dây sáng trong HỆ TOẠ ĐỘ 3D chung (shared/space.ts) ---------------- */

/** Máy quay đang vẽ hố đen ở khung hình này (tính 1 lần mỗi lượt vẽ). */
let live: Basis | null = null;

/** Vị trí + bán kính bóng đen của hố đen lúc này (giống holeNow trong spaghetti.ts, tránh import vòng). */
function holeNowLite(): Hole {
  const b = liveBasis();
  const c = holeCam();
  const s = project(b, [0, 0, 0]);
  const d = Math.max(3, c.dist);
  return { x: s[0], y: s[1], r: ((b.H / b.zoom) * 1.05 * 2.6) / Math.sqrt(d * d - 6.76) };
}

/** Trạng thái tính sẵn của 1 hạt cho đường bay 3D. */
interface Orbit3 {
  /** bán kính ngang, góc trên mặt phẳng đĩa, độ cao lúc nghỉ */
  r0: number;
  f0: number;
  y0: number;
  /** điểm bắt đầu (bay vào) / số radian quay thêm */
  rs: number;
  fs: number;
  sweep: number;
  /** bị hút: bán kính vòng đầu trên đĩa → bán kính vòng trong cùng (vẫn TRONG đĩa sáng, không chạm quả cầu) */
  orb: number;
  rin: number;
}
const O3: Orbit3 = { r0: 0, f0: 0, y0: 0, rs: 0, fs: 0, sweep: 0, orb: 0, rin: 0 };
/** Đĩa sáng trong shader: từ bán kính 2.4 (mép trong) tới ~10 (mép ngoài mờ hẳn). */
const DISK_IN = 2.4;
/** bán kính (trên đĩa) của điểm vừa tính bằng path3 */
let lastR = 0;
/** khoảng cách (theo trục nhìn) từ máy quay tới điểm vừa tính bằng path3 */
let lastZ = 1;
/** độ hiện của điểm vừa tính (dải che mềm ở chỗ vòng ra / vòng về phía sau đĩa) */
let lastVis = 1;
/** bề dày dải che mềm (theo độ gần: sin góc so với mặt phẳng qua tâm hố) */
const OCC_BAND = 0.65;
/**
 * Phối cảnh như ngoài đời: vật càng XA máy quay càng mờ nhạt. Gần (≤ NEAR_Z) = đủ sáng; xa hơn giảm theo (NEAR_Z / z)^1.4
 * (Dự án / Giới thiệu ~0.5–0.8, đang lùi ra Bảng giá ~0.05–0.15).
 */
const NEAR_Z = 6.5;
function distK(z: number): number {
  return z <= NEAR_Z ? 1 : (NEAR_Z / z) ** 1.4;
}
const DISK_OUT = 10;

/**
 * Điểm trên đường bay (q 0..1) → out = [x, y px, bị che (1/0), độ gần −1..1]; bị che cả khi ra sau máy quay.
 * mode 'out': từ chỗ hạt xoáy theo chiều quay của đĩa (góc atan2(z, x) TĂNG = phía trước chạy sang PHẢI),
 * độ cao về 0 (nằm lên mặt phẳng đĩa), bán kính co dần vào sát chân trời rồi khuất sau quả cầu.
 * mode 'in': từ vòng ngoài của đĩa, phía TRÁI (góc nhỏ hơn), trôi theo chiều quay của đĩa, nhô lên đúng chỗ của hạt.
 */
function path3(out: Float32Array, q: number, o: Orbit3, mode: 'out' | 'in', hole: Hole, zHole: number): void {
  let r: number;
  let f: number;
  let y: number;
  if (mode === 'out') {
    // rời chỗ → hạ xuống MẶT PHẲNG ĐĨA và nhập vào vòng của đĩa (30% đầu), rồi xoáy theo đĩa co dần vào vòng trong
    // (vẫn nằm trong đĩa sáng, KHÔNG bao giờ lao thẳng vào quả cầu đen) và hoà vào đĩa
    const jn = smooth(0, 0.3, q);
    const spiral = o.orb + (o.rin - o.orb) * smooth(0.1, 1, q) ** 1.1;
    r = o.r0 + (spiral - o.r0) * jn;
    f = o.f0 + o.sweep * q ** 1.15;
    y = o.y0 * (1 - smooth(0, 0.32, q));
  } else {
    const e = 1 - (1 - q) ** 3;
    r = o.rs + (o.r0 - o.rs) * e;
    f = o.fs + (o.f0 - o.fs) * e;
    y = o.y0 * smooth(0.15, 1, e);
  }
  lastR = r;
  const p = project(live!, [r * Math.cos(f), y, r * Math.sin(f)], out);
  const z = p[2];
  lastZ = z;
  out[0] = p[0];
  out[1] = p[1];
  // nửa SAU của đĩa (xa máy quay hơn tâm hố) bị VÒNG SÁNG PHÍA TRÊN (ảnh bẻ cong của nửa sau đĩa) che hết — bị che
  // ngay khi vòng ra phía sau, trước khi tới quả cầu; ngoài mép đĩa thì chỉ bóng quả cầu che. Ra sau máy quay → không vẽ
  // Nửa SAU của đĩa: KHÔNG bị che mà đi theo ẢNH BẺ CONG của nó (như shader) — vòng LÊN TRÊN đỉnh quả cầu thành
  // vòng sáng phía trên: giữa phía sau nằm ngay trên mép bóng đen (vòng trong sát mép, vòng ngoài cao hơn), 2 bên nối
  // liền với đĩa phía trước. Chuyển dần từ vị trí thật sang ảnh bẻ cong khi bắt đầu vòng ra sau (không có mép cứng).
  const sn = Math.max(-1, Math.min(1, (zHole - z) / Math.max(1, r)));
  const inDisk = r < DISK_OUT * 1.15;
  lastVis = 1;
  if (inDisk && sn < 0) {
    const back = -sn; // 0 = 2 bên, 1 = giữa phía sau
    const ring = hole.r * (1.04 + 0.62 * smooth(DISK_IN, DISK_OUT, r)); // độ cao của ảnh bẻ cong trên tâm hố
    const w = smooth(0, 0.45, back);
    const ty = hole.y - ring * back ** 0.6;
    const tx = hole.x + (out[0] - hole.x) * (1 - 0.35 * w);
    out[0] = out[0] + (tx - out[0]) * w;
    out[1] = out[1] + (ty - out[1]) * w;
    // ảnh bẻ cong luôn nằm NGOÀI mép bóng đen (không vắt ngang quả cầu)
    const ddx = out[0] - hole.x;
    const ddy = out[1] - hole.y;
    const dd = Math.hypot(ddx, ddy);
    const minD = hole.r * 1.03;
    if (dd < minD && dd > 1e-3) {
      const k = 1 + (minD / dd - 1) * w;
      out[0] = hole.x + ddx * k;
      out[1] = hole.y + ddy * k;
    }
    lastVis = 1 - 0.3 * w; // ảnh bẻ cong mờ hơn chút
  }
  out[2] = z < 0.3 || (!inDisk && z > zHole && Math.hypot(out[0] - hole.x, out[1] - hole.y) < hole.r) ? 1 : 0;
  out[3] = sn;
}

/** Đặt O3 cho hạt có vị trí lúc nghỉ (bx, by) trên màn hình của phần (sp). */
function orbitOf(sp: SpaceRef, bx: number, by: number): void {
  const w = unproject(sp.b, bx, by, sp.depth);
  O3.r0 = Math.max(1.05, Math.hypot(w[0], w[2]));
  O3.f0 = Math.atan2(w[2], w[0]);
  O3.y0 = w[1];
}

function drawJob3D(c: CanvasRenderingContext2D, j: Job, W: number, H: number): void {
  const { cloud, cx, cy, p: exit, hole } = j;
  const sp = j.opt.space!;
  if (!live) return;
  const zHole = project(live, [0, 0, 0], P1)[2];
  const cos = Math.cos(j.rot);
  const sin = Math.sin(j.rot);
  const dimK = 1 - 0.6 * holeCam().dim;
  const st0 = firstOut(cx + cloud.minX, cx + cloud.maxX, W);
  const show = smooth(st0 - 0.07, st0, exit);
  c.lineCap = 'round';
  for (const L of cloud.layers) {
    const lines = buckets();
    const sz = L.size;
    for (let i = 0; i < L.n; i++) {
      if (L.r3[i] > STREAK_SHARE) continue;
      const bx = cx + L.x[i] * cos - L.y[i] * sin;
      const by = cy + L.x[i] * sin + L.y[i] * cos;
      const d = sweepAt(bx, W) + JITTER * L.r1[i];
      const q = Math.min(1, Math.max(0, (exit - d) / WINDOW));
      if (q <= 0) continue;
      // mỗi sợi tự hoà vào đĩa ở 1 lúc riêng (sau khi đã nằm trên đĩa) → số sợi ÍT DẦN khi xoáy quanh đĩa
      const qEnd = 0.42 + 0.58 * ((L.r1[i] * 7.31 + L.r3[i] * 13.7) % 1);
      if (q >= qEnd) continue;
      orbitOf(sp, bx, by);
      // số vòng: xa hố nhiều vòng hơn (theo khoảng cách THẬT trong không gian)
      const far = Math.min(1, Math.max(0, (O3.r0 - 2) / 8));
      const turns = j.opt.extra >= 0 ? j.opt.extra + 1 + 0.5 * L.r1[i] : 1.2 + far + 0.5 * L.r1[i];
      O3.sweep = 2 * Math.PI * turns;
      // vòng đầu: phần ở gần hố thì văng ra vòng giữa đĩa; vòng cuối: vùng sáng phía trong đĩa
      O3.orb = Math.min(DISK_OUT - 1, Math.max(O3.r0, 4.2 + 2.2 * L.r2[i]));
      O3.rin = DISK_IN + 0.6 + 0.9 * L.r3[i] / STREAK_SHARE;
      path3(P2, q, O3, 'out', hole, zHole);
      if (P2[2]) continue;
      // màu: đang nhập vào đĩa thì pha dần sang màu vòng ngoài của đĩa; đã nằm trên đĩa thì lấy đúng màu của đĩa ở bán kính đó
      const headR = lastR;
      const headZ = lastZ;
      const headVis = lastVis;
      const stage = joinStage(smooth(0.03, 0.34, q), smooth(DISK_OUT - 3, DISK_IN + 1, headR));
      const tail = Math.max(0, q - (0.03 + 0.05 * q));
      let qs = tail;
      path3(P0, qs, O3, 'out', hole, zHole);
      if (P0[2]) {
        let lo = tail;
        let hi = q;
        for (let it = 0; it < 7; it++) {
          const m = (lo + hi) / 2;
          path3(P1, m, O3, 'out', hole, zHole);
          if (P1[2]) lo = m;
          else hi = m;
        }
        qs = hi;
        path3(P0, qs, O3, 'out', hole, zHole);
      }
      path3(P1, (q + qs) / 2, O3, 'out', hole, zHole);
      if (P1[2]) {
        P1[0] = (P0[0] + P2[0]) / 2;
        P1[1] = (P0[1] + P2[1]) / 2;
      }
      let a = L.a[i] * show * smooth(0, 0.08, q) * (1 - smooth(0.88, 1, q)) * (q > 0.15 ? dimK : 1);
      // đã nằm trên đĩa: mờ dần, mỗi sợi tắt hẳn ở lúc riêng của nó (hoà vào đĩa sáng)
      a *= (1 - 0.5 * smooth(0.35, 1, q)) * (1 - smooth(qEnd - 0.14, qEnd, q));
      a *= distK(headZ) * depthK(P2[3]) * headVis;
      if (a < 0.03) continue;
      const hx = P2[0];
      const hy = P2[1];
      if ((hx < -40 && P0[0] < -40) || (hx > W + 40 && P0[0] > W + 40) || (hy < -40 && P0[1] < -40) || (hy > H + 40 && P0[1] > H + 40)) continue;
      const b = lines[stage * LEVELS + level(a)];
      b.moveTo(P0[0], P0[1]);
      b.quadraticCurveTo(2 * P1[0] - (P0[0] + hx) / 2, 2 * P1[1] - (P0[1] + hy) / 2, hx, hy);
    }
    flushBuckets(c, L, lines, Math.min(1.5, Math.max(0.8, sz * 0.55)));
  }
}

function drawIn3D(c: CanvasRenderingContext2D, j: Job, W: number, H: number): void {
  const { cloud, cx, cy, p: enter, hole } = j;
  const sp = j.opt.space!;
  if (!live) return;
  const zHole = project(live, [0, 0, 0], P1)[2];
  const cos = Math.cos(j.rot);
  const sin = Math.sin(j.rot);
  const fade = 1 - assembleShow(cx + cloud.minX, cx + cloud.maxX, enter, W);
  c.lineCap = 'round';
  for (const L of cloud.layers) {
    const lines = buckets();
    const sz = L.size;
    for (let i = 0; i < L.n; i++) {
      if (L.r3[i] > STREAK_SHARE) continue;
      const bx = cx + L.x[i] * cos - L.y[i] * sin;
      const by = cy + L.x[i] * sin + L.y[i] * cos;
      const d = inStart(bx, W) + JITTER * L.r1[i];
      const q = Math.min(1, Math.max(0, (enter - d) / IN_WINDOW));
      if (q <= 0 || q >= 0.995) continue;
      const a = L.a[i] * Math.min(1, q * 4) * (1 - smooth(0.85, 1, q)) * fade;
      if (a < 0.03) continue;
      orbitOf(sp, bx, by);
      // bắt đầu trên mặt phẳng đĩa, vòng ngoài hơn + lùi về phía TRÁI (ngược chiều quay), trôi theo đĩa tới chỗ hạt
      O3.rs = O3.r0 * (1.15 + 0.45 * L.r3[i]) + 1.2;
      O3.fs = O3.f0 - (0.8 + 0.9 * L.r2[i]);
      path3(P2, q, O3, 'in', hole, zHole);
      if (P2[2]) continue;
      const fz = distK(lastZ) * lastVis;
      path3(P0, Math.max(0, q - 0.06 * (1 - q)), O3, 'in', hole, zHole);
      if (P0[2]) continue;
      if (P2[0] < -40 && P0[0] < -40) continue;
      const b = lines[inStage(q) * LEVELS + level(a * fz * depthK(P2[3]))];
      b.moveTo(P0[0], P0[1]);
      b.lineTo(P2[0], P2[1]);
    }
    flushBuckets(c, L, lines, Math.min(1.5, Math.max(0.8, sz * 0.55)));
  }
}
