import { AfterViewInit, Component, ElementRef, HostListener, OnDestroy, inject, input, output, signal, viewChild } from '@angular/core';
import { SafeResourceUrl } from '@angular/platform-browser';
import { PlainPipe, RichPipe } from '../shared/rich-text';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';

export interface VideoPlayerLabels {
  closeLabel: string;
  playLabel: string;
  pauseLabel: string;
  videoError: string;
  downloadLabel: string;
  flagLabel: string;
  removeFlagLabel: string;
  flagIcon: string;
}

/**
 * Cửa sổ phát video (kho ảnh khách). Thanh điều khiển (nút phát / dừng, thời gian đã chạy, thanh tiến trình,
 * tổng thời gian) hiện khi rê chuột lên video đang chạy, tự ẩn sau 2.5 giây đứng yên; video dừng thì luôn hiện.
 * Góc trên phải: nút cờ + tải về (chỉ icon, như ảnh phóng to) + đóng. Chỉ dùng trên máy tính (điện thoại xem video như ảnh phóng to).
 */
@Component({
  selector: 'app-video-player',
  imports: [PlainPipe, RichPipe],
  template: `
    <div class="vp" (click)="close.emit()">
      <div class="acts" (click)="$event.stopPropagation()">
        <button type="button" class="icon flag" [class.on]="flagged()" (click)="flag.emit()" [attr.aria-pressed]="flagged()"
          [attr.title]="(flagged() ? labels().removeFlagLabel : labels().flagLabel) | plain" [attr.aria-label]="(flagged() ? labels().removeFlagLabel : labels().flagLabel) | plain">
          @if (labels().flagIcon) {
            <img [src]="labels().flagIcon" alt="" width="22" height="22" />
          } @else {
            ⚑
          }
        </button>
        <button type="button" class="icon" (click)="download.emit()" [attr.title]="labels().downloadLabel | plain" [attr.aria-label]="labels().downloadLabel | plain">
          <span class="dl-icon" aria-hidden="true"></span>
        </button>
        <button type="button" class="round close" (click)="close.emit()" [attr.aria-label]="labels().closeLabel | plain">✕</button>
      </div>
      <div class="title">{{ title() }}</div>
      <div class="stage" [class.show]="controlsShown()" (click)="$event.stopPropagation()" (mousemove)="poke()" (mouseleave)="hideNow()" (touchstart)="poke()">
        <!-- dùng trình phát Drive thì bỏ hẳn thẻ video (không tải / phát ngầm phía sau) -->
        @if (!(failed() && fallback())) {
        <video
          #video
          [src]="src()"
          autoplay
          playsinline
          preload="metadata"
          (click)="toggle()"
          (play)="playing.set(true); poke()"
          (pause)="playing.set(false)"
          (ended)="playing.set(false)"
          (timeupdate)="onTime()"
          (loadedmetadata)="onTime()"
          (durationchange)="onTime()"
          (error)="failed.set(true)"
        ></video>
        }
        @if (failed()) {
          @if (fallback()) {
            <!-- Trình duyệt không đọc được định dạng (vd: .MOV âm thanh PCM của máy ảnh) → dùng trình phát của Google Drive (tự chuyển định dạng) -->
            <iframe class="fallback" [src]="fallback()" allow="autoplay; fullscreen" allowfullscreen [title]="title()"></iframe>
            <!-- che nút ↗ "mở trong cửa sổ mới" (sang Google Drive) ở góc trên phải trình phát Drive: không cho bấm, không thấy -->
            <span class="drive-cover" aria-hidden="true" (click)="$event.stopPropagation()"></span>
          } @else {
            <div class="error">
              <p><span [innerHTML]="labels().videoError | rich"></span></p>
              <button type="button" class="btn btn-primary" (click)="download.emit()"><span [innerHTML]="labels().downloadLabel | rich"></span></button>
            </div>
          }
        } @else {
          <div class="controls" (mousemove)="poke()">
            <button type="button" class="play" (click)="toggle()" [attr.aria-label]="(playing() ? labels().pauseLabel : labels().playLabel) | plain">
              {{ playing() ? '❚❚' : '▶︎' }}
            </button>
            <span class="time">{{ fmt(current()) }}</span>
            <input
              class="seek"
              type="range"
              min="0"
              [max]="duration() || 0"
              step="0.05"
              [value]="current()"
              [style.--pct]="pct()"
              (input)="seek($event)"
              aria-label="seek"
            />
            <span class="time">{{ fmt(duration()) }}</span>
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    .vp {
      position: fixed;
      inset: 0;
      z-index: 1150;
      display: grid;
      place-items: center;
      padding: 60px 24px 24px;
      background: var(--overlay);
      backdrop-filter: blur(6px);
    }
    .title { position: absolute; top: 20px; left: 24px; right: 200px; color: var(--muted); font-size: 0.9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    /* góc trên phải: cờ · tải về · đóng */
    .acts { position: absolute; top: 12px; right: 12px; display: flex; align-items: center; gap: 22px; }
    .acts .round { position: static; }
    .icon { display: inline-grid; place-items: center; min-width: 40px; height: 40px; padding: 0; border: 0; background: none; color: var(--action); font: inherit; font-size: 1.35rem; line-height: 1; cursor: pointer; transition: color var(--ease-ui), opacity var(--ease-ui); }
    .icon:hover { color: var(--text); }
    .icon img { width: 22px; height: 22px; display: block; }
    .flag { opacity: 0.75; }
    .flag:hover { opacity: 1; }
    .flag.on { color: var(--primary-light); text-shadow: var(--text-glow); opacity: 1; }
    .dl-icon { display: inline-block; width: 22px; height: 22px; background: currentColor; -webkit-mask: url('/icons/download.png') center / contain no-repeat; mask: url('/icons/download.png') center / contain no-repeat; }
    .round {
      position: absolute;
      top: 12px;
      right: 12px;
      width: 44px;
      height: 44px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--nav-bg-solid);
      color: var(--text);
      font-size: 1.2rem;
      cursor: pointer;
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    .round:hover { border-color: var(--border-strong); box-shadow: var(--hover-glow); }
    .stage { position: relative; max-width: 100%; max-height: 100%; border-radius: 12px; overflow: hidden; background: var(--bg); }
    video { display: block; max-width: min(1400px, calc(100vw - 48px)); max-height: calc(100vh - 96px); max-height: calc(100svh - 96px); min-width: min(320px, 90vw); cursor: pointer; }
    .controls {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 28px 16px 14px;
      background: linear-gradient(to top, var(--overlay), transparent);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.25s;
    }
    .stage.show .controls { opacity: 1; pointer-events: auto; }
    .stage:not(.show) video { cursor: none; }
    .play {
      flex: none;
      width: 40px;
      height: 40px;
      border-radius: 999px;
      border: 1px solid var(--border-strong);
      background: var(--primary-soft);
      color: var(--text);
      font-size: 0.95rem;
      cursor: pointer;
      transition: box-shadow 0.2s;
    }
    .play:hover { box-shadow: var(--hover-glow); }
    .time { flex: none; font-variant-numeric: tabular-nums; font-size: 0.85rem; color: var(--text); min-width: 3.2em; text-align: center; }
    .seek {
      flex: 1;
      min-width: 60px;
      height: 4px;
      appearance: none;
      border-radius: 999px;
      background: linear-gradient(to right, var(--primary-light) var(--pct, 0%), var(--border) var(--pct, 0%));
      cursor: pointer;
    }
    .seek::-webkit-slider-thumb { appearance: none; width: 14px; height: 14px; border-radius: 50%; background: var(--text); box-shadow: var(--glow); }
    .seek::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: var(--text); box-shadow: var(--glow); }
    /* ô che nút mở Google Drive của trình phát Drive (nút cố định ~40px, cách mép trên ~12px, mép phải ~15px) */
    .drive-cover { position: absolute; top: 0; right: 0; width: 72px; height: 64px; background: var(--bg); border-bottom-left-radius: 12px; cursor: default; }
    .fallback { display: block; width: min(1280px, calc(100vw - 48px)); aspect-ratio: 16 / 9; max-height: calc(100vh - 96px); max-height: calc(100svh - 96px); border: 0; }
    .error { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 16px; padding: 24px; text-align: center; color: var(--muted); background: var(--bg); }
    @media (max-width: 720px) {
      .vp { padding: 60px 0 0; }
      /* điện thoại: trình phát Drive chiếm trọn phần dưới tiêu đề (video dọc không bị thu nhỏ) */
      .fallback { width: 100vw; height: calc(100svh - 60px); aspect-ratio: auto; max-height: none; }
      video { max-width: 100vw; }
      .controls { gap: 8px; padding: 24px 10px 10px; }
    }
  `,
})
export class VideoPlayerComponent implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = useMotion();
  readonly src = input.required<string>();
  readonly title = input('');
  /** Link trình phát dự phòng (đã qua DomSanitizer) khi trình duyệt không phát được file gốc. */
  readonly fallback = input<SafeResourceUrl | null>(null);
  readonly labels = input.required<VideoPlayerLabels>();
  /** Video đã gắn cờ (cờ tím). */
  readonly flagged = input(false);
  readonly flag = output<void>();
  readonly close = output<void>();
  readonly download = output<void>();
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');

  readonly playing = signal(false);
  readonly current = signal(0);
  readonly duration = signal(0);
  readonly failed = signal(false);
  private readonly active = signal(true);
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** Đang dừng → luôn hiện; đang chạy → hiện khi vừa rê chuột. */
  controlsShown(): boolean {
    return !this.playing() || this.active();
  }

  pct(): string {
    const d = this.duration();
    return d ? `${(this.current() / d) * 100}%` : '0%';
  }

  async ngAfterViewInit(): Promise<void> {
    this.poke();
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;
    const el = this.host.nativeElement;
    this.motion.add(gsap.fromTo(el.querySelector('.vp'), { opacity: 0 }, { opacity: 1, duration: 0.25, ease: 'power2.out' }));
    this.motion.add(gsap.fromTo(el.querySelector('.stage'), { opacity: 0, scale: 0.95 }, { opacity: 1, scale: 1, duration: 0.45, ease: 'power3.out' }));
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
  }

  poke(): void {
    this.active.set(true);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.active.set(false), 2500);
  }

  hideNow(): void {
    clearTimeout(this.timer);
    this.active.set(false);
  }

  toggle(): void {
    const v = this.video()?.nativeElement;
    if (!v) return;
    if (v.paused || v.ended) v.play().catch(() => undefined);
    else v.pause();
  }

  onTime(): void {
    const v = this.video()?.nativeElement;
    if (!v) return;
    this.current.set(v.currentTime || 0);
    this.duration.set(Number.isFinite(v.duration) ? v.duration : 0);
  }

  seek(e: Event): void {
    const v = this.video()?.nativeElement;
    const t = Number((e.target as HTMLInputElement).value);
    if (!v || !Number.isFinite(t)) return;
    v.currentTime = t;
    this.current.set(t);
    this.poke();
  }

  fmt(sec: number): string {
    const s = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const ss = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    const v = this.video()?.nativeElement;
    if (!v) return;
    if (e.key === ' ' || e.key === 'k') {
      e.preventDefault();
      this.toggle();
      this.poke();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + (e.key === 'ArrowRight' ? 5 : -5)));
      this.poke();
    }
  }
}

