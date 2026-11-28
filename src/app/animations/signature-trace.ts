// Dò đường nét của ảnh chữ ký (trắng trên nền trong suốt) để vẽ lại "theo nét bút".
//
//  1. Đọc kênh alpha → ảnh nhị phân.
//  2. Biến đổi khoảng cách → độ dày nét tại mỗi điểm (để chọn bề rộng bút + tâm phóng to).
//  3. Làm mảnh Zhang-Suen → bộ xương 1px nằm giữa nét.
//  4. Dò bộ xương thành các đoạn nối giữa điểm đầu/cuối/giao nhau, bỏ gai nhỏ.
//  5. Nối các đoạn thành nét bút liền mạch (tại giao điểm đi tiếp theo hướng ít gãy nhất),
//     bắt đầu từ điểm đầu nét bên trái nhất → thứ tự gần giống khi ký thật.

export interface TraceStroke {
  d: string; // đường SVG (toạ độ theo kích thước dò)
  length: number;
  width: number; // bề rộng bút đủ phủ kín nét tại đoạn này
  begin?: number; // (tuỳ chọn) thời điểm bắt đầu vẽ nét, giây — dùng cho đường ký soạn sẵn
  dur?: number; // (tuỳ chọn) thời gian vẽ nét, giây
}

export interface SignatureTrace {
  width: number;
  height: number;
  strokes: TraceStroke[];
  zoom: { fx: number; fy: number; thick: number };
}

const OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1],
];

export async function traceSignature(src: string, W = 600): Promise<SignatureTrace | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    await img.decode();
    const H = Math.max(1, Math.round((W * img.naturalHeight) / img.naturalWidth));
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, W, H);
    const alpha = ctx.getImageData(0, 0, W, H).data;

    const N = W * H;
    const bin = new Uint8Array(N);
    for (let i = 0; i < N; i++) bin[i] = alpha[i * 4 + 3] > 100 ? 1 : 0;
    for (let x = 0; x < W; x++) bin[x] = bin[N - W + x] = 0; // viền = 0 cho an toàn
    for (let y = 0; y < H; y++) bin[y * W] = bin[y * W + W - 1] = 0;

    const dist = distanceTransform(bin, W, H);
    const skel = bin.slice();
    thin(skel, W, H);

    const strokes = buildStrokes(skel, dist, W, H);
    return { width: W, height: H, strokes, zoom: zoomPoint(dist, W, H) };
  } catch {
    return null; // ảnh khác domain không đọc được pixel → intro dùng cách hiện dự phòng
  }
}

// ---------------------------------------------------------------------------

function distanceTransform(bin: Uint8Array, W: number, H: number): Float32Array {
  const d = new Float32Array(W * H);
  for (let i = 0; i < d.length; i++) d[i] = bin[i] ? 1e6 : 0;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : d[y * W + x]);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (d[i]) d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.414, at(x + 1, y - 1) + 1.414);
    }
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      if (d[i]) d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.414, at(x - 1, y + 1) + 1.414);
    }
  return d;
}

/** Làm mảnh Zhang-Suen (sửa trực tiếp mảng). */
function thin(img: Uint8Array, W: number, H: number): void {
  const del: number[] = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (let step = 0; step < 2; step++) {
      del.length = 0;
      for (let y = 1; y < H - 1; y++)
        for (let x = 1; x < W - 1; x++) {
          const i = y * W + x;
          if (!img[i]) continue;
          const p2 = img[i - W], p3 = img[i - W + 1], p4 = img[i + 1], p5 = img[i + W + 1];
          const p6 = img[i + W], p7 = img[i + W - 1], p8 = img[i - 1], p9 = img[i - W - 1];
          const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (B < 2 || B > 6) continue;
          const A =
            +(!p2 && !!p3) + +(!p3 && !!p4) + +(!p4 && !!p5) + +(!p5 && !!p6) +
            +(!p6 && !!p7) + +(!p7 && !!p8) + +(!p8 && !!p9) + +(!p9 && !!p2);
          if (A !== 1) continue;
          if (step === 0 ? p2 * p4 * p6 || p4 * p6 * p8 : p2 * p4 * p8 || p2 * p6 * p8) continue;
          del.push(i);
        }
      if (del.length) {
        changed = true;
        for (const i of del) img[i] = 0;
      }
    }
  }
}

interface Edge {
  pts: number[]; // chỉ số pixel
  a: number; // cụm điểm nút ở đầu
  b: number; // cụm điểm nút ở cuối
  len: number;
}

function buildStrokes(skel: Uint8Array, dist: Float32Array, W: number, H: number): TraceStroke[] {
  const N = W * H;
  const xOf = (i: number) => i % W;
  const yOf = (i: number) => (i / W) | 0;
  const neighbors = (i: number) => {
    const out: number[] = [];
    const x = xOf(i), y = yOf(i);
    for (const [dx, dy] of OFFSETS) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H && skel[ny * W + nx]) out.push(ny * W + nx);
    }
    return out;
  };

  // Phân loại: điểm cuối (1 hàng xóm) hoặc giao nhau (≥3 nhánh) = "nút"
  const isNode = new Uint8Array(N);
  const isEnd = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (!skel[i]) continue;
    const x = xOf(i), y = yOf(i);
    if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
    const p = [skel[i - W], skel[i - W + 1], skel[i + 1], skel[i + W + 1], skel[i + W], skel[i + W - 1], skel[i - 1], skel[i - W - 1]];
    const B = p.reduce((s, v) => s + v, 0);
    let A = 0;
    for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) A++;
    if (B === 1) isNode[i] = isEnd[i] = 1;
    else if (A >= 3) isNode[i] = 1;
  }

  // Gom các nút sát nhau thành cụm
  const cluster = new Int32Array(N).fill(-1);
  const clusterX: number[] = [];
  const clusterEnd: boolean[] = [];
  for (let i = 0; i < N; i++) {
    if (!isNode[i] || cluster[i] >= 0) continue;
    const id = clusterX.length;
    const stack = [i];
    cluster[i] = id;
    let sumX = 0, count = 0, end = false;
    while (stack.length) {
      const p = stack.pop()!;
      sumX += xOf(p);
      count++;
      end ||= !!isEnd[p];
      for (const n of neighbors(p)) if (isNode[n] && cluster[n] < 0) (cluster[n] = id), stack.push(n);
    }
    clusterX.push(sumX / count);
    clusterEnd.push(end && count === 1);
  }

  // Dò các đoạn
  const visited = new Uint8Array(N);
  const edges: Edge[] = [];
  const polyLen = (pts: number[]) => {
    let s = 0;
    for (let k = 1; k < pts.length; k++) s += Math.hypot(xOf(pts[k]) - xOf(pts[k - 1]), yOf(pts[k]) - yOf(pts[k - 1]));
    return s;
  };
  const newVirtualNode = (x: number) => (clusterX.push(x), clusterEnd.push(true), clusterX.length - 1);

  const walk = (start: number, first: number, startCluster: number): Edge | null => {
    const pts = [start, first];
    if (!isNode[first]) visited[first] = 1;
    let prev = start, cur = first;
    for (;;) {
      if (isNode[cur] && pts.length > 1 && !(cluster[cur] === startCluster && pts.length <= 2)) {
        return { pts, a: startCluster, b: cluster[cur], len: polyLen(pts) };
      }
      if (isNode[cur] && cluster[cur] === startCluster && pts.length <= 2) return null;
      const dx = xOf(cur) - xOf(prev), dy = yOf(cur) - yOf(prev);
      let best = -1, bestScore = Infinity;
      for (const n of neighbors(cur)) {
        if (n === prev || pts.includes(n)) continue;
        const node = !!isNode[n];
        if (!node && visited[n]) continue;
        const ndx = xOf(n) - xOf(cur), ndy = yOf(n) - yOf(cur);
        let score = -(dx * ndx + dy * ndy) / (Math.hypot(dx, dy) * Math.hypot(ndx, ndy) || 1);
        if (node && (cluster[n] !== startCluster || pts.length > 4)) score -= 5; // ưu tiên dừng ở nút
        if (score < bestScore) (bestScore = score), (best = n);
      }
      if (best < 0) return { pts, a: startCluster, b: newVirtualNode(xOf(cur)), len: polyLen(pts) };
      pts.push(best);
      if (!isNode[best]) visited[best] = 1;
      prev = cur;
      cur = best;
    }
  };

  for (let i = 0; i < N; i++) {
    if (!isNode[i]) continue;
    for (const n of neighbors(i)) {
      if (isNode[n] || visited[n]) continue;
      const e = walk(i, n, cluster[i]);
      if (e) edges.push(e);
    }
  }
  // Vòng kín không có nút (vd: chữ o)
  for (let i = 0; i < N; i++) {
    if (!skel[i] || isNode[i] || visited[i]) continue;
    visited[i] = 1;
    const first = neighbors(i).find((n) => !visited[n] && !isNode[n]);
    if (first === undefined) continue;
    const startNode = newVirtualNode(xOf(i));
    const e = walk(i, first, startNode);
    if (e && e.len > 2) edges.push(e);
  }

  // Bỏ gai nhỏ do làm mảnh tạo ra và mảnh vụn
  let maxDist = 0;
  for (let i = 0; i < N; i++) if (skel[i]) maxDist = Math.max(maxDist, dist[i]);
  const spur = Math.max(3, maxDist * 2.5);
  const kept = edges.filter((e) => {
    if (e.len < 2) return false;
    const endA = clusterEnd[e.a], endB = clusterEnd[e.b];
    return !((endA !== endB) && e.len < spur);
  });

  // Nối các đoạn thành nét bút
  const byNode = new Map<number, number[]>();
  kept.forEach((e, k) => {
    for (const c of [e.a, e.b]) byNode.set(c, [...(byNode.get(c) ?? []), k]);
  });
  const used = new Uint8Array(kept.length);
  const oriented = (k: number, from: number) => (kept[k].a === from ? kept[k].pts : [...kept[k].pts].reverse());
  const dirOf = (pts: number[], fromEnd: boolean) => {
    const n = Math.min(6, pts.length - 1);
    const p0 = fromEnd ? pts[pts.length - 1 - n] : pts[0];
    const p1 = fromEnd ? pts[pts.length - 1] : pts[n];
    return [xOf(p1) - xOf(p0), yOf(p1) - yOf(p0)];
  };
  const freeAt = (c: number) => (byNode.get(c) ?? []).filter((k) => !used[k]);

  const raw: { points: number[]; len: number }[] = [];
  for (;;) {
    // Chọn điểm bắt đầu: đầu nét (chỉ còn 1 đoạn) bên trái nhất; nếu không còn thì nút bên trái nhất
    let start = -1;
    for (const [c, list] of byNode) {
      const free = list.filter((k) => !used[k]).length;
      if (!free) continue;
      const better = start < 0 || (free === 1 && freeAt(start).length !== 1) || ((free === 1) === (freeAt(start).length === 1) && clusterX[c] < clusterX[start]);
      if (better) start = c;
    }
    if (start < 0) break;

    let cur = start;
    let incoming: number[] | null = null;
    const points: number[] = [];
    for (;;) {
      const free = freeAt(cur);
      if (!free.length) break;
      let pick = free[0];
      let bestScore = Infinity;
      for (const k of free) {
        const pts = oriented(k, cur);
        const [dx, dy] = dirOf(pts, false);
        const score = incoming
          ? -(incoming[0] * dx + incoming[1] * dy) / (Math.hypot(...incoming) * Math.hypot(dx, dy) || 1)
          : -dx / (Math.hypot(dx, dy) || 1); // nét đầu tiên: ưu tiên hướng sang phải
        if (score < bestScore) (bestScore = score), (pick = k);
      }
      used[pick] = 1;
      const pts = oriented(pick, cur);
      points.push(...(points.length ? pts.slice(1) : pts));
      incoming = dirOf(pts, true);
      cur = kept[pick].a === cur ? kept[pick].b : kept[pick].a;
    }
    if (points.length < 3) continue;
    raw.push({ points, len: polyLen(points) });
  }

  // Sắp thứ tự như người viết: bắt đầu bằng nét dài bên trái, sau đó luôn chọn nét có
  // đầu gần đầu bút nhất (ưu tiên nét dài) → không còn cảnh nhiều mảnh nhỏ hiện lung tung.
  const ordered: number[][] = [];
  if (raw.length) {
    const maxLen = Math.max(...raw.map((r) => r.len));
    const remaining = [...raw];
    const majors = remaining.filter((r) => r.len >= maxLen * 0.15);
    const first = majors.reduce((a, b) => (xOf(b.points[0]) < xOf(a.points[0]) ? b : a));
    remaining.splice(remaining.indexOf(first), 1);
    ordered.push(first.points);
    let pen = first.points[first.points.length - 1];
    const gap = (a: number, b: number) => Math.hypot(xOf(a) - xOf(b), yOf(a) - yOf(b));
    while (remaining.length) {
      let best = 0, bestScore = Infinity, reverse = false;
      remaining.forEach((r, k) => {
        const bonus = r.len * 0.08;
        const s1 = gap(pen, r.points[0]) - bonus;
        const s2 = gap(pen, r.points[r.points.length - 1]) - bonus;
        if (s1 < bestScore) (bestScore = s1), (best = k), (reverse = false);
        if (s2 < bestScore) (bestScore = s2), (best = k), (reverse = true);
      });
      const [next] = remaining.splice(best, 1);
      const pts = reverse ? [...next.points].reverse() : next.points;
      ordered.push(pts);
      pen = pts[pts.length - 1];
    }
  }

  return ordered.map((points) => {
    const xy = simplify(points.map((p) => [xOf(p) + 0.5, yOf(p) + 0.5] as [number, number]), 0.7);
    let thick = 0;
    for (const p of points) thick = Math.max(thick, dist[p]);
    let length = 0;
    for (let k = 1; k < xy.length; k++) length += Math.hypot(xy[k][0] - xy[k - 1][0], xy[k][1] - xy[k - 1][1]);
    return {
      d: 'M' + xy.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L'),
      length: Math.max(1, length),
      width: thick * 2.6 + 2,
    };
  });
}

/** Ramer–Douglas–Peucker: bớt điểm thừa. */
function simplify(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length < 3) return pts;
  const [ax, ay] = pts[0];
  const [bx, by] = pts[pts.length - 1];
  const len = Math.hypot(bx - ax, by - ay) || 1;
  let maxD = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len;
    if (d > maxD) (maxD = d), (idx = i);
  }
  if (maxD <= eps) return [pts[0], pts[pts.length - 1]];
  return [...simplify(pts.slice(0, idx + 1), eps).slice(0, -1), ...simplify(pts.slice(idx), eps)];
}

/** Điểm nằm trong nét, đủ dày (≥ 60% dày nhất) và gần tâm ảnh nhất → tâm phóng to. */
function zoomPoint(d: Float32Array, W: number, H: number): { fx: number; fy: number; thick: number } {
  let max = 0;
  for (let i = 0; i < d.length; i++) max = Math.max(max, d[i]);
  if (!max) return { fx: 0.5, fy: 0.5, thick: 0.01 };
  let best = 0, bestDist = Infinity;
  for (let i = 0; i < d.length; i++) {
    if (d[i] < max * 0.6) continue;
    const dd = Math.hypot((i % W) / W - 0.5, Math.floor(i / W) / H - 0.5);
    if (dd < bestDist) (best = i), (bestDist = dd);
  }
  return { fx: ((best % W) + 0.5) / W, fy: (Math.floor(best / W) + 0.5) / H, thick: d[best] / W };
}
