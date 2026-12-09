import { signal } from '@angular/core';
import { clamp01 } from './orbit';

/**
 * Trang Home dạng SLIDE (máy tính, màn đủ lớn): trang KHÔNG cuộn; mỗi phần (Mở đầu, Giới thiệu, Dự án, Bảng giá)
 * chiếm trọn 1 màn hình, chỉ chuyển phần bằng nút ˄ / ˅ (components/deck-nav.component.ts).
 *
 * 1 lần chuyển từ phần A sang phần B (t: 0 → 1): MỌI THỨ DIỄN RA CÙNG LÚC (chồng lên nhau):
 *  - 0 → EXIT_END: nội dung A tan thành luồng sáng, lần lượt từ PHẢI sang TRÁI, xoáy 2–3 vòng quanh hố đen rồi bị hút vào dần;
 *  - CAM_START → CAM_END: máy quay chuyển sang góc của B ngay từ đầu, trong lúc A đang bị hút;
 *  - ENTER_START → 1: nội dung B bay vào từ bên TRÁI (Mở đầu: hiện ra tại chỗ) khi hố đen vẫn đang di chuyển.
 * Lùi về phần trước cũng vậy.
 */
export const SLIDE_COUNT = 4;
/** "Phần" giả khi RỜI trang Home (vd sang Ảnh của bạn): phần đang xem tan như lúc chuyển phần, không phần nào vào. */
export const DECK_LEAVE = -1;
/** Thời gian tan khi rời Home (giây, chạy t 0 → EXIT_END nhanh hơn lúc chuyển phần). */
export const LEAVE_DURATION = 2.4;
export const EXIT_END = 0.8;
export const CAM_START = 0;
export const CAM_END = 0.8;
export const ENTER_START = 0.25;
/** Thời gian 1 lần chuyển phần (giây). */
export const DECK_DURATION = 4.6;

export interface SlideState {
  /** 0..1: đang bay vào / hiện ra */
  enter: number;
  /** 0..1: đang bị hút */
  exit: number;
  /** phần này đang hiện trên màn hình (cần vẽ) */
  on: boolean;
}

const tr = { from: 0, to: 0, t: 1 };
const OFF: SlideState = { enter: 0, exit: 0, on: false };
const REST: SlideState = { enter: 1, exit: 0, on: true };

/** Phần đang xem (hoặc đang chuyển tới). */
export const deckIndex = signal(0);
/** Đang chuyển phần → nút tạm khoá. */
export const deckBusy = signal(false);

let requester: ((i: number) => void) | null = null;

/** Trang Home gắn hàm chuyển phần; null khi rời trang (về trạng thái phần đầu). */
export function setDeckRequester(fn: ((i: number) => void) | null): void {
  requester = fn;
  if (!fn) {
    setDeckTransition(0, 0, 1);
    deckIndex.set(0);
    deckBusy.set(false);
  }
}

/** Chuyển tới phần i (bỏ qua nếu không ở chế độ slide / đang chuyển). Trả về true nếu chế độ slide đang bật. */
export function deckGo(i: number): boolean {
  if (!requester) return false;
  requester(i);
  return true;
}

export function setDeckTransition(from: number, to: number, t: number): void {
  tr.from = from;
  tr.to = to;
  tr.t = t;
}

export function deckTransition(): Readonly<typeof tr> {
  return tr;
}

/** Trạng thái của phần i lúc này. */
export function slideState(i: number): SlideState {
  const { from, to, t } = tr;
  if (from === to || t >= 1) return i === to ? REST : OFF;
  if (i === from) return t < EXIT_END + 0.02 ? { enter: 1, exit: clamp01(t / EXIT_END), on: true } : OFF;
  if (i === to) return t > ENTER_START ? { enter: clamp01((t - ENTER_START) / (1 - ENTER_START)), exit: 0, on: true } : OFF;
  return OFF;
}
