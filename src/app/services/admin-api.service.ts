import { Injectable, inject, signal } from '@angular/core';
import { PortfolioData, mergeWithDefaults } from '../data/portfolio.data';
import { PortfolioService } from './portfolio.service';
import { merge3 } from '../shared/merge';

export interface LibraryImage {
  path: string;
  name: string;
  url: string;
  size: number;
  createdAt: string;
}

export interface BucketUsage {
  id: string;
  files: number;
  bytes: number;
}

export interface VercelDeployment {
  id: string;
  url: string;
  createdAt: number;
  state: string;
  target: string;
  branch: string | null;
  message: string | null;
  protected: boolean;
}

/** 1 dòng trong bảng ip_rules: IP bị tự chặn (ban) hoặc IP an toàn (allow). */
export interface IpRule {
  ip: string;
  kind: 'ban' | 'allow';
  reason: string;
  hits: number;
  created_at: string;
  expires_at: string | null;
}

/** 1 ô thống kê: số lượt vào web trong 1 ngày (giờ VN) từ 1 nguồn (bảng visit_stats). */
export interface VisitRow {
  day: string;
  source: string;
  hits: number;
}

export interface ChatConversation {
  id: string;
  created_at: string;
  updated_at: string;
  last_message: string;
  last_role: 'user' | 'model' | 'owner';
  message_count: number;
  unread_admin: number;
  bot_paused: boolean;
  /** Tên khách nhập khi mở chat (trống = khách cũ chưa nhập). */
  name?: string;
  /** Số phiên dễ nhớ (100001, 100002...); chưa chạy lại setup.sql thì chưa có. */
  seq?: number;
}

/** 1 ảnh / video khách gắn cờ (bảng client_flags). */
export interface ClientFlag {
  code: string;
  id: string;
  name: string;
  kind: 'image' | 'video';
  folder: string;
  note: string;
  created_at: string;
}

export interface ChatMessageRow {
  id: number;
  role: 'user' | 'model' | 'owner';
  text: string;
  created_at: string;
}

export interface KeepaliveInfo {
  cronConfigured: boolean;
  schedule: string;
  lastPing: string | null;
  source: string | null;
}

export interface UsageReport {
  keepalive?: KeepaliveInfo;
  supabase: {
    projectRef: string;
    dashboardUrl: string;
    limits: { databaseBytes: number; storageBytes: number };
    databaseBytes?: number;
    tableBytes?: number;
    contentBytes?: number;
    tables?: { schema: string; name: string; bytes: number }[];
    storageBytes?: number;
    buckets?: BucketUsage[];
    error?: string;
  };
  vercel: {
    env: string | null;
    url: string | null;
    region: string | null;
    branch: string | null;
    commitMessage: string | null;
    commitSha: string | null;
    currentDeploymentId: string | null;
    tokenConfigured: boolean;
    dashboardUrl: string;
    deployments?: VercelDeployment[];
    error?: string;
  };
}

const LEGACY_STORAGE_KEY = 'portfolio-admin-pw';
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const KEEP_WEBP_UNDER_BYTES = 500 * 1024;
const MAX_DIMENSION = 1920;
const SVG_SIZE = 512;
const WEBP_QUALITY = 0.85;

/**
 * Gọi các API admin trên Vercel (/api/...). Mật khẩu chỉ được server kiểm tra.
 * Đăng nhập CHỈ giữ trong bộ nhớ của tab: đóng tab, đóng trình duyệt hay tải lại trang là tự đăng xuất.
 */
@Injectable({ providedIn: 'root' })
export class AdminApiService {
  /** Token phiên do server ký (mật khẩu chỉ gửi 1 lần lúc đăng nhập). Chỉ giữ trong bộ nhớ của tab. */
  private token = '';
  private readonly portfolio = inject(PortfolioService);
  readonly loggedIn = signal(false);

  constructor() {
    // Xoá mật khẩu do phiên bản cũ từng lưu trong sessionStorage.
    sessionStorage.removeItem(LEGACY_STORAGE_KEY);
  }

  /** Đăng nhập. Trả về weakPassword = true nếu mật khẩu admin quá ngắn (nên đổi). */
  async login(password: string): Promise<{ weakPassword: boolean }> {
    const res = await this.request<{ token: string; weakPassword?: boolean }>('/api/login', 'POST', undefined, { 'x-admin-password': password });
    // Khách chỉ nhận bản đã bỏ các mục riêng tư (2 file của chatbot) → admin tải lại bản đầy đủ
    // trước khi được sửa, để lúc lưu không ghi đè mất 2 file đó.
    const full = await this.request<{ data: unknown }>('/api/portfolio?full=1', 'GET', undefined, { 'x-admin-token': res.token });
    if (full.data) this.portfolio.set(mergeWithDefaults(full.data));
    this.token = res.token;
    this.loggedIn.set(true);
    // máy này là máy của chủ trang → không đếm vào Thống kê truy cập (shared/visit.ts). Chỉ là cờ, không phải mật khẩu / token.
    try {
      localStorage.setItem('visit-skip', '1');
    } catch {
      /* trình duyệt chặn lưu trữ */
    }
    return { weakPassword: Boolean(res.weakPassword) };
  }

  logout(): void {
    this.token = '';
    this.loggedIn.set(false);
  }

  /**
   * Lưu nội dung. PUT ghi đè TOÀN BỘ trang → tải bản mới nhất trước rồi chỉ đắp phần mình đã đổi (so với `base`) lên đó,
   * để không mất những gì vừa sửa ở app Draco Admin / máy khác. Cả 2 cùng sửa 1 mục → hỏi `pick`.
   * Trả về bản đã lưu; null = người dùng bấm Huỷ, chưa lưu gì.
   */
  async save(
    base: PortfolioData,
    mine: PortfolioData,
    pick: (sections: string[]) => Promise<'mine' | 'theirs' | null>,
  ): Promise<PortfolioData | null> {
    const latest = await this.request<{ data: unknown }>('/api/portfolio?full=1', 'GET');
    const theirs = latest.data ? mergeWithDefaults(latest.data) : base;
    let merged = merge3(base, mine, theirs);
    if (merged.conflicts.length) {
      const choice = await pick(merged.conflicts);
      if (!choice) return null;
      merged = merge3(base, mine, theirs, choice);
    }
    await this.request('/api/portfolio', 'PUT', { data: merged.value });
    return merged.value;
  }

  async listImages(): Promise<LibraryImage[]> {
    const res = await this.request<{ images: LibraryImage[] }>('/api/images', 'GET');
    return res.images;
  }

  /** Mọi ảnh tải lên đều vào Thư viện ảnh. */
  async uploadImage(file: File): Promise<LibraryImage> {
    const payload = await prepareImage(file);
    const res = await this.request<{ image: LibraryImage }>('/api/images', 'POST', payload);
    return res.image;
  }

  /**
   * Ảnh chia sẻ link: vẽ lại ảnh đã chọn thành JPEG 1200 × 630 (phủ kín khung, cắt giữa) rồi gửi lên
   * /api/share-image — Messenger / Zalo không hiện ảnh xem trước dạng WebP. Trả về link JPEG.
   */
  async shareJpeg(src: string): Promise<string> {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    await img.decode();
    const W = 1200;
    const H = 630;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    const k = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    const w = img.naturalWidth * k;
    const h = img.naturalHeight * k;
    ctx.fillStyle = '#05040a';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
    const data = canvas.toDataURL('image/jpeg', 0.86).split(',')[1];
    const res = await this.request<{ url: string }>('/api/share-image', 'POST', { data });
    return res.url;
  }

  async deleteImage(path: string): Promise<void> {
    await this.request(`/api/images?path=${encodeURIComponent(path)}`, 'DELETE');
  }

  getUsage(): Promise<UsageReport> {
    return this.request<UsageReport>('/api/usage', 'GET');
  }

  /** Chạy keep-alive ngay (giống việc Vercel Cron làm mỗi ngày). */
  runKeepalive(): Promise<{ pingedAt: string; ms: number; warning: string | null }> {
    return this.request('/api/keepalive', 'POST');
  }

  // ---------- Lịch sử trò chuyện chatbot ----------
  /** Tổng số tin khách gửi mà admin chưa đọc (hiện trên menu). */
  readonly chatUnread = signal(0);

  async listChats(): Promise<ChatConversation[]> {
    const res = await this.request<{ conversations: ChatConversation[]; unread: number }>('/api/chats', 'GET');
    this.chatUnread.set(res.unread);
    return res.conversations;
  }

  getChat(id: string): Promise<{ messages: ChatMessageRow[]; botPaused: boolean }> {
    return this.request(`/api/chats?id=${encodeURIComponent(id)}`, 'GET');
  }

  replyChat(id: string, text: string): Promise<{ message: ChatMessageRow; botPaused: boolean }> {
    return this.request('/api/chats', 'POST', { id, text });
  }

  async setBotPaused(id: string, botPaused: boolean): Promise<void> {
    await this.request('/api/chats', 'PATCH', { id, botPaused });
  }

  async deleteChat(id: string): Promise<void> {
    await this.request(`/api/chats?id=${encodeURIComponent(id)}`, 'DELETE');
  }

  // ---------- Thống kê nguồn truy cập ----------
  getVisits(days: number): Promise<{ today: string; rows: VisitRow[] }> {
    return this.request(`/api/usage?visits=1&days=${days}`, 'GET');
  }

  // ---------- Chặn IP ----------
  getIpRules(): Promise<{ rules: IpRule[]; myIp: string; banHours: number }> {
    return this.request('/api/usage?ipRules=1', 'GET');
  }

  async ipRuleAction(action: 'unban' | 'unbanAll' | 'allow' | 'disallow', ip = '', note = ''): Promise<void> {
    await this.request('/api/usage?ipRules=1', 'POST', { action, ip, note });
  }

  async deleteDeployment(id: string): Promise<void> {
    await this.request(`/api/usage?deployment=${encodeURIComponent(id)}`, 'DELETE');
  }

  /** Ảnh khách đã gắn cờ trong kho ảnh (theo mã khách). */
  async listFlags(code: string): Promise<ClientFlag[]> {
    const res = await this.request<{ flags: ClientFlag[] }>(`/api/flags?code=${encodeURIComponent(code)}`, 'GET');
    return res.flags ?? [];
  }

  async removeFlags(code: string, ids: string[]): Promise<ClientFlag[]> {
    const res = await this.request<{ flags: ClientFlag[] }>('/api/flags', 'POST', { code, action: 'remove', ids });
    return res.flags ?? [];
  }

  private async request<T = unknown>(url: string, method: string, body?: unknown, auth?: Record<string, string>): Promise<T> {
    const usingSession = !auth;
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', ...(auth ?? { 'x-admin-token': this.token }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new Error('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.');
    }
    if (!res.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Không tìm thấy API. Trang /admin chỉ hoạt động trên Vercel (hoặc khi chạy "npx vercel dev").');
    }
    // Server cấp token mới khi token cũ đã dùng lâu → đang làm việc không bị đăng xuất giữa chừng.
    const renewed = res.headers.get('x-admin-token-renew');
    if (renewed && usingSession && this.token) this.token = renewed;
    const json = await res.json();
    if (res.status === 401 && usingSession) this.logout();
    if (!res.ok) throw new Error(json?.error ?? `Lỗi máy chủ (${res.status}).`);
    return json as T;
  }
}

/** Mọi ảnh đều được chuyển sang WebP ngay trên trình duyệt trước khi tải lên. */
async function prepareImage(file: File): Promise<{ name: string; type: string; data: string }> {
  if (!file.type.startsWith('image/')) throw new Error(`"${file.name}" không phải là ảnh.`);
  const blob = await toWebp(file);
  if (blob.size > MAX_UPLOAD_BYTES) throw new Error(`"${file.name}" quá lớn sau khi nén (tối đa 3MB).`);
  const name = file.name.replace(/\.[^.]+$/, '') + '.webp';
  const data = await blobToBase64(blob);
  return { name, type: 'image/webp', data };
}

async function toWebp(file: File): Promise<Blob> {
  // Ảnh đã là WebP và đủ nhỏ thì giữ nguyên để khỏi giảm chất lượng.
  if (file.type === 'image/webp' && file.size <= KEEP_WEBP_UNDER_BYTES) return file;

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Trình duyệt không đọc được ảnh "${file.name}".`));
      el.src = url;
    });
    const isSvg = file.type === 'image/svg+xml';
    let width = img.naturalWidth || SVG_SIZE;
    let height = img.naturalHeight || SVG_SIZE;
    // SVG (icon) được phóng tới 512px cho nét; ảnh thường thu nhỏ nếu cạnh dài hơn 1920px.
    const target = isSvg ? SVG_SIZE : MAX_DIMENSION;
    const scale = isSvg ? target / Math.max(width, height) : Math.min(1, target / Math.max(width, height));
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')!.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', WEBP_QUALITY));
    if (!blob || blob.type !== 'image/webp') {
      throw new Error('Trình duyệt này không chuyển được ảnh sang WebP. Hãy dùng Chrome, Edge hoặc Firefox.');
    }
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Không đọc được file ảnh.'));
    reader.readAsDataURL(blob);
  });
}
