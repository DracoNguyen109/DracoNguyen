import { AfterViewInit, Component, ElementRef, computed, inject, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, PlainPipe } from '../shared/rich-text';
import { CountUpDirective } from '../animations/count-up.directive';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { holeScreen, tickHoleCam } from '../shared/hole-camera';
import { clamp, flight, phases, place, sceneProgress, unplace, useOrbitMode } from '../shared/orbit';

/**
 * Giới thiệu — "zoom vào nửa trên hố đen": các thẻ thông tin trôi trên quỹ đạo vòng quanh vòm sáng của hố đen.
 * Máy tính (màn đủ lớn): cảnh ghim cao 320vh; thẻ từ ngoài bay vào → trôi chậm quanh quỹ đạo theo nhịp cuộn
 * → bị hút xoáy vào hố đen (nằm dưới mép màn hình) khi cuộn sang Dự án.
 * Điện thoại / màn nhỏ / giảm chuyển động: các thẻ xếp bình thường từ trên xuống.
 * Thẻ: Tiểu sử · Thông tin liên hệ · Thiết bị · Lĩnh vực · Kinh nghiệm. Phần trống thì ẩn. Mọi chữ sửa ở /admin.
 */
@Component({
  selector: 'app-about',
  imports: [RichPipe, PlainPipe, CountUpDirective, EditTargetDirective],
  host: { '[class.orbit]': 'orbit()' },
  template: `
    <section id="about" class="scene" [class.section]="!orbit()" #scene appEdit="about|profile:bio,equipment,fields,location,email,phone" appEditLabel="mục Giới thiệu">
      <div class="pin" #pin>
        <header class="o-item head" data-a="head">
          @if (p().name) {
            <p class="caption"><span [innerHTML]="p().name | rich"></span> · <span [innerHTML]="p().role | rich"></span></p>
          }
          <h2 class="title"><span [innerHTML]="d().about.title | rich"></span></h2>
        </header>

        @if (p().bio.length) {
          <section class="o-item card glass bio" data-a="0.5,0.47">
            @if (d().about.bioTab) {
              <h3 class="block-title"><span [innerHTML]="d().about.bioTab | rich"></span></h3>
            }
            @for (paragraph of p().bio; track $index) {
              <p class="lead"><span [innerHTML]="paragraph | rich"></span></p>
            }
          </section>
        }

        @if (p().location || p().email || p().phone) {
          <section class="o-item card glass" data-a="0.17,0.41">
            <ul class="rows">
              @if (p().location) {
                <li><span class="eyebrow"><span [innerHTML]="d().about.locationLabel | rich"></span></span> <span [innerHTML]="p().location | rich"></span></li>
              }
              @if (p().email) {
                <li>
                  <span class="eyebrow"><span [innerHTML]="d().about.emailLabel | rich"></span></span>
                  <a [href]="'mailto:' + p().email">{{ p().email | plain }}</a>
                </li>
              }
              @if (p().phone) {
                <li>
                  <span class="eyebrow"><span [innerHTML]="d().about.phoneLabel | rich"></span></span>
                  <a [href]="tel()">{{ p().phone | plain }}</a>
                </li>
              }
            </ul>
          </section>
        }

        @if (equipment().length) {
          <section class="o-item card glass" data-a="0.83,0.39">
            @if (d().about.equipmentTab) {
              <h3 class="block-title"><span [innerHTML]="d().about.equipmentTab | rich"></span></h3>
            }
            <ul class="rows">
              @for (line of equipment(); track $index) {
                <li>
                  <span class="eyebrow">
                    @if (line.label) {
                      <span [innerHTML]="line.label | rich"></span>
                    }
                  </span>
                  <span class="value-text" [innerHTML]="line.value | rich"></span>
                </li>
              }
            </ul>
          </section>
        }

        @if (p().fields.length) {
          <!-- Lĩnh vực: các viên chữ (không còn dải chữ chạy) -->
          <section class="o-item card glass" data-a="0.17,0.8">
            @if (d().about.fieldsTab) {
              <h3 class="block-title"><span [innerHTML]="d().about.fieldsTab | rich"></span></h3>
            }
            <div class="fields">
              @for (field of p().fields; track $index) {
                <span class="field"><span [innerHTML]="field | rich"></span></span>
              }
            </div>
          </section>
        }

        <section class="o-item card glass xp" data-a="0.83,0.77" id="experience" appEdit="experience" appEditLabel="Kinh nghiệm" appEditAdd="experience/highlights" appEditAddLabel="Thêm thành tích">
          @if (e().title) {
            <h3 class="block-title"><span [innerHTML]="e().title | rich"></span></h3>
          }
          @if (e().intro) {
            <p class="xp-intro"><span [innerHTML]="e().intro | rich"></span></p>
          }
          <div class="stats">
            <div class="stat main">
              <span class="value" [appCountUp]="e().years"></span>
              <span class="eyebrow"><span [innerHTML]="e().yearsLabel | rich"></span></span>
            </div>
            @for (h of e().highlights; track $index) {
              <div class="stat" [appEdit]="'experience/highlights/' + $index" appEditLabel="thành tích">
                <span class="value" [appCountUp]="h.value"></span>
                <span class="eyebrow"><span [innerHTML]="h.label | rich"></span></span>
              </div>
            }
          </div>
        </section>
      </div>
    </section>
  `,
  styles: `
    /* ----- Bố cục xếp chồng (điện thoại, màn nhỏ, giảm chuyển động) ----- */
    .pin {
      width: min(100% - 48px, var(--max-width));
      margin-inline: auto;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      align-items: start;
    }
    .head { grid-column: 1 / -1; margin-bottom: clamp(16px, 4vw, 40px); }
    .bio { grid-column: 1 / -1; }

    /* ----- Bố cục quỹ đạo (máy tính): cảnh ghim, các thẻ đặt bằng transform theo quỹ đạo quanh hố đen ----- */
    :host(.orbit) .scene { height: 320vh; position: relative; }
    :host(.orbit) .pin {
      position: sticky;
      top: 0;
      width: 100%;
      height: 100vh;
      margin: 0;
      display: block;
      overflow: hidden;
    }
    :host(.orbit) .o-item {
      position: absolute;
      left: 0;
      top: 0;
      will-change: transform, opacity;
    }
    :host(.orbit) .head { text-align: center; margin: 0; width: min(92vw, 1200px); }
    :host(.orbit) .card { width: clamp(250px, 19vw, 320px); }
    :host(.orbit) .bio { width: clamp(340px, 27vw, 460px); }
    :host(.orbit) .xp { width: clamp(270px, 21vw, 340px); }

    /* ----- Đầu mục ----- */
    .caption {
      margin: 0 0 14px;
      font-size: 11px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--label);
    }
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: clamp(2.6rem, 7vw, 7rem);
      font-weight: 500;
      letter-spacing: 0.04em;
      line-height: 0.95;
      text-transform: uppercase;
      color: var(--text);
      text-shadow: 0 0 60px rgba(0, 0, 0, 0.6), 0 0 40px rgba(139, 92, 246, 0.35);
    }

    /* ----- Thẻ kính ----- */
    .card {
      padding: clamp(18px, 1.8vw, 26px);
      background: var(--orbit-card);
      border-color: var(--border-lit);
      backdrop-filter: blur(10px) saturate(150%);
      -webkit-backdrop-filter: blur(10px) saturate(150%);
    }
    .block-title {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 0 0 14px;
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--label);
    }
    .block-title::before { content: ''; width: 24px; height: 1px; background: var(--primary); box-shadow: var(--glow); flex: none; }
    .lead { margin: 0 0 10px; font-size: 0.92rem; line-height: 1.6; color: var(--muted); }
    .lead:first-of-type { font-size: clamp(1.05rem, 1.25vw, 1.25rem); line-height: 1.4; color: var(--text); }
    .lead:last-child { margin-bottom: 0; }

    .rows { list-style: none; margin: 0; padding: 0; display: grid; }
    .rows li {
      display: grid;
      gap: 2px;
      padding: 10px 0;
      border-bottom: 1px solid var(--border);
      font-size: 0.95rem;
    }
    .rows li:first-child { padding-top: 0; }
    .rows li:last-child { border-bottom: 0; padding-bottom: 0; }
    .rows a { color: var(--text); overflow-wrap: anywhere; transition: color var(--ease-ui); }
    .rows a:hover { color: var(--primary-light); }
    .value-text { font-weight: 500; }

    .fields { display: flex; flex-wrap: wrap; gap: 8px; }
    .field {
      padding: 7px 14px;
      border-radius: 999px;
      border: 1px solid var(--border-lit);
      background: var(--primary-soft);
      font-size: 0.85rem;
      font-weight: 500;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }

    .xp-intro { margin: 0 0 14px; color: var(--muted); font-size: 0.88rem; line-height: 1.5; }
    .stats {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 1px;
      overflow: hidden;
      border-radius: 16px;
      border: 1px solid var(--border);
      background: var(--border);
    }
    .stat { display: grid; gap: 6px; padding: 14px; background: var(--orbit-cell); }
    .stat:last-child:nth-child(odd) { grid-column: 1 / -1; }
    .value {
      font-family: var(--font-display);
      font-size: clamp(1.6rem, 2.2vw, 2.2rem);
      font-weight: 300;
      line-height: 1;
      font-variant-numeric: tabular-nums;
      color: var(--text);
    }
    .main .value { color: var(--primary-light); }

    @media (max-width: 767px) {
      .pin { grid-template-columns: 1fr; width: min(100% - 32px, var(--max-width)); }
      .title { font-size: clamp(2.6rem, 14vw, 4.5rem); }
    }
  `,
})
export class AboutComponent implements AfterViewInit {
  readonly d = inject(PortfolioService).data;
  readonly p = computed(() => this.d().profile);
  readonly e = computed(() => this.d().experience);
  readonly tel = computed(() => 'tel:' + this.p().phone.replace(/[^\d+]/g, ''));
  readonly orbit = useOrbitMode();

  /** "Máy ảnh: Sony A7 IV" → nhãn nhỏ "Máy ảnh" + "Sony A7 IV". Không có dấu ":" thì chỉ hiện chữ. */
  readonly equipment = computed(() =>
    this.p().equipment.map((line) => {
      const i = line.indexOf(':');
      return i > 0 && i < 40 ? { label: line.slice(0, i).trim(), value: line.slice(i + 1).trim() } : { label: '', value: line };
    }),
  );

  private readonly scene = viewChild.required<ElementRef<HTMLElement>>('scene');
  private readonly pin = viewChild.required<ElementRef<HTMLElement>>('pin');
  private readonly motion = useMotion();

  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;
    const scene = this.scene().nativeElement;
    const pin = this.pin().nativeElement;

    // Bố cục xếp chồng: các thẻ hiện dần lần lượt khi cuộn tới.
    const mm = gsap.matchMedia();
    mm.add('(max-width: 1099px), (max-height: 659px), (hover: none), (pointer: coarse)', () => {
      pin.querySelectorAll('.o-item').forEach((el, i) =>
        gsap.from(el, { opacity: 0, y: 40, scale: 1.06, duration: 0.8, delay: (i % 2) * 0.08, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 90%', once: true } }),
      );
    });
    this.motion.add(mm);

    // Bố cục quỹ đạo: mỗi khung hình đặt lại vị trí thẻ theo tiến độ cuộn + thời gian (GSAP ticker).
    let smooth = 0;
    let wasOrbit = false;
    const start = performance.now();
    const tick = () => {
      const items = Array.from(pin.querySelectorAll<HTMLElement>('.o-item'));
      if (!this.orbit()) {
        if (wasOrbit) unplace(items);
        wasOrbit = false;
        return;
      }
      const raw = sceneProgress(scene);
      if (raw === null) {
        // cảnh ở ngoài màn hình: ẩn hết (lúc quay lại sẽ bay vào / bị hút từ đúng chỗ)
        items.forEach((el) => (el.style.visibility = 'hidden'));
        wasOrbit = true;
        return;
      }
      wasOrbit = true;
      smooth += (raw - smooth) * (Math.abs(raw - smooth) > 0.6 ? 1 : 0.2);
      const { enter, hold, exit } = phases(smooth);
      tickHoleCam();
      const hole = holeScreen();
      const W = innerWidth;
      const H = innerHeight;
      const rx = 0.42 * W;
      const ry = 0.62 * H;
      const t = (performance.now() - start) / 1000;
      const sizes = items.map((el) => [el.offsetWidth, el.offsetHeight]);
      items.forEach((el, i) => {
        const [w, h] = sizes[i];
        let x: number;
        let y: number;
        if (el.dataset['a'] === 'head') {
          x = W / 2;
          y = Math.max(96 + h / 2, H * 0.17);
        } else {
          // chỗ đứng (phần màn hình) quanh vòm sáng, rồi trôi chậm dọc quỹ đạo elip quanh tâm hố đen
          // theo nhịp cuộn + nhấp nhô nhẹ theo thời gian
          const [sx, sy] = (el.dataset['a'] ?? '0.5,0.5').split(',').map(Number);
          const ex = (sx * W - hole.x) / rx;
          const ey = (sy * H - hole.y) / ry;
          const th = Math.atan2(ey, ex) - (hold - 0.5) * 0.14 + 0.015 * Math.sin(t * 0.5 + i * 1.9);
          const rr = Math.hypot(ex, ey);
          x = hole.x + rx * rr * Math.cos(th);
          y = hole.y + ry * rr * Math.sin(th);
        }
        x = clamp(x, w / 2 + 16, W - w / 2 - 16);
        y = clamp(y, 80 + h / 2, H - h / 2 - 12);
        place(el, w, h, flight(x, y, hole, enter, exit, i));
      });
    };
    gsap.ticker.add(tick);
    this.motion.add({ kill: () => gsap.ticker.remove(tick) });
  }
}
