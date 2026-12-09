import { HoleCam, holeCam, holeZoom } from './hole-camera';

/**
 * HỆ TOẠ ĐỘ 3D CHUNG của hố đen và các phần trang Home (máy tính, trang dạng slide).
 *
 * - Hố đen ở gốc toạ độ (bán kính chân trời = 1), đĩa sáng nằm trên mặt phẳng y = 0 và quay theo chiều góc
 *   atan2(z, x) TĂNG (phía trước đĩa chạy từ trái sang phải trên màn hình).
 * - Máy quay: đúng công thức của shader (components/black-hole.component.ts): vị trí ro theo dist / tilt / yaw,
 *   luôn nhìn về gốc toạ độ, tiêu cự 1.05, ảnh dời theo hx / hy (uCenter), phóng theo holeZoom.
 * - Mỗi phần (Mở đầu, Giới thiệu, Dự án, Bảng giá) là 1 TẤM PHẲNG đặt cố định trong không gian (Panel): ở góc máy của
 *   chính phần đó, tấm phẳng trùng khít màn hình; máy quay đi chỗ khác thì tấm phẳng được chiếu theo phối cảnh
 *   (CSS matrix3d) → phần đó "vẫn nằm ở đó", chỉ là màn hình không nhìn vào.
 * - Dây sáng (shared/dust.ts) tính đường bay trong 3D rồi mới chiếu ra màn hình.
 */
export type V3 = [number, number, number];

/* ---------------- Vị trí các phần trong không gian ---------------- */

/** Góc máy của hố đen ở từng phần của trang Home (hx, hy = vị trí tâm hố đen trên màn hình). */
/** Mở đầu: nhìn chính diện, hơi chếch từ trên. */
export const POSE_HERO: HoleCam = { dist: 15, tilt: 0.13, yaw: 0, hx: 0.5, hy: 0.56, dim: 0 };
/** Giới thiệu: lao lại gần, nhìn nửa TRÊN — tâm hố đen ngay dưới mép màn hình. */
export const POSE_ABOUT: HoleCam = { dist: 8.5, tilt: 0.16, yaw: -0.3, hx: 0.5, hy: 1.04, dim: 0.3 };
/** Dự án: lại gần, chúi xuống nửa DƯỚI sát đĩa sáng — tâm hố đen ở mép trên. */
export const POSE_PROJECTS: HoleCam = { dist: 8.5, tilt: 0.42, yaw: -0.9, hx: 0.5, hy: -0.02, dim: 0.46 };
/** Bảng giá: lùi ra XA NHẤT, hố đen thành 1 đốm nhỏ. */
export const POSE_PRICING: HoleCam = { dist: 40, tilt: 0.28, yaw: -1.5, hx: 0.5, hy: 0.32, dim: 0.5 };
/**
 * Góc xoay (yaw) GIẢM DẦN theo thứ tự các phần (0 → −0.3 → −0.9 → −1.5; intro +0.7 → 0): khi đi tới, máy quay xoay
 * theo chiều làm cảnh trôi sang PHẢI → phần mới luôn trôi vào từ bên TRÁI, phần cũ trôi ra bên phải (cùng chiều đĩa sáng).
 * Đĩa đối xứng nên đổi yaw không làm hình hố đen khác đi.
 */
export const SLIDE_POSES = [POSE_HERO, POSE_ABOUT, POSE_PROJECTS, POSE_PRICING];
/**
 * Ảnh của bạn (máy tính): máy quay đi THẲNG vào tâm hố đen — giữ nguyên góc nhìn (tilt, yaw) của góc máy đang có,
 * chỉ lại gần + đưa tâm hố về giữa màn hình; dừng khi quả cầu đen còn chưa phủ kín màn hình (vẫn thấy đĩa sáng quanh).
 */
export const GALLERY_DIST = 10;
export function galleryPose(from: Readonly<HoleCam>): HoleCam {
  return { ...from, dist: GALLERY_DIST, hx: 0.5, hy: 0.5, dim: 0.4 };
}
/**
 * Độ sâu của tấm phẳng mỗi phần, tính từ máy quay lúc nghỉ của phần đó (đơn vị = bán kính chân trời).
 * → khoảng cách tới hố đen: Mở đầu ~10 (chính diện, máy quay bay XUYÊN qua khi sang Giới thiệu);
 *   Giới thiệu ~4.8 (phía trên, gần hố); Dự án ~4.5 (phía dưới, sát mặt phẳng đĩa); Bảng giá ~16 (xa nhất,
 *   máy quay lùi ra xuyên qua nó rồi mới thấy cả phần).
 */
export const SLIDE_DEPTHS = [5, 4, 4.4, 24];

/* Shader còn xoay nhẹ theo chuột (uLook); các phần + dây sáng KHÔNG theo (để chữ không trôi theo chuột). */
/** Tiêu cự của máy quay (shader: 1.05 * ww). */
const FOCAL = 1.05;

export interface Basis {
  ro: V3;
  uu: V3;
  vv: V3;
  ww: V3;
  zoom: number;
  /** uCenter của shader */
  cx: number;
  cy: number;
  W: number;
  H: number;
}

const norm = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Hệ trục máy quay cho 1 góc máy. */
export function camBasis(c: Readonly<HoleCam>, W = innerWidth, H = innerHeight): Basis {
  const { tilt, yaw, dist: d } = c;
  const ro: V3 = [d * Math.sin(yaw) * Math.cos(tilt), d * Math.sin(tilt), -d * Math.cos(yaw) * Math.cos(tilt)];
  const ww = norm([-ro[0], -ro[1], -ro[2]]);
  const uu = norm(cross([0, 1, 0], ww));
  const vv = cross(ww, uu);
  const zoom = holeZoom(W, H);
  return { ro, uu, vv, ww, zoom, cx: ((c.hx - 0.5) * W * zoom) / H, cy: (0.5 - c.hy) * zoom, W, H };
}

/** Máy quay đang vẽ hố đen lúc này (đã làm mượt; bỏ độ xoay nhẹ theo chuột). */
export function liveBasis(): Basis {
  return camBasis(holeCam());
}

/** Chiếu điểm 3D ra màn hình: out = [x px, y px, độ sâu z theo máy quay]. z ≤ 0 = ở sau máy quay. */
export function project(b: Basis, p: V3, out: Float32Array | number[] = [0, 0, 0]): Float32Array | number[] {
  const dx = p[0] - b.ro[0];
  const dy = p[1] - b.ro[1];
  const dz = p[2] - b.ro[2];
  const x = dx * b.uu[0] + dy * b.uu[1] + dz * b.uu[2];
  const y = dx * b.vv[0] + dy * b.vv[1] + dz * b.vv[2];
  const z = dx * b.ww[0] + dy * b.ww[1] + dz * b.ww[2];
  const iz = z > 1e-4 ? 1 / z : 1e4;
  const ux = (FOCAL * x) * iz;
  const uy = (FOCAL * y) * iz;
  out[0] = ((ux + b.cx) / b.zoom) * b.H + b.W / 2;
  out[1] = b.H / 2 - ((uy + b.cy) / b.zoom) * b.H;
  out[2] = z;
  return out;
}

/** Ngược lại: điểm trên màn hình (px) ở độ sâu z → điểm 3D. */
export function unproject(b: Basis, sx: number, sy: number, z: number): V3 {
  const ux = ((sx - b.W / 2) / b.H) * b.zoom - b.cx;
  const uy = ((b.H / 2 - sy) / b.H) * b.zoom - b.cy;
  const x = (ux * z) / FOCAL;
  const y = (uy * z) / FOCAL;
  return [
    b.ro[0] + x * b.uu[0] + y * b.vv[0] + z * b.ww[0],
    b.ro[1] + x * b.uu[1] + y * b.vv[1] + z * b.ww[1],
    b.ro[2] + x * b.uu[2] + y * b.vv[2] + z * b.ww[2],
  ];
}

/** Biến đổi phối cảnh (CSS matrix3d) đưa hình chữ nhật (0,0)-(W,H) về 4 điểm p0 (trên trái), p1 (trên phải), p2 (dưới phải), p3 (dưới trái). */
export function quadMatrix(W: number, H: number, p: number[][]): string {
  const [x0, y0] = p[0];
  const [x1, y1] = p[1];
  const [x2, y2] = p[2];
  const [x3, y3] = p[3];
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const dy3 = y0 - y1 + y2 - y3;
  let a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number;
  if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) {
    a = x1 - x0; b = x2 - x1; c = x0; d = y1 - y0; e = y2 - y1; f = y0; g = 0; h = 0;
  } else {
    const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
    g = (dx3 * dy2 - dx2 * dy3) / det;
    h = (dx1 * dy3 - dx3 * dy1) / det;
    a = x1 - x0 + g * x1; b = x3 - x0 + h * x3; c = x0;
    d = y1 - y0 + g * y1; e = y3 - y0 + h * y3; f = y0;
  }
  a /= W; d /= W; g /= W;
  b /= H; e /= H; h /= H;
  const n = (v: number) => (Math.abs(v) < 1e-12 ? '0' : v.toPrecision(8));
  return `matrix3d(${n(a)},${n(d)},0,${n(g)},${n(b)},${n(e)},0,${n(h)},0,0,1,0,${n(c)},${n(f)},0,1)`;
}

/** Vị trí của 1 phần trong không gian, dùng cho dây sáng: góc máy lúc nghỉ của phần + độ sâu tấm phẳng. */
export interface SpaceRef {
  b: Basis;
  depth: number;
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * 1 phần của trang = 1 tấm phẳng cố định trong không gian, phủ đúng khung nhìn của góc máy `pose` ở độ sâu `depth`.
 * update() mỗi khung hình: chiếu 4 góc tấm phẳng bằng máy quay hiện tại → đặt transform cho phần tử (gốc toạ độ của
 * phần tử = góc trên trái màn hình, vd lớp position: fixed; inset: 0). `extra` = transform riêng của phần tử (nếu có).
 */
export class Panel {
  private extra = '';
  private css = '';
  /** độ rõ theo khoảng cách tới máy quay (tấm phẳng sát / sau máy quay thì mờ / ẩn) */
  near = 1;
  /** tấm phẳng (một phần) đã ra sau máy quay */
  behind = false;

  constructor(
    private readonly el: HTMLElement,
    private readonly pose: () => HoleCam,
    readonly depth: number,
  ) {
    el.style.transformOrigin = '0 0';
  }

  /** Góc máy lúc nghỉ của phần này (để đổi vị trí màn hình lúc nghỉ ↔ điểm 3D). */
  rest(): SpaceRef {
    return { b: camBasis(this.pose()), depth: this.depth };
  }

  update(extra = ''): void {
    this.extra = extra;
    const W = innerWidth;
    const H = innerHeight;
    const b0 = camBasis(this.pose(), W, H);
    const bc = liveBasis();
    const pts: number[][] = [];
    let zmin = Infinity;
    let moved = 0;
    for (const [sx, sy] of [[0, 0], [W, 0], [W, H], [0, H]]) {
      const p = project(bc, unproject(b0, sx, sy, this.depth));
      zmin = Math.min(zmin, p[2]);
      moved = Math.max(moved, Math.abs(p[0] - sx), Math.abs(p[1] - sy));
      pts.push([p[0], p[1]]);
    }
    this.behind = zmin < 0.15;
    // tấm phẳng sâu (Bảng giá) mờ dần trong 1 khoảng dài hơn khi lại sát máy quay
    this.near = this.behind ? 0 : smooth(0.15, Math.min(4, this.depth * 0.4), zmin);
    this.css = moved < 0.25 || this.behind ? '' : quadMatrix(W, H, pts);
    this.apply();
  }

  private apply(): void {
    const t = (this.css + ' ' + this.extra).trim();
    if (this.el.style.transform !== t) this.el.style.transform = t;
  }

  /** Chạy fn khi phần tử ở đúng vị trí lúc nghỉ (đo / lấy mẫu hình dạng), rồi trả lại transform phối cảnh. */
  withRest<T>(fn: () => T): T {
    const prev = this.el.style.transform;
    this.el.style.transform = this.extra;
    try {
      return fn();
    } finally {
      this.el.style.transform = prev;
    }
  }

  /** Bỏ phối cảnh (chuyển sang bố cục xếp chồng / huỷ). */
  reset(): void {
    this.css = '';
    this.extra = '';
    this.el.style.transform = '';
    this.near = 1;
    this.behind = false;
  }
}

/** Tấm phẳng của phần thứ i (0 Mở đầu, 1 Giới thiệu, 2 Dự án, 3 Bảng giá). */
export function slidePanel(el: HTMLElement, i: number): Panel {
  return new Panel(el, () => SLIDE_POSES[i], SLIDE_DEPTHS[i]);
}
