import { loadGsap } from '../animations/motion';
import { DustOpts, assembleShow, drawAssemble, drawDust, dustActive, dustKeep, dustTick, sampleCloud } from './dust';
import { holeNow, makeSeed } from './spaghetti';

/**
 * Hiệu ứng dây sáng cho 1 nhóm khối NGAY TRONG 1 phần (không phải chuyển phần), vd ở Bảng giá:
 *  - 'out': các khối tan thành dây sáng, xoáy theo đĩa bồi tụ rồi bị hút vào hố đen (giống lúc rời phần);
 *  - 'in' : dây sáng bay vào từ ngoài mép TRÁI ghép thành khối, rồi khối thật hiện thế chỗ (giống lúc vào phần).
 * Chỉ đổi opacity của khối thật (dây sáng vẽ trên canvas chung của shared/dust.ts). Xong 'in' thì xoá opacity;
 * xong 'out' thì khối giữ opacity 0 (thường bị gỡ khỏi trang ngay sau đó).
 */
export async function burst(els: HTMLElement[], mode: 'out' | 'in', duration: number, dust: DustOpts = { extra: 0, outside: true }): Promise<void> {
  if (!els.length) return;
  const { gsap } = await loadGsap();
  if (mode === 'in') els.forEach((el) => (el.style.opacity = '0'));
  const items = els.map((el) => {
    const r = el.getBoundingClientRect();
    return { el, cx: r.left + r.width / 2, cy: r.top + r.height / 2, l: r.left, r: r.right, cloud: sampleCloud(el), seed: makeSeed() };
  });
  await new Promise<void>((done) => {
    const t0 = performance.now();
    const tick = () => {
      const p = Math.min(1, (performance.now() - t0) / (duration * 1000));
      dustTick();
      const W = innerWidth;
      const hole = holeNow();
      for (const it of items) {
        if (mode === 'out') {
          if (dustActive(it.l, it.r, p, W)) drawDust(it.cloud, it.cx, it.cy, p, it.seed, hole, 0, dust);
          it.el.style.opacity = dustKeep(it.l, it.r, p, W).toFixed(3);
        } else {
          drawAssemble(it.cloud, it.cx, it.cy, p, it.seed);
          it.el.style.opacity = assembleShow(it.l, it.r, p, W).toFixed(3);
        }
      }
      if (p >= 1) {
        gsap.ticker.remove(tick);
        if (mode === 'in') els.forEach((el) => (el.style.opacity = ''));
        dustTick();
        done();
      }
    };
    gsap.ticker.add(tick);
  });
}
