import { signal } from '@angular/core';
import { clamp01 } from './orbit';

/**
 * Trang Home dạng SLIDE (máy tính, màn đủ lớn): trang KHÔNG cuộn; mỗi phần (Mở đầu, Giới thiệu, Dự án, Lịch chụp)
 * chiếm trọn 1 màn hình, chỉ chuyển phần bằng nút ˄ / ˅ (components/deck-nav.component.ts).
 *
 * 1 lần chuyển từ phần A sang phần B (t: 0 → 1):
 * 3 bước nối tiếp, KHÔNG chồng lên nhau:
 *  - 0 → EXIT_END: nội dung A bị hút hết vào hố đen (hố đen đứng yên ở góc của A);
 *  - CAM_START → CAM_END: rồi máy quay mới chuyển sang góc của B (nội dung trống);
 *  - ENTER_START → 1: hố đen đã dừng hẳn (chừa thời gian cho độ trễ làm mượt của máy quay) → nội dung B bay vào từ
 *    bên phải (Mở đầu: hiện ra tại chỗ, đồng loạt).
 * Lùi về phần trước cũng vậy.
 */
export const SLIDE_COUNT = 4;
export const EXIT_END = 0.32;
export const CAM_START = 0.32;
export const CAM_END = 0.62;
export const ENTER_START = 0.71;
/** Thời gian 1 lần chuyển phần (giây): hút ~1.6s → máy quay ~1.5s → bay vào ~1.45s. */
export const DECK_DURATION = 5;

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
