import { Component, ElementRef, HostListener, effect, inject, signal, viewChild } from '@angular/core';
import { EDIT_PREVIEW } from '../shared/edit-mode';
import { PortfolioService } from '../services/portfolio.service';
import { loadGsap, prefersReducedMotion } from '../animations/motion';
import { SignatureTrace, traceSignature } from '../animations/signature-trace';
import { DEFAULT_SIGNATURE_SRC, DEFAULT_SIGNATURE_STROKES } from '../animations/default-signature-strokes';

const SESSION_KEY = 'intro-played';
const TRACE_WIDTH = 600;
/** Tổng thời gian intro (giây): cả timeline được nén về đúng khoảng này. */
const TOTAL_TIME = 1.8;

/**
 * Intro trước khi vào web (GSAP):
 *  1. Màn hình đen, chữ ký trắng được KÝ THEO NÉT BÚT (đường nét dò tự động từ ảnh chữ ký).
 *  2. Nét trắng mờ dần chậm rãi → thành "ô cửa" nhìn xuyên vào trang web (chữ ký làm mask).
 *  3. Phóng to chữ ký, nhanh dần đều (thang logarit + power2.in) cho tới khi lộ toàn bộ trang.
 * Chạy 1 lần mỗi phiên (thêm ?intro vào địa chỉ để xem lại). Bấm/nhấn phím để tua nhanh.
 */
@Component({
  selector: 'app-intro',
  template: `
    @if (visible()) {
      <div class="intro" #root [class.revealing]="revealing()" (click)="skip()">
        <div class="black" #black [style.--sig]="sigUrl()"></div>
        @if (trace(); as t) {
          <svg class="sig" #sig [attr.viewBox]="'0 0 ' + t.width + ' ' + t.height" aria-hidden="true">
            <defs>
              <mask id="intro-pen" maskUnits="userSpaceOnUse" x="0" y="0" [attr.width]="t.width" [attr.height]="t.height">
                <!-- Hiện toàn bộ ở cuối (phòng khi có nét quá mảnh không dò được) -->
                <rect class="fill" [attr.width]="t.width" [attr.height]="t.height" fill="#fff" opacity="0" />
                <!-- Mỗi nét bút: vẽ dần bằng stroke-dashoffset → lộ ảnh chữ ký theo đường bút -->
                @for (s of t.strokes; track $index) {
                  <path
                    class="pen"
                    [attr.d]="s.d"
                    fill="none"
                    stroke="#fff"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    [attr.stroke-width]="s.width"
                    [attr.stroke-dasharray]="s.length + ' ' + (s.length + s.width * 2)"
                    [attr.stroke-dashoffset]="s.length + s.width"
                  />
                }
              </mask>
            </defs>
            <image [attr.href]="src()" [attr.width]="t.width" [attr.height]="t.height" preserveAspectRatio="none" [attr.mask]="maskRef" />
          </svg>
        }
      </div>
    }
  `,
  styles: `
    .intro {
      --w: min(74vw, 820px);
      position: fixed;
      inset: 0;
      z-index: 100;
      display: grid;
      place-items: center;
      background: var(--intro-bg);
      cursor: pointer;
    }
    /* Khi bắt đầu lộ trang: nền đặc tắt, chỉ còn lớp đen có "lỗ" hình chữ ký */
    .intro.revealing { background: transparent; }

    .black {
      position: absolute;
      inset: 0;
      background: var(--intro-bg);
      opacity: 0;
      /* Lớp đen phủ kín, TRỪ phần chữ ký (exclude) → nhìn xuyên qua nét chữ thấy trang web */
      -webkit-mask-image: var(--sig), linear-gradient(#000, #000);
      -webkit-mask-composite: xor;
      mask-image: var(--sig), linear-gradient(#000, #000);
      mask-composite: exclude;
      -webkit-mask-repeat: no-repeat;
      mask-repeat: no-repeat;
      -webkit-mask-position: center;
      mask-position: center;
      -webkit-mask-size: var(--w) auto, 100% 100%;
      mask-size: var(--w) auto, 100% 100%;
      will-change: transform;
    }
    .revealing .black { opacity: 1; }

    .sig {
      position: relative;
      display: block;
      width: var(--w);
      height: auto;
      overflow: visible;
      pointer-events: none;
    }
  `,
})
export class IntroComponent {
  private readonly portfolio = inject(PortfolioService);
  private readonly root = viewChild<ElementRef<HTMLElement>>('root');
  private readonly black = viewChild<ElementRef<HTMLElement>>('black');
  private readonly sig = viewChild<ElementRef<SVGSVGElement>>('sig');

  readonly visible = signal(shouldPlay());
  readonly revealing = signal(false);
  readonly src = signal('');
  readonly sigUrl = signal('');
  readonly trace = signal<SignatureTrace | null>(null);
  /** url(#id) tuyệt đối — tránh lỗi tham chiếu mask khi trang có <base href>. */
  readonly maskRef = `url(${location.pathname}${location.search}#intro-pen)`;

  private timeline?: { timeScale(v: number): unknown; kill(): unknown };
  private started = false;
  private skipped = false;
  private speed = 1;
  private done = false;

  constructor() {
    if (this.visible()) document.documentElement.style.overflow = 'hidden';

    // Chờ dữ liệu (để biết ảnh chữ ký & intro có bật không), rồi dò nét chữ ký
    effect(() => {
      if (!this.visible() || !this.portfolio.loaded() || this.started) return;
      const site = this.portfolio.data().site;
      if (!site.introEnabled || !site.introSignature) return this.finish();
      this.started = true;
      this.prepare(site.introSignature);
    });
  }

  private async prepare(src: string): Promise<void> {
    this.src.set(src);
    this.sigUrl.set(`url("${src.replace(/"/g, '%22')}")`);
    // Chữ ký mặc định: dùng đường ký soạn sẵn theo video mẫu. Chữ ký khác: tự dò nét.
    const [trace] = await Promise.all([
      src === DEFAULT_SIGNATURE_SRC ? Promise.resolve(DEFAULT_SIGNATURE_STROKES) : traceSignature(src, TRACE_WIDTH),
      loadGsap(),
    ]);
    if (this.done) return;
    // Không đọc được pixel (ảnh khác domain) → không có nét, chỉ hiện mờ dần cả chữ ký
    this.trace.set(trace ?? (await fallbackTrace(src)));
    await new Promise(requestAnimationFrame); // chờ Angular vẽ SVG
    this.play();
  }

  private async play(): Promise<void> {
    const { gsap } = await loadGsap();
    const t = this.trace();
    const root = this.root()?.nativeElement;
    const black = this.black()?.nativeElement;
    const sig = this.sig()?.nativeElement;
    if (!t || !root || !black || !sig || this.done) return this.finish();

    // Tâm phóng to = điểm dày nhất của nét chữ gần giữa (toạ độ màn hình)
    const box = sig.getBoundingClientRect();
    const ox = box.left + t.zoom.fx * box.width;
    const oy = box.top + t.zoom.fy * box.height;
    const far = Math.max(
      Math.hypot(ox, oy),
      Math.hypot(innerWidth - ox, oy),
      Math.hypot(ox, innerHeight - oy),
      Math.hypot(innerWidth - ox, innerHeight - oy),
    );
    const scale = Math.min(900, (far / Math.max(1, t.zoom.thick * box.width)) * 1.3);
    gsap.set(black, { transformOrigin: `${ox}px ${oy}px` });

    const pens = Array.from(root.querySelectorAll<SVGPathElement>('path.pen'));
    const fill = root.querySelector('rect.fill');
    const total = t.strokes.reduce((s, x) => s + x.length, 0) || 1;
    const DRAW_TIME = 2.6; // tổng thời gian ký (giây), chia cho các nét theo độ dài
    const zoom = { z: 0 };

    const tl = gsap.timeline({ onComplete: () => this.finish() });
    const START = 0.2;
    t.strokes.forEach((s, i) => {
      if (s.begin !== undefined && s.dur !== undefined) {
        // 1a. Đường ký soạn sẵn: đúng thời điểm + tốc độ đều như video mẫu
        tl.to(pens[i], { strokeDashoffset: 0, duration: s.dur, ease: 'none' }, START + s.begin);
      } else {
        // 1b. Tự dò nét: nét dài vẽ lâu, nét ngắn vẽ nhanh, nhấc bút rất ngắn giữa các nét
        const duration = Math.max(0.03, (DRAW_TIME * s.length) / total);
        tl.to(pens[i], { strokeDashoffset: 0, duration, ease: duration > 0.25 ? 'sine.inOut' : 'none' }, i ? '+=0.015' : START);
      }
    });
    tl.to(fill, { opacity: 1, duration: 0.6, ease: 'sine.out' }, t.strokes.length ? '-=0.2' : START)
      .to({}, { duration: 0.5 })
      // 2. Nét trắng mờ dần chậm rãi → ô cửa nhìn xuyên vào trang web
      .add(() => this.revealing.set(true))
      .to(sig, { opacity: 0, duration: 1.3, ease: 'sine.inOut' })
      // 3. Phóng to nhanh dần đều (thang logarit → cảm giác mượt, không giật ở cuối)
      .to(
        zoom,
        {
          z: 1,
          duration: 2.3,
          ease: 'power2.in',
          onUpdate: () => gsap.set(black, { scale: Math.pow(scale, zoom.z) }),
        },
        '-=0.8',
      )
      .to(black, { opacity: 0, duration: 0.35, ease: 'sine.in' }, '-=0.3');
    // Giữ nguyên thứ tự & tỉ lệ thời gian các bước, nhưng nén cả intro còn ~1.8 giây.
    this.speed = Math.max(1, tl.duration() / TOTAL_TIME);
    tl.timeScale(this.speed);
    this.timeline = tl;
  }

  /** Bấm chuột / nhấn phím / cuộn: tua nhanh tới hết. */
  @HostListener('document:keydown')
  @HostListener('window:wheel')
  @HostListener('window:touchmove')
  skip(): void {
    if (!this.visible() || this.skipped) return;
    this.skipped = true;
    if (this.timeline) this.timeline.timeScale(this.speed * 5);
    else this.finish();
  }

  finish(): void {
    if (this.done) return;
    this.done = true;
    this.timeline?.kill();
    sessionStorage.setItem(SESSION_KEY, '1');
    document.documentElement.style.overflow = '';
    this.visible.set(false);
    window.dispatchEvent(new Event('intro-done'));
  }
}

function shouldPlay(): boolean {
  if (typeof window === 'undefined' || prefersReducedMotion() || EDIT_PREVIEW) return false; // không chạy trong khung xem trước của /admin
  if (new URLSearchParams(location.search).has('intro')) return true;
  return !sessionStorage.getItem(SESSION_KEY);
}

/** Khi không dò được nét: giữ đúng tỉ lệ ảnh, không có nét → chữ ký hiện mờ dần. */
async function fallbackTrace(src: string): Promise<SignatureTrace> {
  const img = new Image();
  img.src = src;
  try {
    await img.decode();
  } catch {
    /* dùng tỉ lệ mặc định */
  }
  const ratio = img.naturalWidth ? img.naturalHeight / img.naturalWidth : 0.8;
  return { width: TRACE_WIDTH, height: Math.round(TRACE_WIDTH * ratio), strokes: [], zoom: { fx: 0.5, fy: 0.5, thick: 0.01 } };
}
