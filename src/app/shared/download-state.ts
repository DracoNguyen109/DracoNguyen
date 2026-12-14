// Trạng thái hàng đợi tải ZIP (rất nhỏ, site-layout đọc để biết có cần hiện khung tiến trình không).
// Logic tải nằm ở shared/downloads.ts (chỉ tải khi khách bấm Tải về) → không làm nặng gói tải ban đầu.
import { signal } from '@angular/core';

export type DlStatus = 'queued' | 'running' | 'saving' | 'done' | 'error' | 'cancelled';

export interface DlJob {
  id: number;
  /** Tên file zip (không có đuôi). */
  name: string;
  total: number;
  /** Số file đã cho vào zip (hoặc đã chuyển sang tải riêng). */
  done: number;
  /** Tiến độ 0..1 (tính cả phần đang tải dở của từng file). */
  progress: number;
  /** Số file không lấy được → đã tải riêng bằng link Drive. */
  failed: number;
  status: DlStatus;
}

export const jobsSig = signal<DlJob[]>([]);
/** Các lượt tải (mới nhất ở cuối). */
export const downloadJobs = jobsSig.asReadonly();
/** Khung tiến trình đang thu nhỏ (chỉ còn hàng tiêu đề). */
export const downloadsCollapsed = signal(false);
/** Khung tiến trình đang gắn trên trang (bật khi có lượt tải mới; khung tự tắt sau khi trượt xuống hết). */
export const downloadPanelShown = signal(false);
