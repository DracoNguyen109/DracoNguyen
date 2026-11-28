import { Injectable, signal } from '@angular/core';

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Phát hiện bản deploy mới: so sánh tên các file JS/CSS (có mã hash do Angular sinh ra mỗi lần build)
 * của trang đang chạy với index.html mới nhất trên server.
 * Chỉ kiểm tra khi tab đang hiển thị → không tốn tài nguyên, không ảnh hưởng LCP/INP.
 */
@Injectable({ providedIn: 'root' })
export class UpdateService {
  readonly available = signal(false);
  private readonly current = assetSignature(document);
  private checking = false;

  constructor() {
    // Khi chạy "npm start" (không có mã hash) thì không kiểm tra.
    if (!this.current) return;
    setInterval(() => this.check(), CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.check();
    });
  }

  async check(): Promise<void> {
    if (this.available() || this.checking || document.visibilityState !== 'visible') return;
    this.checking = true;
    try {
      const res = await fetch(`/index.html?check=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const latest = assetSignature(new DOMParser().parseFromString(await res.text(), 'text/html'));
      if (latest && latest !== this.current) this.available.set(true);
    } catch {
      // Mất mạng: thử lại lần sau.
    } finally {
      this.checking = false;
    }
  }

  dismiss(): void {
    this.available.set(false);
  }

  reload(): void {
    location.reload();
  }
}

/**
 * Danh sách file JS/CSS có mã hash (vd: main-AQMQHIYP.js) trong 1 trang HTML.
 * Bỏ trùng: index.html có cùng file CSS trong cả <link> lẫn <noscript>, mà trang đang chạy
 * không đọc thẻ trong <noscript> còn DOMParser thì có → nếu không bỏ trùng sẽ luôn báo "có bản mới".
 */
function assetSignature(doc: Document): string {
  const urls = Array.from(doc.querySelectorAll('script[src], link[href]'))
    .map((el) => el.getAttribute('src') ?? el.getAttribute('href') ?? '')
    .filter((url) => /-[A-Z0-9]{8,}\.(js|css)$/i.test(url));
  return [...new Set(urls)].sort().join('|');
}
