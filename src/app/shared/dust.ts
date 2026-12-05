import type { Hole, Seed } from './spaghetti';
import { suckTarget } from './spaghetti';

/**
 * BỤI: mọi thành phần trên trang Home "được tạo từ nhiều đốm nhỏ" — khi bị hố đen hút, mỗi mảnh (từ, nút, ô số, album...)
 * tan ra thành hạt bụi đúng theo hình dạng của nó, các hạt bong ra từ phía gần hố trước, xoáy vòng rồi rơi vào vùng đen.
 *
 * - Lấy mẫu hình dạng (1 lần / mảnh, lúc rảnh): chữ được vẽ lại lên canvas ẩn đúng font → lấy các điểm có mực;
 *   khung / vạch / nền kính / ảnh → các điểm trên viền + rải thưa bên trong.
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
}

export interface Cloud {
  layers: Layer[];
  /** bán kính mảnh (để tính hạt nào gần hố hơn bong trước) */
  radius: number;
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
  }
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
    return { layers, radius };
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
  const color = alphaOf(st.color) < 0.1 ? 'rgba(236,230,255,1)' : st.color;
  const size = Math.max(1.1, step * 0.85);
  for (let py = 0; py < ch; py += step) {
    for (let px = 0; px < cw; px += step) {
      const al = data[(Math.floor(py) * cw + Math.floor(px)) * 4 + 3];
      if (al < 100) continue;
      const x = r.left + (px - 4) * sx;
      const y = r.top + r.height / 2 + (py - (4 + (ch - 8) / 2));
      b.add(color, x - cx, y - cy, al / 255, size);
    }
  }
}

/** Viền / nền / ảnh của 1 phần tử → điểm trên viền + rải bên trong. */
function inkBox(b: Builder, el: HTMLElement, r: DOMRect, cx: number, cy: number): void {
  const st = getComputedStyle(el);
  const bw = parseFloat(st.borderTopWidth) || 0;
  const bc = st.borderTopColor;
  const bg = st.backgroundColor;
  const glass = (st.backdropFilter && st.backdropFilter !== 'none') || el.classList.contains('glass');
  const hasImg = !!el.querySelector('img');
  const W = r.width;
  const H = r.height;
  // vạch mảnh (nền đặc, rất thấp / hẹp)
  if (alphaOf(bg) > 0.05 && (H <= 3 || W <= 3)) {
    for (let x = 0; x < W; x += 2) for (let y = 0; y < Math.max(1, H); y += 2) b.add(bg, r.left + x - cx, r.top + y - cy, 1, 1.4);
    return;
  }
  if (bw > 0 && alphaOf(bc) > 0.02) {
    const col = glass ? 'rgba(196,181,253,1)' : bc;
    const a = glass ? 0.55 : Math.min(1, alphaOf(bc) * 3);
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
  if (hasImg) {
    // ảnh (album): rải đốm trắng / tím thay cho điểm ảnh (ảnh khác domain không đọc được màu)
    for (let x = 3; x < W; x += 7) {
      for (let y = 3; y < H; y += 7) {
        const v = Math.random();
        b.add(v < 0.5 ? 'rgba(236,230,255,1)' : v < 0.8 ? 'rgba(167,139,250,1)' : 'rgba(124,58,237,1)', r.left + x + (Math.random() - 0.5) * 4 - cx, r.top + y + (Math.random() - 0.5) * 4 - cy, 0.35 + 0.45 * Math.random() * (y / H + 0.3), 1.8);
      }
    }
  } else if (glass || alphaOf(bg) > 0.04) {
    const gap = glass ? 16 : 6;
    const col = glass ? 'rgba(167,139,250,1)' : bg;
    const a = glass ? 0.22 : Math.min(1, alphaOf(bg) * 2.5);
    for (let x = gap / 2; x < W; x += gap) for (let y = gap / 2; y < H; y += gap) b.add(col, r.left + x + (Math.random() - 0.5) * gap * 0.6 - cx, r.top + y + (Math.random() - 0.5) * gap * 0.6 - cy, a, 1.4);
  }
}

/**
 * Lấy mẫu hình dạng 1 mảnh ở trạng thái nghỉ (gọi khi mảnh KHÔNG có transform, vd ngay sau khi đo).
 * Toạ độ hạt tính so với tâm khung của mảnh trên màn hình.
 */
export function sampleCloud(el: HTMLElement): Cloud {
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
  s: number;
  seed: Seed;
  hole: Hole;
}

let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let jobs: Job[] = [];
let scheduled = false;
let dirty = false;
let dpr = 1;

function ensureCanvas(): CanvasRenderingContext2D | null {
  if (ctx) return ctx;
  canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  // trên các phần của trang (z 1), dưới thanh menu (z 20)
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:5';
  document.body.appendChild(canvas);
  ctx = canvas.getContext('2d');
  return ctx;
}

/** Xếp 1 mảnh đang tan vào lượt vẽ của khung hình này. s = tiến độ bị hút riêng của mảnh (0..1). rot: độ. */
export function drawDust(cloud: Cloud, cx: number, cy: number, s: number, seed: Seed, hole: Hole, rot = 0): void {
  if (s <= 0 || s >= 1 || !cloud.layers.length) return;
  jobs.push({ cloud, cx, cy, rot: (rot * Math.PI) / 180, s, seed, hole });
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

function flush(): void {
  scheduled = false;
  const c = ensureCanvas();
  if (!c || !canvas) return;
  const W = innerWidth;
  const H = innerHeight;
  const want = Math.min(2, devicePixelRatio || 1);
  if (canvas.width !== Math.round(W * want) || canvas.height !== Math.round(H * want) || dpr !== want) {
    dpr = want;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  dirty = jobs.length > 0;
  for (const j of jobs) drawJob(c, j, W, H);
  c.globalAlpha = 1;
  jobs = [];
}

function drawJob(c: CanvasRenderingContext2D, j: Job, W: number, H: number): void {
  const { cloud, cx, cy, s, seed, hole } = j;
  const cos = Math.cos(j.rot);
  const sin = Math.sin(j.rot);
  // hướng từ mảnh tới hố: hạt nằm phía gần hố bong ra trước
  const dxh = hole.x - cx;
  const dyh = hole.y - cy;
  const dl = Math.hypot(dxh, dyh) || 1;
  const ux = dxh / dl;
  const uy = dyh / dl;
  const R = cloud.radius;
  // lúc mới tan: hình bụi hiện lên đúng chỗ (chữ thật mờ đi cùng lúc)
  const show = smooth(0, 0.1, s);
  for (const L of cloud.layers) {
    c.fillStyle = L.color;
    const sz = L.size;
    for (let i = 0; i < L.n; i++) {
      const ox = L.x[i] * cos - L.y[i] * sin;
      const oy = L.x[i] * sin + L.y[i] * cos;
      const bx = cx + ox;
      const by = cy + oy;
      const toward = (ox * ux + oy * uy) / R; // -1 (xa hố) .. 1 (gần hố)
      const d = 0.06 + 0.3 * (0.5 - 0.5 * toward) + 0.14 * L.r1[i];
      const q = Math.min(1, Math.max(0, (s - d) / (0.94 - d)));
      let x = bx;
      let y = by;
      let a = L.a[i] * show;
      if (q > 0) {
        // mỗi hạt 1 điểm rơi riêng quanh điểm rơi của mảnh, trong vùng đen
        const [tx, ty] = suckTarget(seed, hole, W, H, (L.r2[i] - 0.5) * hole.r * 0.5, (L.r3[i] - 0.5) * hole.r * 0.5);
        const vx = bx - tx;
        const vy = by - ty;
        const r0 = Math.hypot(vx, vy);
        const a0 = Math.atan2(vy, vx);
        const spin = (vy < 0 ? -1 : 1) * (0.7 + 1.3 * L.r2[i]);
        const k = q ** 1.7;
        const rad = r0 * (1 - k);
        const ang = a0 + spin * k;
        // nhiễu loạn nhẹ lúc mới bong ra (bụi tản ra rồi mới cuốn vào)
        const wob = (1 - k) * q * 26 * (L.r3[i] - 0.5);
        x = tx + Math.cos(ang) * rad + Math.cos(a0 + 1.57) * wob;
        y = ty + Math.sin(ang) * rad + Math.sin(a0 + 1.57) * wob;
        a *= 1 - smooth(0.7, 1, q);
        const dh = Math.hypot(x - hole.x, y - hole.y);
        if (dh < hole.r) a *= 0.25 + 0.75 * (dh / hole.r);
      } else {
        // đang chờ bong: lấp lánh nhẹ
        x += (L.r2[i] - 0.5) * 1.2 * s * 10;
        y += (L.r3[i] - 0.5) * 1.2 * s * 10;
      }
      if (a < 0.02 || x < -4 || y < -4 || x > W + 4 || y > H + 4) continue;
      c.globalAlpha = a;
      const z = q > 0 ? sz * (1 - 0.5 * q) : sz;
      c.fillRect(x - z / 2, y - z / 2, z, z);
    }
  }
}
