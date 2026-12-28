import { Component, DestroyRef, ElementRef, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { AdminApiService, VisitRow } from '../../services/admin-api.service';

/**
 * /admin → Thống kê truy cập: số lượt vào web theo thời gian, mỗi NGUỒN 1 đường (biểu đồ đường SVG tự vẽ, không thư viện).
 * Dữ liệu: bảng visit_stats (api/_visits.js). Nguồn đoán tự động, không cần link riêng (xem shared/visit.ts).
 * Màu theo nguồn cố định (--src-* trong styles.css), ẩn / hiện từng đường bằng chú thích.
 */
interface Source {
  key: string;
  label: string;
  color: string;
  dash?: string;
}

const SOURCES: Source[] = [
  { key: 'facebook', label: 'Facebook', color: 'var(--src-facebook)' },
  { key: 'zalo', label: 'Zalo', color: 'var(--src-zalo)' },
  { key: 'threads', label: 'Threads', color: 'var(--src-threads)' },
  { key: 'instagram', label: 'Instagram', color: 'var(--src-instagram)' },
  { key: 'messenger', label: 'Messenger', color: 'var(--src-messenger)' },
  { key: 'qr', label: 'Quét mã QR', color: 'var(--src-qr)' },
  { key: 'card', label: 'Card visit', color: 'var(--src-card)' },
  { key: 'search', label: 'Google / tìm kiếm', color: 'var(--src-search)' },
  { key: 'tiktok', label: 'TikTok', color: 'var(--src-tiktok)' },
  { key: 'direct', label: 'Trực tiếp', color: 'var(--src-direct)' },
  { key: 'other', label: 'Trang khác', color: 'var(--src-other)', dash: '5 4' },
];

const RANGES = [
  { days: 7, label: '7 ngày' },
  { days: 30, label: '30 ngày' },
  { days: 90, label: '90 ngày' },
  { days: 364, label: '1 năm', week: true },
];

const H = 300;
const PAD = { l: 44, r: 16, t: 14, b: 30 };
const DAY = 86400000;

interface Bucket {
  day: string; // ngày đầu của ô (YYYY-MM-DD)
  end: string; // ngày cuối (tuần) = day nếu theo ngày
}

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10);

/** Mức chia trục Y "tròn" (1, 2, 5 × 10^n) cho khoảng 4 vạch. */
function niceStep(max: number): number {
  const raw = Math.max(max, 1) / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return Math.max(1, (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p);
}

@Component({
  selector: 'app-visit-stats',
  template: `
    <div class="bar">
      <div class="ranges" role="group" aria-label="Khoảng thời gian">
        @for (r of ranges; track r.days) {
          <button type="button" [class.on]="days() === r.days" [attr.aria-pressed]="days() === r.days" (click)="setDays(r.days)">{{ r.label }}</button>
        }
      </div>
      <button type="button" class="link" (click)="load()" [disabled]="loading()">Làm mới</button>
    </div>

    @if (error()) {
      <p class="error">{{ error() }}</p>
    }

    <div class="kpis">
      <div class="kpi">
        <span class="k-label">Tổng lượt truy cập</span>
        <span class="k-num">{{ total().toLocaleString('vi-VN') }}</span>
      </div>
      <div class="kpi">
        <span class="k-label">Hôm nay</span>
        <span class="k-num">{{ todayTotal().toLocaleString('vi-VN') }}</span>
      </div>
      @if (top(); as t) {
        <div class="kpi">
          <span class="k-label">Nguồn nhiều nhất</span>
          <span class="k-num small">{{ t.label }} · {{ pct(t.total) }}</span>
        </div>
      }
    </div>

    <div class="panel glass">
      @if (series().length) {
        <div class="legend" role="group" aria-label="Ẩn / hiện nguồn">
          @for (s of series(); track s.key) {
            <button type="button" class="leg" [class.off]="hidden().has(s.key)" [attr.aria-pressed]="!hidden().has(s.key)" (click)="toggle(s.key)">
              <svg class="sw" width="18" height="10" aria-hidden="true">
                <line x1="1" y1="5" x2="17" y2="5" [attr.stroke]="s.color" stroke-width="2.5" stroke-linecap="round" [attr.stroke-dasharray]="s.dash || null" />
              </svg>
              {{ s.label }} <b>{{ s.total.toLocaleString('vi-VN') }}</b>
            </button>
          }
        </div>
      }

      <div class="chart" #box (pointerleave)="hover.set(-1)">
        @if (width() > 0) {
          <svg [attr.width]="width()" [attr.height]="h" [attr.viewBox]="'0 0 ' + width() + ' ' + h" role="img" [attr.aria-label]="'Biểu đồ lượt truy cập theo nguồn, ' + rangeLabel()">
            @for (t of yTicks(); track t.v) {
              <line class="grid" [attr.x1]="pad.l" [attr.x2]="width() - pad.r" [attr.y1]="t.y" [attr.y2]="t.y" />
              <text class="ax" [attr.x]="pad.l - 8" [attr.y]="t.y + 4" text-anchor="end">{{ t.v }}</text>
            }
            @for (t of xTicks(); track t.i) {
              <text class="ax" [attr.x]="t.x" [attr.y]="h - 8" [attr.text-anchor]="t.anchor">{{ t.label }}</text>
            }
            @if (hover() >= 0) {
              <line class="cross" [attr.x1]="x(hover())" [attr.x2]="x(hover())" [attr.y1]="pad.t" [attr.y2]="h - pad.b" />
            }
            @for (s of shown(); track s.key) {
              <path [attr.d]="s.path" fill="none" [attr.stroke]="s.color" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" [attr.stroke-dasharray]="s.dash || null" />
            }
            @if (hover() >= 0) {
              @for (s of shown(); track s.key) {
                <circle [attr.cx]="x(hover())" [attr.cy]="y(s.values[hover()])" r="4" [attr.fill]="s.color" class="dot" />
              }
            }
            <rect class="hit" [attr.x]="pad.l" [attr.y]="0" [attr.width]="width() - pad.l - pad.r" [attr.height]="h" (pointermove)="move($event)" (pointerdown)="move($event)" />
          </svg>
          @if (tip(); as t) {
            <div class="tip" [style.left.px]="t.left" [class.flip]="t.flip">
              <div class="t-head">{{ t.label }} <span>{{ t.sum.toLocaleString('vi-VN') }} lượt</span></div>
              @for (r of t.rows; track r.key) {
                <div class="t-row">
                  <i [style.background]="r.color"></i>
                  <span>{{ r.label }}</span>
                  <b>{{ r.v.toLocaleString('vi-VN') }}</b>
                </div>
              }
            </div>
          }
        }
        @if (!loading() && !total()) {
          <p class="empty">Chưa có lượt truy cập nào trong {{ rangeLabel() }}.</p>
        }
      </div>
    </div>

    @if (total()) {
      <details class="table-wrap">
        <summary>Xem dạng bảng</summary>
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>{{ week() ? 'Tuần từ' : 'Ngày' }}</th>
                @for (s of series(); track s.key) {
                  <th>{{ s.label }}</th>
                }
                <th>Tổng</th>
              </tr>
            </thead>
            <tbody>
              @for (row of tableRows(); track row.label) {
                <tr>
                  <td>{{ row.label }}</td>
                  @for (v of row.values; track $index) {
                    <td [class.zero]="!v">{{ v }}</td>
                  }
                  <td><b>{{ row.sum }}</b></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </details>
    }

    <div class="notes">
      <h2>Cách tính nguồn</h2>
      <p>
        Dùng chung 1 link <code>{{ origin }}</code>, không cần link riêng. Web tự nhận ra khách mở từ trong app Facebook, Messenger, Instagram,
        Threads, Zalo, TikTok, hoặc từ Google / trang khác dẫn tới. Mỗi tab chỉ tính 1 lượt (tải lại trang không tính thêm). Máy / trình duyệt đã
        từng đăng nhập admin và các IP an toàn (mục Chặn IP) không được tính.
      </p>
      <p>
        <b>Mã QR:</b> camera điện thoại mở link không để lại dấu vết gì, nên quét QR thường bị tính là "Trực tiếp" (như gõ địa chỉ).
        Muốn đếm riêng thì tạo mã QR từ link <code>{{ origin }}/?qr</code>: vẫn đúng trang chủ, phần <code>?qr</code> tự biến mất khỏi thanh địa chỉ ngay khi mở.
        <button type="button" class="link" (click)="copyQr()">{{ copied() ? 'Đã copy' : 'Copy link QR' }}</button>
      </p>
      <p><b>Card visit:</b> mã QR trên card dùng link <code>{{ origin }}/?card</code>, được đếm thành nguồn "Card visit", tách khỏi các mã QR khác.</p>
      <p class="muted">Trình duyệt chặn theo dõi / chế độ ẩn danh vẫn được đếm, nhưng nguồn có thể rơi vào "Trực tiếp".</p>
    </div>
  `,
  styles: [
    `
      :host { display: block; max-width: 1100px; }
      .bar { display: flex; align-items: center; gap: 16px; margin-bottom: 16px; }
      .ranges { display: inline-flex; gap: 4px; padding: 4px; border: 1px solid var(--border); border-radius: 999px; }
      .ranges button {
        border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 0.85rem;
        padding: 6px 14px; border-radius: 999px; cursor: pointer;
      }
      .ranges button:hover { color: var(--text, #fff); }
      .ranges button.on { background: var(--primary-soft, rgba(139, 92, 246, 0.2)); color: var(--text, #fff); }
      .link { background: none; border: 0; color: var(--muted); cursor: pointer; font: inherit; font-size: 0.85rem; padding: 0; margin-left: auto; }
      .notes .link { margin-left: 8px; color: var(--primary-light, #c4b5fd); }
      .link:hover { color: var(--text, #fff); }
      .error { color: var(--danger); }
      .kpis { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
      .kpi { flex: 1 1 180px; padding: 14px 18px; border: 1px solid var(--border); border-radius: 14px; display: flex; flex-direction: column; gap: 4px; }
      .k-label { color: var(--muted); font-size: 0.8rem; }
      .k-num { font-size: 1.6rem; font-weight: 600; font-variant-numeric: tabular-nums; }
      .k-num.small { font-size: 1.05rem; padding-top: 6px; }
      .panel { padding: 16px 18px 10px; border-radius: 16px; }
      .legend { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-bottom: 10px; }
      .leg {
        display: inline-flex; align-items: center; gap: 7px; background: none; border: 0; padding: 4px 2px;
        color: var(--text, #fff); font: inherit; font-size: 0.85rem; cursor: pointer;
      }
      .leg b { color: var(--muted); font-weight: 500; font-variant-numeric: tabular-nums; }
      .leg.off { opacity: 0.38; }
      .leg:hover { opacity: 1; }
      .chart { position: relative; min-height: 300px; }
      svg { display: block; overflow: visible; }
      .grid { stroke: var(--chart-grid); stroke-width: 1; }
      .ax { fill: var(--muted); font-size: 11px; font-variant-numeric: tabular-nums; }
      .cross { stroke: var(--border-ghost); stroke-width: 1; }
      .dot { stroke: var(--bg); stroke-width: 2; }
      .hit { fill: transparent; cursor: crosshair; touch-action: pan-y; }
      .tip {
        position: absolute; top: 8px; transform: translateX(12px); min-width: 170px; pointer-events: none;
        background: var(--bg); border: 1px solid var(--border); border-radius: 10px; padding: 8px 10px; font-size: 0.8rem;
        box-shadow: var(--glow);
      }
      .tip.flip { transform: translateX(calc(-100% - 12px)); }
      .t-head { display: flex; justify-content: space-between; gap: 12px; font-weight: 600; margin-bottom: 6px; }
      .t-head span { color: var(--muted); font-weight: 400; }
      .t-row { display: grid; grid-template-columns: 10px 1fr auto; align-items: center; gap: 8px; padding: 2px 0; }
      .t-row i { width: 10px; height: 3px; border-radius: 2px; }
      .t-row b { font-variant-numeric: tabular-nums; font-weight: 500; }
      .empty { position: absolute; inset: 0; display: grid; place-items: center; margin: 0; color: var(--muted); pointer-events: none; }
      .table-wrap { margin-top: 14px; }
      .table-wrap summary { cursor: pointer; color: var(--muted); font-size: 0.85rem; }
      .scroll { overflow-x: auto; margin-top: 10px; max-height: 420px; }
      table { border-collapse: collapse; font-size: 0.82rem; font-variant-numeric: tabular-nums; }
      th, td { padding: 6px 12px; border-bottom: 1px solid var(--border); text-align: right; white-space: nowrap; }
      th:first-child, td:first-child { text-align: left; }
      th { color: var(--muted); font-weight: 500; position: sticky; top: 0; background: var(--bg); }
      td.zero { color: var(--faint); }
      .notes { margin-top: 28px; color: var(--muted); font-size: 0.88rem; line-height: 1.65; }
      .notes h2 { font-size: 1rem; color: var(--text, #fff); margin: 0 0 8px; }
      .notes p { margin: 0 0 10px; }
      .notes b { color: var(--text, #fff); }
      .muted { color: var(--faint); }
      code { font-family: ui-monospace, Consolas, monospace; font-size: 0.85em; color: var(--text, #fff); }
    `,
  ],
})
export class VisitStatsComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  readonly ranges = RANGES;
  readonly h = H;
  readonly pad = PAD;
  readonly origin = location.origin;

  readonly days = signal(30);
  readonly rows = signal<VisitRow[]>([]);
  readonly today = signal(new Date().toISOString().slice(0, 10));
  readonly loading = signal(false);
  readonly error = signal('');
  readonly hidden = signal<Set<string>>(new Set());
  readonly hover = signal(-1);
  readonly width = signal(0);
  readonly copied = signal(false);

  private readonly box = viewChild<ElementRef<HTMLElement>>('box');

  readonly week = computed(() => !!RANGES.find((r) => r.days === this.days())?.week);
  readonly rangeLabel = computed(() => (RANGES.find((r) => r.days === this.days())?.label ?? '').toLowerCase());

  /** Các ô thời gian (ngày, hoặc tuần khi xem 1 năm), cũ → mới. */
  readonly buckets = computed<Bucket[]>(() => {
    const n = this.days();
    const first = addDays(this.today(), -(n - 1));
    const step = this.week() ? 7 : 1;
    const out: Bucket[] = [];
    for (let i = 0; i < n; i += step) out.push({ day: addDays(first, i), end: addDays(first, Math.min(i + step, n) - 1) });
    return out;
  });

  /** Mọi nguồn có lượt trong khoảng đang xem (giữ thứ tự + màu cố định). */
  readonly series = computed(() => {
    const b = this.buckets();
    if (!b.length) return [];
    const first = Date.parse(b[0].day);
    const step = this.week() ? 7 : 1;
    const map = new Map<string, number[]>();
    for (const r of this.rows()) {
      const i = Math.floor((Date.parse(r.day) - first) / DAY / step);
      if (i < 0 || i >= b.length) continue;
      const key = SOURCES.some((s) => s.key === r.source) ? r.source : 'other';
      const arr = map.get(key) ?? map.set(key, new Array(b.length).fill(0)).get(key)!;
      arr[i] += Number(r.hits) || 0;
    }
    return SOURCES.filter((s) => map.has(s.key)).map((s) => {
      const values = map.get(s.key)!;
      return { ...s, values, total: values.reduce((a, v) => a + v, 0) };
    }).filter((s) => s.total > 0);
  });

  readonly total = computed(() => this.series().reduce((a, s) => a + s.total, 0));
  readonly todayTotal = computed(() => this.rows().filter((r) => r.day === this.today()).reduce((a, r) => a + (Number(r.hits) || 0), 0));
  readonly top = computed(() => [...this.series()].sort((a, b) => b.total - a.total)[0] ?? null);

  readonly maxY = computed(() => {
    let m = 0;
    for (const s of this.series()) if (!this.hidden().has(s.key)) for (const v of s.values) m = Math.max(m, v);
    const step = niceStep(m);
    return Math.max(step, Math.ceil(m / step) * step);
  });

  readonly yTicks = computed(() => {
    const max = this.maxY();
    const step = niceStep(max);
    const out: { v: number; y: number }[] = [];
    for (let v = 0; v <= max + 1e-9; v += step) out.push({ v, y: this.y(v) });
    return out;
  });

  readonly xTicks = computed(() => {
    const b = this.buckets();
    const w = this.width();
    if (!b.length || !w) return [];
    const count = Math.max(2, Math.min(b.length, Math.floor((w - PAD.l - PAD.r) / 80)));
    const out: { i: number; x: number; label: string; anchor: string }[] = [];
    for (let k = 0; k < count; k++) {
      const i = Math.round((k * (b.length - 1)) / (count - 1));
      if (out.some((t) => t.i === i)) continue;
      out.push({ i, x: this.x(i), label: ddmm(b[i].day), anchor: k === 0 ? 'start' : k === count - 1 ? 'end' : 'middle' });
    }
    return out;
  });

  /** Đường đang hiện (đã ẩn bằng chú thích thì bỏ), kèm path SVG. */
  readonly shown = computed(() => {
    this.width();
    this.maxY();
    return this.series()
      .filter((s) => !this.hidden().has(s.key))
      .map((s) => ({ ...s, path: s.values.map((v, i) => `${i ? 'L' : 'M'}${this.x(i).toFixed(1)} ${this.y(v).toFixed(1)}`).join('') }));
  });

  readonly tip = computed(() => {
    const i = this.hover();
    const b = this.buckets()[i];
    if (i < 0 || !b) return null;
    const rows = this.shown()
      .map((s) => ({ key: s.key, label: s.label, color: s.color, v: s.values[i] }))
      .sort((a, z) => z.v - a.v);
    const left = this.x(i);
    return {
      label: b.day === b.end ? ddmm(b.day) + '/' + b.day.slice(0, 4) : `${ddmm(b.day)} – ${ddmm(b.end)}`,
      sum: rows.reduce((a, r) => a + r.v, 0),
      rows,
      left,
      flip: left > this.width() / 2,
    };
  });

  readonly tableRows = computed(() => {
    const b = this.buckets();
    const s = this.series();
    return b
      .map((bk, i) => {
        const values = s.map((x) => x.values[i]);
        return { label: this.week() ? ddmm(bk.day) + '/' + bk.day.slice(2, 4) : ddmm(bk.day) + '/' + bk.day.slice(2, 4), values, sum: values.reduce((a, v) => a + v, 0) };
      })
      .reverse();
  });

  constructor() {
    const destroy = inject(DestroyRef);
    let ro: ResizeObserver | null = null;
    effect(() => {
      const el = this.box()?.nativeElement;
      if (!el || ro) return;
      ro = new ResizeObserver(() => this.width.set(Math.floor(el.clientWidth)));
      ro.observe(el);
      this.width.set(Math.floor(el.clientWidth));
    });
    destroy.onDestroy(() => ro?.disconnect());
  }

  ngOnInit(): void {
    this.load();
  }

  x(i: number): number {
    const n = this.buckets().length;
    const w = this.width() - PAD.l - PAD.r;
    return PAD.l + (n > 1 ? (i * w) / (n - 1) : w / 2);
  }

  y(v: number): number {
    return PAD.t + (1 - v / this.maxY()) * (H - PAD.t - PAD.b);
  }

  pct(v: number): string {
    return this.total() ? Math.round((v / this.total()) * 100) + '%' : '0%';
  }

  setDays(d: number): void {
    if (d === this.days()) return;
    this.days.set(d);
    this.hover.set(-1);
    this.load();
  }

  toggle(key: string): void {
    const next = new Set(this.hidden());
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.hidden.set(next);
  }

  move(e: PointerEvent): void {
    const svg = (e.target as SVGElement).ownerSVGElement;
    if (!svg) return;
    const px = e.clientX - svg.getBoundingClientRect().left;
    const n = this.buckets().length;
    const w = this.width() - PAD.l - PAD.r;
    const i = n > 1 ? Math.round(((px - PAD.l) / w) * (n - 1)) : 0;
    this.hover.set(Math.min(n - 1, Math.max(0, i)));
  }

  async copyQr(): Promise<void> {
    try {
      await navigator.clipboard.writeText(`${this.origin}/?qr`);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      /* trình duyệt chặn clipboard */
    }
  }

  async load(): Promise<void> {
    const days = this.days();
    this.loading.set(true);
    this.error.set('');
    try {
      const res = await this.api.getVisits(days);
      if (days !== this.days()) return;
      this.today.set(res.today);
      this.rows.set(res.rows);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Không tải được thống kê.');
    } finally {
      this.loading.set(false);
    }
  }
}
