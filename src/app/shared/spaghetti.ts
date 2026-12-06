import { holeCam, holeScreen } from './hole-camera';
import { clamp01 } from './orbit';
import type { Panel } from './space';
import { Cloud, DustOpts, assembleActive, assembleShow, drawAssemble, drawDust, dustActive, dustKeep, dustTick, sampleCloud } from './dust';

/**
 * Hiệu ứng "mì ống" (spaghettification): rời phần thì bị hố đen hút vào (suck), vào phần thì bay vào từ bên phải (arrive);
 * riêng phần Mở đầu hiện ra tại chỗ, đồng loạt (appear). vanish() (chỉ mờ dần) còn giữ nhưng không dùng.
 *
 * - Mỗi TỪ (tách bằng GSAP SplitText), mỗi nút / ô số / nền thẻ là 1 "mảnh" độc lập,
 *   có bộ số ngẫu nhiên riêng: lúc bắt đầu, độ xoáy, độ kéo dài, điểm rơi trong vùng đen.
 * - Bị hút: hố đen đứng yên; mảnh vòng sang TRÁI rồi xoáy vào 1 điểm trong phần vùng đen đang thấy trên màn hình,
 *   bị kéo dài theo hướng rơi và ép mỏng (lực thuỷ triều), nhỏ dần rồi mất hẳn. Mảnh gần hố bị hút trước.
 * - Xuất hiện: bay vào từ ngoài mép phải theo đường cong, hơi kéo dài lúc bay nhanh rồi về đúng hình dạng.
 * - Đang bay (vào hay bị hút) thì mờ + nhoè; chỉ rõ nét khi đã nằm đúng chỗ.
 * - Chỉ dùng transform + opacity (không gây CLS). Trạng thái nghỉ thì xoá transform → chữ sắc nét, chọn/copy bình thường.
 *
 * Đánh dấu trong template: data-suck="chars" (tách thành từng từ) hoặc data-suck="whole" (cả phần tử là 1 mảnh).
 * Thêm data-suck-late để mảnh bị hút sau cùng (vd: nền thẻ).
 */

type SplitTextCtor = typeof import('gsap/SplitText').SplitText;

export interface Hole {
  x: number;
  y: number;
  /** bán kính vùng đen trên màn hình (px) */
  r: number;
}

/** Vị trí + bán kính vùng đen của hố đen lúc này (cùng công thức với shader: tiêu cự 1.05, bóng tối b = 2.6). */
export function holeNow(): Hole {
  const c = holeCam();
  const s = holeScreen();
  const d = Math.max(3, c.dist);
  return { x: s.x, y: s.y, r: (s.unit * 1.05 * 2.6) / Math.sqrt(d * d - 6.76) };
}

export interface Seed {
  r1: number;
  r2: number;
  r3: number;
  r4: number;
  r5: number;
  late: boolean;
}

export function makeSeed(late = false): Seed {
  return { r1: Math.random(), r2: Math.random(), r3: Math.random(), r4: Math.random(), r5: Math.random(), late };
}

/** Biến dạng của 1 mảnh so với chỗ nghỉ: dời (dx, dy), kéo dài a / ép b theo hướng phi (độ), xoắn twist (độ). */
export interface Warp {
  dx: number;
  dy: number;
  phi: number;
  a: number;
  b: number;
  twist: number;
  op: number;
  /** độ nhoè (px) — mảnh nhỏ đang bay */
  blur: number;
}

const REST: Warp = { dx: 0, dy: 0, phi: 0, a: 1, b: 1, twist: 0, op: 1, blur: 0 };
const DEG = 180 / Math.PI;

/**
 * Bị hút: exit 0 → 1 (tiến độ cuộn của pha biến mất). bx, by = tâm mảnh lúc nghỉ trên màn hình.
 * size = cạnh lớn của mảnh (px): mảnh lớn (nền thẻ, album) kéo dài ít hơn và co nhỏ nhanh hơn để không vắt ngang màn hình.
 */
/** Tiến độ bị hút riêng của 1 mảnh (0..1) theo tiến độ chung exit: mảnh gần hố bắt đầu trước, mỗi mảnh 1 nhịp. */
export function suckProgress(bx: number, by: number, exit: number, sd: Seed, hole: Hole, W: number, H: number): number {
  const near = clamp01(Math.hypot(bx - hole.x, by - hole.y) / Math.max(W, H));
  const delay = sd.late ? 0.5 + 0.1 * sd.r1 : 0.34 * near + 0.24 * sd.r1;
  const len = Math.max(0.12, Math.min(0.32 + 0.22 * sd.r2, 1 - delay));
  return clamp01((exit - delay) / len);
}

/** Điểm rơi ngẫu nhiên (theo seed) trong PHẦN VÙNG ĐEN ĐANG THẤY trên màn hình (tâm hố có thể nằm ngoài mép). */
export function suckTarget(sd: Seed, hole: Hole, W: number, H: number, jx = 0, jy = 0): [number, number] {
  const ta = sd.r3 * Math.PI * 2;
  let tx = Math.min(W - 30, Math.max(30, hole.x + Math.cos(ta) * hole.r * 0.5 * sd.r4 + jx));
  let ty = Math.min(H - 30, Math.max(30, hole.y + Math.sin(ta) * hole.r * 0.5 * sd.r4 + jy));
  const ox = tx - hole.x;
  const oy = ty - hole.y;
  const ol = Math.hypot(ox, oy);
  if (ol > hole.r * 0.82) {
    tx = hole.x + (ox / ol) * hole.r * 0.82;
    ty = hole.y + (oy / ol) * hole.r * 0.82;
  }
  return [tx, ty];
}

export function suck(bx: number, by: number, exit: number, sd: Seed, hole: Hole, W: number, H: number, size = 20): Warp {
  const s = suckProgress(bx, by, exit, sd, hole, W, H);
  if (s <= 0) return REST;
  const [tx, ty] = suckTarget(sd, hole, W, H);
  // xoáy quanh điểm rơi; chiều xoáy chọn sao cho mảnh vòng sang TRÁI trước rồi mới rơi vào
  const vx = bx - tx;
  const vy = by - ty;
  const r0 = Math.hypot(vx, vy);
  const a0 = Math.atan2(vy, vx);
  const spin = (vy < 0 ? -1 : 1) * (0.5 + 1.2 * sd.r5);
  const at = (q: number): [number, number] => {
    const k = q ** 1.8; // càng gần càng rơi nhanh
    const rad = r0 * (1 - k);
    const ang = a0 + spin * k;
    return [tx + Math.cos(ang) * rad, ty + Math.sin(ang) * rad];
  };
  const [x, y] = at(s);
  const [x2, y2] = s < 0.98 ? at(s + 0.02) : at(s);
  const [x0, y0] = s < 0.98 ? [x, y] : at(s - 0.02);
  const k = s ** 1.6;
  // lực thuỷ triều: kéo dài theo hướng rơi, ép mỏng chiều ngang, nhỏ dần khi qua chân trời sự kiện
  const big = Math.min(1, 160 / Math.max(40, size));
  const g = 1 - 0.92 * k ** (0.6 + 0.8 * big);
  const stretch = 1 + (3 + 7 * sd.r2) * k * big;
  const squeeze = 1 / (1 + 2.6 * k);
  const d = Math.hypot(x - hole.x, y - hole.y);
  // vừa bị kéo đi là mờ hẳn xuống, rồi tắt dần khi rơi vào vùng đen
  let op = (1 - smooth(0.7, 1, s)) * (1 - 0.6 * smooth(0, 0.18, s)) * (1 - 0.6 * k * (1 - big));
  if (d < hole.r) op *= 0.3 + 0.7 * (d / hole.r);
  return {
    dx: x - bx,
    dy: y - by,
    phi: Math.atan2(y2 - y0, x2 - x0) * DEG,
    a: stretch * g,
    b: squeeze * g,
    twist: (sd.r1 - 0.5) * 120 * k,
    op,
    blur: big < 1 ? 0 : 5 * smooth(0, 0.25, s),
  };
}

/** Xuất hiện: enter 0 → 1. Bay vào từ ngoài mép phải theo đường cong (mỗi mảnh 1 đường, 1 nhịp riêng). */
export function arrive(bx: number, by: number, enter: number, sd: Seed, W: number, H: number): Warp {
  const delay = sd.late ? 0.05 * sd.r1 : 0.12 + 0.3 * sd.r2 + 0.08 * clamp01(bx / W);
  const len = Math.max(0.15, Math.min(0.5 + 0.1 * sd.r5, 1 - delay));
  const e = clamp01((enter - delay) / len);
  if (e >= 1) return REST;
  const q = 1 - (1 - e) ** 3;
  const sx = W + 80 + sd.r3 * W * 0.5 - bx;
  const sy = (sd.r4 - 0.5) * H * 0.7;
  const cx = sx * 0.4;
  const cy = sy * 0.2 - (sd.r1 - 0.5) * 280;
  const bez = (t: number): [number, number] => {
    const u = 1 - t;
    return [u * u * sx + 2 * u * t * cx, u * u * sy + 2 * u * t * cy];
  };
  const [dx, dy] = bez(q);
  const [dx2, dy2] = bez(Math.min(1, q + 0.02));
  const k = 1 - q;
  // mờ + nhoè suốt lúc bay, chỉ rõ nét khi đã về đúng chỗ
  const land = smooth(0.82, 1, e);
  return {
    dx,
    dy,
    phi: Math.atan2(dy2 - dy, dx2 - dx) * DEG || 180,
    a: 1 + 2.4 * k * k,
    b: 1 / (1 + 0.9 * k),
    twist: (sd.r1 - 0.5) * 80 * k,
    op: clamp01(e * 3) * (0.35 + 0.65 * land),
    blur: 5 * (1 - land),
  };
}

/**
 * Hiện ra tại chỗ (chỉ phần Mở đầu): enter 0 → 1. MỌI mảnh hiện ĐỒNG LOẠT (cùng 1 nhịp, không lần lượt từng từ):
 * từ mờ nhoè → rõ nét. Không về hẳn 0 (giữ 1% độ đậm: mắt không thấy) để chữ lớn đầu trang vẫn được tính là đã vẽ (LCP).
 */
export function appear(enter: number, _sd?: Seed): Warp {
  const e = clamp01(enter);
  if (e >= 1) return REST;
  const k = (1 - e) ** 3;
  const sc = 1 + 0.03 * k;
  return { dx: 0, dy: 0, phi: 0, a: sc, b: sc, twist: 0, op: 0.01 + 0.99 * smooth(0, 0.8, e), blur: 12 * k };
}

/**
 * Biến mất (mọi phần): exit 0 → 1. MỜ DẦN tại chỗ, đồng loạt — KHÔNG còn bị hút vào hố đen (theo yêu cầu).
 * Nhoè dần rồi tắt hẳn.
 */
export function vanish(exit: number): Warp {
  const e = clamp01(exit / 0.85);
  if (e <= 0) return REST;
  const k = smooth(0, 1, e);
  return { dx: 0, dy: 0, phi: 0, a: 1, b: 1, twist: 0, op: 1 - k, blur: 9 * k }; // không phóng to: các từ không dính vào nhau
}

/** Ghi biến dạng lên 1 mảnh (transform + opacity + nhoè). Nhoè chỉ đặt cho mảnh nhỏ (mảnh lớn nhoè rất nặng). */
export function applyWarp(el: HTMLElement, w: Warp, css: string, hidden = false): void {
  const st = el.style;
  st.transform = css;
  st.opacity = w.op.toFixed(3);
  st.filter = w.blur > 0.3 ? `blur(${w.blur.toFixed(1)}px)` : '';
  st.visibility = hidden || w.op < 0.01 ? 'hidden' : '';
}

/** Chuỗi transform cho 1 mảnh (thêm dời sẵn base nếu mảnh được đặt bằng transform, vd album trên quỹ đạo). */
export function warpCss(w: Warp, baseX = 0, baseY = 0, baseRot = 0): string {
  const x = (baseX + w.dx).toFixed(1);
  const y = (baseY + w.dy).toFixed(1);
  if (w.a === 1 && w.b === 1 && w.twist === 0) return `translate3d(${x}px, ${y}px, 0) rotate(${baseRot.toFixed(2)}deg)`;
  const p = w.phi.toFixed(1);
  return `translate3d(${x}px, ${y}px, 0) rotate(${p}deg) scale(${w.a.toFixed(3)}, ${w.b.toFixed(3)}) rotate(${(w.twist - w.phi + baseRot).toFixed(1)}deg)`;
}

/** Bị hút dạng BỤI: mảnh thật mờ đi tại chỗ trong lúc hình hạt bụi của nó hiện lên rồi tan vào hố. s = suckProgress. */
export function dissolve(s: number): Warp {
  if (s <= 0) return REST;
  return { dx: 0, dy: 0, phi: 0, a: 1, b: 1, twist: 0, op: 1 - smooth(0, 0.12, s), blur: 0 };
}

export function isRest(w: Warp): boolean {
  return w === REST;
}

function smooth(a: number, b: number, v: number): number {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

interface Piece {
  el: HTMLElement;
  ox: number;
  oy: number;
  size: number;
  /** nửa bề ngang mảnh (px) */
  hw: number;
  seed: Seed;
  /** hình dạng mảnh dưới dạng hạt bụi (lấy mẫu lần đầu bị hút) */
  cloud?: Cloud;
}

/**
 * Các mảnh bên trong 1 khối (root). Vị trí mảnh lúc nghỉ = góc trên trái của root trên màn hình + độ lệch đo sẵn.
 * root chỉ được dời (translate), không xoay / phóng to, để độ lệch luôn đúng.
 */
export class Swallow {
  private pieces: Piece[] = [];
  private splits: { revert(): unknown }[] = [];
  private moving = false;
  private dirty = true;
  private count = -1;
  /** kiểu bị hút của phần này (số vòng quanh hố, bắt đầu từ ngoài đĩa…) — mặc định tự tính theo khoảng cách */
  dust: DustOpts = { extra: -1, outside: true };
  /**
   * Tấm phẳng trong không gian 3D chung chứa khối này (shared/space.ts). Có thì: đo / lấy mẫu hình dạng ở vị trí NGHỈ
   * của phần (bỏ phối cảnh tạm thời), toạ độ truyền vào frame() là vị trí lúc nghỉ, dây sáng bay trong 3D.
   */
  space?: Panel;

  constructor(
    private readonly root: HTMLElement,
    private readonly SplitText: SplitTextCtor,
  ) {}

  /** Mảnh đang bị biến dạng (chưa về trạng thái nghỉ). */
  get busy(): boolean {
    return this.moving;
  }

  /** Kích thước trang đổi → đo lại độ lệch ở khung hình kế tiếp. */
  invalidate(): void {
    this.dirty = true;
    for (const p of this.pieces) p.cloud = undefined;
  }

  private prepare(): void {
    this.splits.forEach((s) => s.revert());
    this.splits = [];
    this.pieces = [];
    const marked = Array.from(this.root.querySelectorAll<HTMLElement>('[data-suck]'));
    this.count = marked.length;
    for (const el of marked) {
      const late = el.hasAttribute('data-suck-late');
      if (el.dataset['suck'] === 'chars') {
        const split = new this.SplitText(el, { type: 'words' });
        this.splits.push(split);
        for (const c of split.words as HTMLElement[]) this.pieces.push({ el: c, ox: 0, oy: 0, size: 20, hw: 10, seed: makeSeed(late) });
      } else {
        this.pieces.push({ el, ox: 0, oy: 0, size: 20, hw: 10, seed: makeSeed(late) });
      }
    }
    this.dirty = true;
  }

  /** Đo độ lệch tâm từng mảnh so với góc trên trái root (xoá transform trước khi đo; cùng khung hình nên không nháy). */
  private measure(): void {
    if (this.space) return this.space.withRest(() => this.measureNow());
    this.measureNow();
  }

  private measureNow(): void {
    for (const p of this.pieces) p.el.style.transform = '';
    const rr = this.root.getBoundingClientRect();
    for (const p of this.pieces) {
      const r = p.el.getBoundingClientRect();
      p.ox = r.left - rr.left + r.width / 2;
      p.oy = r.top - rr.top + r.height / 2;
      p.size = Math.max(r.width, r.height);
      p.hw = r.width / 2;
    }
    this.dirty = false;
  }

  /**
   * Vẽ 1 khung hình. rootX/rootY: góc trên trái root trên màn hình (lúc nghỉ). enter / exit: 0..1.
   * enter = 1 và exit = 0 → trạng thái nghỉ: xoá hết biến dạng (1 lần).
   * Rời phần: bị hút vào vùng đen (suck). Vào phần: mode 'fly' = bay vào từ bên phải (arrive), 'appear' = hiện ra tại chỗ, đồng loạt.
   */
  frame(rootX: number, rootY: number, enter: number, exit: number, hole: Hole, W: number, H: number, mode: 'fly' | 'appear' = 'fly'): void {
    dustTick();
    if (enter >= 1 && exit <= 0) {
      if (this.moving) this.clear();
      return;
    }
    // nội dung bị Angular vẽ lại (vd đang sửa ở /admin) → tách từ lại
    if (!this.pieces.length || this.pieces.some((p) => !p.el.isConnected) || this.root.querySelectorAll('[data-suck]').length !== this.count) this.prepare();
    if (this.dirty || !this.moving) this.measure();
    this.moving = true;
    const sp = this.space;
    const opt: DustOpts = sp ? { ...this.dust, space: sp.rest() } : this.dust;
    const sample = (el: HTMLElement) => (sp ? sp.withRest(() => sampleCloud(el)) : sampleCloud(el));
    for (const p of this.pieces) {
      const bx = rootX + p.ox;
      const by = rootY + p.oy;
      let w: Warp;
      const left = bx - p.hw;
      const right = bx + p.hw;
      if (exit > 0) {
        // tan thành dây sáng, lần lượt từ phải sang trái; mảnh thật tắt khi hình bụi đã thế chỗ (shared/dust.ts)
        if (dustActive(left, right, exit, W)) {
          p.cloud ??= sample(p.el);
          drawDust(p.cloud, bx, by, exit, p.seed, hole, 0, opt);
        }
        w = { ...REST, op: dustKeep(left, right, exit, W) };
      } else if (mode === 'appear') {
        w = appear(enter);
      } else {
        // xuất hiện: dây sáng bay vào từ TRÁI ghép thành hình (phải trước), rồi mảnh thật hiện thế chỗ
        if (assembleActive(left, right, enter, W)) {
          p.cloud ??= sample(p.el);
          drawAssemble(p.cloud, bx, by, enter, p.seed, 0, opt);
        }
        const op = assembleShow(left, right, enter, W);
        w = op >= 1 ? REST : { ...REST, op };
      }
      const st = p.el.style;
      if (w === REST) {
        if (st.transform) {
          st.transform = '';
          st.opacity = '';
          st.filter = '';
          st.visibility = '';
        }
        continue;
      }
      if (p.size > 160 && w.blur) w = { ...w, blur: 0 }; // mảnh lớn (nền kính, khung lịch): không nhoè (nặng + hỏng kính mờ)
      applyWarp(p.el, w, warpCss(w));
    }
  }

  clear(): void {
    for (const p of this.pieces) {
      p.el.style.transform = '';
      p.el.style.filter = '';
      p.el.style.opacity = '';
      p.el.style.visibility = '';
    }
    this.moving = false;
  }

  /** Gộp các từ lại như cũ (khi huỷ component / chuyển sang bố cục xếp chồng). */
  destroy(): void {
    this.clear();
    this.splits.forEach((s) => s.revert());
    this.splits = [];
    this.pieces = [];
    this.count = -1;
  }
}
