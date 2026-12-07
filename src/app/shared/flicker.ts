import { loadGsap, prefersReducedMotion } from '../animations/motion';

/**
 * Ánh sáng NHẤP NHÁY kiểu đèn neon cho mọi nút trang khách (đã bỏ viền viên nang): GSAP đặt biến `--flick` (0–1) lên
 * <html> theo TỪNG ĐỢT ngắn (2–4 lần chớp, mỗi 2–5.5 giây) — không chạy mỗi khung hình nên gần như không tốn máy.
 * CSS dùng qua `--neon` (styles.css: text-shadow của nút, "Khám phá", "Đặt lịch ngay", tab / nút loại đang chọn).
 * Trả về hàm dừng. Giảm chuyển động: không chớp (luôn sáng).
 */
export function startFlicker(): () => void {
  if (prefersReducedMotion()) return () => {};
  const root = document.documentElement;
  let stopped = false;
  let current: { kill(): unknown } | undefined;
  loadGsap().then(({ gsap }) => {
    if (stopped) return;
    const rnd = gsap.utils.random;
    const burst = () => {
      if (stopped) return;
      const tl = gsap.timeline({ onComplete: () => void (current = gsap.delayedCall(rnd(2, 5.5), burst)) });
      const n = Math.round(rnd(2, 4));
      for (let i = 0; i < n; i++) {
        const at = i * rnd(0.1, 0.18);
        tl.set(root, { '--flick': rnd(0.12, 0.5).toFixed(2) }, at);
        tl.set(root, { '--flick': 1 }, at + rnd(0.04, 0.09));
      }
      current = tl;
    };
    current = gsap.delayedCall(1.5, burst);
  });
  return () => {
    stopped = true;
    current?.kill();
    root.style.removeProperty('--flick');
  };
}
