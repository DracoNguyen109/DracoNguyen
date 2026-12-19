import { ORBIT_QUERY } from './orbit';
/**
 * Máy quay của nền hố đen 3D, dùng chung giữa nền (black-hole.component) và các thẻ "bay quanh quỹ đạo" ở trang Home.
 *
 * - Trang Home gắn 1 "người điều khiển" (setHoleDriver) trả về góc máy mong muốn theo vị trí cuộn
 *   (mở đầu → zoom nửa trên → zoom nửa dưới → bay ra khỏi hố đen).
 * - Trang khác: góc mặc định, xoay chậm quanh hố đen khi cuộn.
 * - tickHoleCam() làm mượt góc máy theo thời gian; gọi nhiều lần trong cùng 1 khung hình vẫn đúng.
 * - holeScreen(): vị trí tâm hố đen trên màn hình (px) + số px của 1 đơn vị → thẻ HTML bám đúng hố đen đang vẽ.
 */
export interface HoleCam {
  /** khoảng cách máy quay tới hố đen (bán kính chân trời = 1) */
  dist: number;
  /** góc nhìn từ trên xuống mặt phẳng vành vật chất (radian) */
  tilt: number;
  /** góc xoay quanh hố đen (radian) */
  yaw: number;
  /** vị trí tâm hố đen trên màn hình, tính theo phần chiều rộng / chiều cao (0..1, có thể ra ngoài) */
  hx: number;
  hy: number;
  /** độ tối phủ lên nền để chữ dễ đọc (0..1) */
  dim: number;
}

export const HOLE_KEYS = ['dist', 'tilt', 'yaw', 'hx', 'hy', 'dim'] as const;

type Driver = () => HoleCam;
let driver: Driver | null = null;
let lastTick = 0;
const cur: HoleCam = { dist: 15, tilt: 0.13, yaw: 0, hx: 0.5, hy: 0.58, dim: 0 };

/** Trang Home gắn người điều khiển góc máy; truyền null khi rời trang. */
export function setHoleDriver(d: Driver | null): void {
  driver = d;
  parked = false; // trang mới nhận điều khiển máy quay
}

/** Bỏ người điều khiển d (chỉ khi nó vẫn đang điều khiển — trang mới có thể đã gắn người khác). */
export function releaseHoleDriver(d: Driver): void {
  if (driver === d) driver = null;
}

/** Góc máy ở các trang không có người điều khiển (Bảng giá, Ảnh của bạn): cuộn thì xoay chậm quanh hố đen. */
function defaultCam(): HoleCam {
  const vh = innerHeight || 1;
  const y = scrollY;
  const s = Math.min(1, y / vh);
  const page = Math.min(1, y / Math.max(1, document.documentElement.scrollHeight - vh));
  return { dist: 15 - 2 * s, tilt: 0.12 + s * 0.14 + page * 0.22, yaw: page * 0.9, hx: 0.5, hy: 0.62, dim: 0.46 };
}

/**
 * CHUYẾN BAY của máy quay giữa 2 trang (vd Home → Ảnh của bạn): chạy liên tục theo thời gian, KHÔNG phụ thuộc trang nào
 * đang mở → lúc đổi trang (trang cũ huỷ, trang mới chưa gắn người điều khiển) máy quay không khựng / giật.
 * Trong lúc bay, chuyến bay được ưu tiên hơn người điều khiển.
 */
let transit: { from: HoleCam; to: HoleCam; t0: number; dur: number } | null = null;
/** Góc máy mong muốn của khung hình trước: chưa có người điều khiển (đang đổi trang) thì giữ nguyên góc này. */
let held: HoleCam | null = null;
/**
 * Chuyến bay vừa xong: máy quay ĐỨNG YÊN ở đích cho tới khi trang mới gắn người điều khiển (setHoleDriver) — trang cũ (đang
 * chờ đổi trang) không được kéo máy quay quay ngược về góc của nó (nếu không: tới nơi → lùi lại → trang mới bay vào lần nữa).
 */
let parked = false;

export function holeTransit(to: HoleCam, seconds: number): void {
  transit = { from: { ...cur }, to: { ...to }, t0: performance.now(), dur: Math.max(1, seconds * 1000) };
}

/**
 * Đặt máy quay NGAY tại góc c (không bay, không làm mượt), huỷ chuyến bay đang chạy.
 * Dùng khi vào lại Home từ trang khác: máy quay đã ở sẵn góc Mở đầu, chỉ chữ hiện lên.
 */
export function snapHoleCam(c: HoleCam): void {
  transit = null;
  parked = false;
  held = { ...c };
  for (const key of HOLE_KEYS) cur[key] = c[key];
  lastTick = 0;
}

/** Đích của chuyến bay đang chạy (null = không bay). */
export function transitTarget(): HoleCam | null {
  return transit ? transit.to : null;
}

/** Cập nhật góc máy (mượt dần về góc mong muốn). instant = nhảy thẳng tới (giảm chuyển động). */
export function tickHoleCam(now = performance.now(), instant = false): HoleCam {
  let target: HoleCam;
  if (transit) {
    const t = (now - transit.t0) / transit.dur;
    target = t >= 1 ? transit.to : mixCam(transit.from, transit.to, t);
    if (t >= 1) {
      transit = null;
      parked = true;
    }
  } else {
    target = driver && !parked ? driver() : (held ?? defaultCam());
  }
  held = target;
  const dt = lastTick ? Math.max(0, Math.min(0.1, (now - lastTick) / 1000)) : 1;
  lastTick = now;
  const k = instant ? 1 : 1 - Math.exp(-dt * 6);
  for (const key of HOLE_KEYS) cur[key] += (target[key] - cur[key]) * k;
  return cur;
}

export function holeCam(): Readonly<HoleCam> {
  return cur;
}

/** Màn hình dọc (điện thoại) phải lùi ống kính để vành vật chất vừa bề ngang. */
export function holeZoom(w: number, h: number): number {
  const aspect = w / Math.max(1, h);
  return aspect < 1.25 ? Math.sqrt(1.25 / aspect) : 1;
}

/** Tâm hố đen trên màn hình (px, gốc trên trái) + số px ứng với 1 đơn vị toạ độ của shader. */
export function holeScreen(w = innerWidth, h = innerHeight, c: HoleCam = cur): { x: number; y: number; unit: number } {
  return { x: c.hx * w, y: c.hy * h, unit: h / holeZoom(w, h) };
}

/** Nội suy giữa các góc máy theo vị trí cuộn (đường cong êm ở 2 đầu). */
export function mixCam(a: HoleCam, b: HoleCam, t: number): HoleCam {
  const e = t * t * (3 - 2 * t);
  const out = { ...a };
  for (const key of HOLE_KEYS) out[key] = a[key] + (b[key] - a[key]) * e;
  return out;
}

/* ---------------- Hố đen hình thành (intro khi mới vào web) ---------------- */

/**
 * Có chạy intro không: mới mở web ở trang Home, máy tính (bố cục slide), không bật giảm chuyển động, không phải khung xem trước của /admin.
 * Quyết định ngay khi tải trang để khung hình đầu của nền đã là "chưa có vành vật chất" (không nháy).
 */
const INTRO_PENDING =
  typeof window !== 'undefined' &&
  location.pathname === '/' &&
  !new URLSearchParams(location.search).has('edit') &&
  window.parent === window &&
  !matchMedia('(prefers-reduced-motion: reduce)').matches &&
  // điện thoại / màn nhỏ: KHÔNG có intro (nền chỉ là ảnh tĩnh, site-layout)
  matchMedia(ORBIT_QUERY).matches;

/** 0 = chưa có vành vật chất (vật chất đang bay vào), 1 = hố đen đầy đủ. Nền đọc giá trị này mỗi khung hình. */
let form = INTRO_PENDING ? 0 : 1;
let ready = false;
const readyCbs: (() => void)[] = [];
let introDone = !INTRO_PENDING;

/** Menu trên cùng hiện CÙNG LÚC với chữ hero trong intro (0 = ẩn, 1 = hiện). Hero cập nhật theo timeline của mình. */
let navShow = INTRO_PENDING ? 0 : 1;
const navCbs = new Set<(v: number) => void>();
export function introNavShow(): number {
  return navShow;
}
export function setIntroNavShow(v: number): void {
  v = v < 0 ? 0 : v > 1 ? 1 : v;
  if (v === navShow) return;
  navShow = v;
  navCbs.forEach((f) => f(v));
}
export function onIntroNav(cb: (v: number) => void): () => void {
  navCbs.add(cb);
  return () => navCbs.delete(cb);
}

export function holeForm(): number {
  return form;
}
export function setHoleForm(v: number): void {
  form = v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Nền báo đã vẽ được khung hình đầu (hoặc không có WebGL) → intro mới bắt đầu. */
export function markHoleReady(): void {
  if (ready) return;
  ready = true;
  readyCbs.splice(0).forEach((f) => f());
}
export function onHoleReady(cb: () => void): void {
  if (ready) cb();
  else readyCbs.push(cb);
}

/** Intro chỉ chạy 1 lần mỗi lần tải trang (quay lại Home từ trang khác thì không chạy lại). */
export function takeIntro(): boolean {
  if (introDone) return false;
  introDone = true;
  return true;
}

/** Intro còn chờ chạy (chưa ai nhận). */
export function introPending(): boolean {
  return !introDone;
}

/**
 * Lớp phủ kín màn hình đang mở (cửa sổ album, ảnh phóng to): hố đen phía sau gần như không thấy → tạm dừng vẽ cho nhẹ máy
 * (đỡ cả việc trình duyệt phải làm mờ lại nền mỗi khung hình). Gọi coverHole(true) khi mở, coverHole(false) khi đóng.
 */
let covers = 0;
export function coverHole(on: boolean): void {
  covers = Math.max(0, covers + (on ? 1 : -1));
}
export function holeCovered(): boolean {
  return covers > 0;
}
