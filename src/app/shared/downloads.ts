// Hàng đợi tải nhiều ảnh dạng ZIP (máy tính), dùng chung cho cả trang web: chạy tiếp khi khách sang trang khác (Home),
// khách bấm tải thêm thì xếp hàng chờ. Khung tiến trình ở góc dưới phải: components/download-panel.component.ts.
// Mỗi file lấy THẲNG từ Google bằng Drive API (khoá trình duyệt `dlKey`, /api/gallery trả về khi đúng mã), ghép zip trong
// trình duyệt (shared/zip.ts). KHÔNG BAO GIỜ đi qua máy chủ Vercel (không tốn băng thông Vercel, theo yêu cầu).
// File nào Google lỗi thì tải riêng bằng link gốc của Drive (khung ẩn), không làm hỏng cả gói.
import { driveFileUrl } from './drive';
import { DlJob, downloadPanelShown, downloadsCollapsed, jobsSig } from './download-state';

export { downloadJobs, downloadPanelShown, downloadsCollapsed } from './download-state';
export type { DlJob, DlStatus } from './download-state';

export interface DlFile {
  id: string;
  name: string;
}

interface Task {
  job: DlJob;
  /** Khoá Drive API cho trình duyệt. */
  key: string;
  files: DlFile[];
  ctrl: AbortController;
}

/** Mỗi zip tối đa ~1.9 GB (zip không có ZIP64) → nhiều hơn thì chia "phần 1, phần 2...". */
const PART_BYTES = 1.9 * 1024 ** 3;
/** Số file tải cùng lúc. */
const PARALLEL = 3;
/** Xong rồi thì tự ẩn khỏi khung sau bấy nhiêu ms. */
const DONE_HIDE_MS = 10_000;


const tasks: Task[] = [];
let running = false;
let seq = 0;

function patch(id: number, p: Partial<DlJob>): void {
  jobsSig.update((list) => list.map((j) => (j.id === id ? { ...j, ...p } : j)));
}

/** Còn lượt nào đang chạy / chờ → hỏi trước khi đóng tab. */
function busy(): boolean {
  return jobsSig().some((j) => j.status === 'queued' || j.status === 'running' || j.status === 'saving');
}
let guard = false;
function watchUnload(): void {
  if (guard || typeof window === 'undefined') return;
  guard = true;
  addEventListener('beforeunload', (e) => {
    if (busy()) e.preventDefault();
  });
}

/** Thêm 1 lượt tải zip vào hàng đợi. */
export function queueZip(opts: { name: string; key: string; files: DlFile[] }): void {
  if (!opts.files.length) return;
  watchUnload();
  const job: DlJob = { id: ++seq, name: opts.name, total: opts.files.length, done: 0, progress: 0, failed: 0, status: 'queued' };
  tasks.push({ job, key: opts.key, files: opts.files, ctrl: new AbortController() });
  jobsSig.update((l) => [...l, job]);
  downloadsCollapsed.set(false);
  downloadPanelShown.set(true);
  void pump();
}

/** Huỷ 1 lượt (đang chờ thì bỏ khỏi hàng, đang chạy thì dừng tải). */
export function cancelDownload(id: number): void {
  const t = tasks.find((x) => x.job.id === id);
  if (t) t.ctrl.abort();
  const i = tasks.findIndex((x) => x.job.id === id);
  if (i >= 0 && jobsSig().find((j) => j.id === id)?.status === 'queued') tasks.splice(i, 1);
  patch(id, { status: 'cancelled' });
  setTimeout(() => dismissDownload(id), 1500);
}

/** Bỏ 1 lượt đã xong / lỗi / huỷ khỏi khung. */
export function dismissDownload(id: number): void {
  jobsSig.update((l) => l.filter((j) => j.id !== id || j.status === 'running' || j.status === 'saving' || j.status === 'queued'));
}

async function pump(): Promise<void> {
  if (running) return;
  running = true;
  try {
    while (tasks.length) {
      const t = tasks.shift()!;
      if (t.ctrl.signal.aborted) continue;
      patch(t.job.id, { status: 'running' });
      try {
        const failed = await runTask(t);
        if (t.ctrl.signal.aborted) continue;
        patch(t.job.id, { status: 'done', progress: 1, failed });
        const id = t.job.id;
        setTimeout(() => dismissDownload(id), DONE_HIDE_MS);
      } catch {
        if (!t.ctrl.signal.aborted) patch(t.job.id, { status: 'error' });
      }
    }
  } finally {
    running = false;
  }
}

async function runTask(t: Task): Promise<number> {
  const { ZipWriter } = await import('./zip');
  const signal = t.ctrl.signal;
  const total = t.files.length;
  const partial = new Map<string, number>(); // file đang tải → phần đã tải (0..1)
  let done = 0;
  let lastPaint = 0;
  const paint = (force = false) => {
    const now = performance.now();
    if (!force && now - lastPaint < 120) return;
    lastPaint = now;
    let sum = done;
    for (const v of partial.values()) sum += v;
    patch(t.job.id, { done, progress: Math.min(0.999, sum / total) });
  };

  let zip = new ZipWriter();
  let part = 1;
  const parts: Blob[] = [];
  const failed: DlFile[] = [];
  let chain: Promise<void> = Promise.resolve(); // ghi vào zip lần lượt (CRC tính bất đồng bộ)

  const store = (f: DlFile, data: Uint8Array) =>
    (chain = chain.then(async () => {
      if (signal.aborted) return;
      if (zip.count && zip.size + data.length > PART_BYTES) {
        parts.push(zip.finish());
        save(parts[parts.length - 1], partName(t.job.name, part++));
        zip = new ZipWriter();
      }
      await zip.add(f.name, data);
    }));

  let next = 0;
  const worker = async () => {
    while (next < t.files.length && !signal.aborted) {
      const f = t.files[next++];
      let data: Uint8Array | null = null;
      const onProgress = (v: number) => {
        partial.set(f.id, v);
        paint();
      };
      // thẳng từ Google, thử 2 lần (lỗi mạng chập chờn); Google lỗi liên tiếp từ đầu (khoá sai...) thì thôi thử → tải riêng
      for (let attempt = 0; attempt < 2 && !data && !signal.aborted && googleFails < GOOGLE_GIVE_UP; attempt++) {
        data = await readBody(fetch(googleUrl(f.id, t.key), { signal }), onProgress).catch((e) => {
          if (!signal.aborted) console.warn('[tải zip] không lấy được', f.name, e);
          return null;
        });
        if (data) googleFails = -Infinity; // Google chạy được → không bao giờ bỏ
        else googleFails++;
      }
      partial.delete(f.id);
      if (signal.aborted) return;
      if (data) await store(f, data);
      else failed.push(f);
      done++;
      paint(true);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, total) }, worker));
  await chain;
  if (signal.aborted) return 0;

  if (zip.count) {
    patch(t.job.id, { status: 'saving' });
    await new Promise((r) => setTimeout(r)); // cho khung kịp hiện "Đang lưu"
    save(zip.finish(), part > 1 ? partName(t.job.name, part) : `${t.job.name}.zip`);
  }
  // file Google không trả được → tải riêng bằng link gốc của Drive (cách nhau 0.7 giây)
  for (const f of failed) {
    if (signal.aborted) break;
    downloadDirect(f.id);
    await new Promise((r) => setTimeout(r, 700));
  }
  return failed.length;
}

/** Google lỗi liên tiếp bấy nhiêu lần (chưa thành công lần nào, vd khoá sai / sai tên miền) → thôi gọi Google trong phiên này. */
const GOOGLE_GIVE_UP = 3;
let googleFails = 0;

/** File gốc qua Drive API v3 (có CORS → trình duyệt đọc được), tải thẳng từ Google. */
function googleUrl(id: string, key: string): string {
  return `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(key)}`;
}

/** Đọc hết nội dung trả về, báo tiến độ (0..1) nếu biết kích thước. */
async function readBody(req: Promise<Response>, onProgress: (v: number) => void): Promise<Uint8Array> {
  const res = await req;
  if (!res.ok || !res.body) {
    // ghi lý do vào Console (F12) để tra lỗi: 403 = khoá sai tên miền / chưa bật Drive API, 404 = file không công khai...
    const detail = await res.text().catch(() => '');
    console.warn('[tải zip] Google trả lỗi', res.status, detail.slice(0, 300));
    throw new Error(String(res.status));
  }
  // Content-Length là cỡ LÚC TRUYỀN (Google có thể nén gzip, trình duyệt tự giải nén → nhận nhiều byte hơn):
  // chỉ dùng để ước tiến độ, KHÔNG dùng để kiểm tra file đủ hay thiếu (lỗi cũ: mọi file bị coi là hỏng → tải riêng hết).
  const size = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    if (size) onProgress(Math.min(1, got / size));
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

function partName(name: string, n: number): string {
  return `${name} (${n}).zip`;
}

/** Lưu Blob thành file (link blob: không huỷ các lượt tải khác như link thường). */
function save(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
}

/**
 * Tải 1 file gốc của Drive qua khung ẩn (iframe): Drive trả "Content-Disposition: attachment" nên trình duyệt tự tải về,
 * đúng tên file gốc. KHÔNG mở link (<a>.click) vì mở link mới sẽ huỷ lượt tải trước.
 */
export function downloadDirect(id: string): void {
  const frame = document.createElement('iframe');
  frame.style.display = 'none';
  frame.src = driveFileUrl(id);
  document.body.appendChild(frame);
  setTimeout(() => frame.remove(), 120_000);
}
