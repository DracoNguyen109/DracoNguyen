import { Injectable, signal } from '@angular/core';
import { DEFAULT_DATA, PortfolioData, mergeWithDefaults } from '../data/portfolio.data';

/** Nguồn dữ liệu duy nhất cho mọi nội dung hiển thị trên trang. */
@Injectable({ providedIn: 'root' })
export class PortfolioService {
  private readonly _data = signal<PortfolioData>(structuredClone(DEFAULT_DATA));
  readonly data = this._data.asReadonly();
  readonly loaded = signal(false);

  constructor() {
    this.load();
  }

  async load(): Promise<void> {
    try {
      const res = await fetch('/api/portfolio', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
        const body = await res.json();
        if (body?.data) this._data.set(mergeWithDefaults(body.data));
      }
    } catch {
      // Không có API (chạy npm start trên máy) hoặc lỗi mạng: dùng dữ liệu mặc định.
    } finally {
      this.loaded.set(true);
    }
  }

  set(data: PortfolioData): void {
    this._data.set(structuredClone(data));
  }
}
