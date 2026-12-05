import { AfterViewInit, Component, ElementRef, computed, inject, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, PlainPipe } from '../shared/rich-text';
import { CountUpDirective } from '../animations/count-up.directive';
import { loadGsap, loadSplitText, prefersReducedMotion, useMotion } from '../animations/motion';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { tickHoleCam } from '../shared/hole-camera';
import { phases, sceneProgress, unplace, useOrbitMode } from '../shared/orbit';
import { Swallow, holeNow } from '../shared/spaghetti';

/**
 * Giới thiệu — "zoom vào nửa trên hố đen": tiêu đề + 1 THẺ DUY NHẤT trôi trước vòm sáng, chia cột theo thứ tự
 * Tiểu sử → Lĩnh vực (kèm Kinh nghiệm) → Thiết bị → Liên hệ (địa điểm, email, điện thoại).
 * Máy tính (màn đủ lớn): cảnh ghim cao 320vh; từng ký tự / viên chữ / ô số bay vào từ bên phải,
 * cuối cảnh bị hố đen hút từng mảnh (kéo dài kiểu "mì ống", xoáy vào vùng đen bên trái) — xem shared/spaghetti.ts.
 * Điện thoại / màn nhỏ / giảm chuyển động: thẻ hiện bình thường, các cột xếp xuống dòng.
 * Phần trống thì ẩn. Mọi chữ sửa ở /admin.
 */
@Component({
  selector: 'app-about',
  imports: [RichPipe, PlainPipe, CountUpDirective, EditTargetDirective],
  host: { '[class.orbit]': 'orbit()' },
  template: `
    <section id="about" class="scene" [class.section]="!orbit()" #scene appEdit="about|profile:bio,equipment,fields,location,email,phone" appEditLabel="mục Giới thiệu">
      <div class="pin" #pin>
        <header class="o-item head" #head>
          @if (p().name) {
            <p class="caption"><span data-suck="chars" [innerHTML]="(p().name | plain) + ' · ' + (p().role | plain)"></span></p>
          }
          <h2 class="title"><span data-suck="chars" [innerHTML]="d().about.title | rich"></span></h2>
        </header>

        <div class="o-item about-card" #card>
          <div class="card-bg glass" data-suck="whole" data-suck-late></div>

          @if (p().bio.length) {
            <section class="col bio">
              @if (d().about.bioTab) {
                <h3 class="block-title"><span class="tick" data-suck="whole"></span><span data-suck="chars" [innerHTML]="d().about.bioTab | rich"></span></h3>
              }
              @for (paragraph of p().bio; track $index) {
                <p class="lead"><span data-suck="chars" [innerHTML]="paragraph | rich"></span></p>
              }
            </section>
          }

          <section class="col">
            @if (p().fields.length) {
              @if (d().about.fieldsTab) {
                <h3 class="block-title"><span class="tick" data-suck="whole"></span><span data-suck="chars" [innerHTML]="d().about.fieldsTab | rich"></span></h3>
              }
              <div class="fields">
                @for (field of p().fields; track $index) {
                  <span class="field" data-suck="whole"><span [innerHTML]="field | rich"></span></span>
                }
              </div>
            }
            <div class="xp" id="experience" appEdit="experience" appEditLabel="Kinh nghiệm" appEditAdd="experience/highlights" appEditAddLabel="Thêm thành tích">
              @if (e().title) {
                <h3 class="block-title"><span class="tick" data-suck="whole"></span><span data-suck="chars" [innerHTML]="e().title | rich"></span></h3>
              }
              @if (e().intro) {
                <p class="xp-intro"><span data-suck="chars" [innerHTML]="e().intro | rich"></span></p>
              }
              <div class="stats">
                <div class="stat main" data-suck="whole">
                  <span class="value" [appCountUp]="e().years"></span>
                  <span class="eyebrow"><span [innerHTML]="e().yearsLabel | rich"></span></span>
                </div>
                @for (h of e().highlights; track $index) {
                  <div class="stat" data-suck="whole" [appEdit]="'experience/highlights/' + $index" appEditLabel="thành tích">
                    <span class="value" [appCountUp]="h.value"></span>
                    <span class="eyebrow"><span [innerHTML]="h.label | rich"></span></span>
                  </div>
                }
              </div>
            </div>
          </section>

          @if (equipment().length) {
            <section class="col">
              @if (d().about.equipmentTab) {
                <h3 class="block-title"><span class="tick" data-suck="whole"></span><span data-suck="chars" [innerHTML]="d().about.equipmentTab | rich"></span></h3>
              }
              <ul class="rows">
                @for (line of equipment(); track $index) {
                  <li>
                    @if (line.label) {
                      <span class="eyebrow"><span data-suck="chars" [innerHTML]="line.label | rich"></span></span>
                    }
                    <span class="value-text"><span data-suck="chars" [innerHTML]="line.value | rich"></span></span>
                    <span class="rule" data-suck="whole"></span>
                  </li>
                }
              </ul>
            </section>
          }

          @if (p().location || p().email || p().phone) {
            <section class="col">
              <ul class="rows">
                @if (p().location) {
                  <li>
                    <span class="eyebrow"><span data-suck="chars" [innerHTML]="d().about.locationLabel | rich"></span></span>
                    <span data-suck="chars" [innerHTML]="p().location | rich"></span>
                    <span class="rule" data-suck="whole"></span>
                  </li>
                }
                @if (p().email) {
                  <li>
                    <span class="eyebrow"><span data-suck="chars" [innerHTML]="d().about.emailLabel | rich"></span></span>
                    <a [href]="'mailto:' + p().email"><span data-suck="chars" [textContent]="p().email | plain"></span></a>
                    <span class="rule" data-suck="whole"></span>
                  </li>
                }
                @if (p().phone) {
                  <li>
                    <span class="eyebrow"><span data-suck="chars" [innerHTML]="d().about.phoneLabel | rich"></span></span>
                    <a [href]="tel()"><span data-suck="chars" [textContent]="p().phone | plain"></span></a>
                    <span class="rule" data-suck="whole"></span>
                  </li>
                }
              </ul>
            </section>
          }
        </div>
      </div>
    </section>
  `,
  styles: `
    /* ----- Bố cục xếp chồng (điện thoại, màn nhỏ, giảm chuyển động) ----- */
    .pin { width: min(100% - 48px, var(--max-width)); margin-inline: auto; }
    .head { margin-bottom: clamp(24px, 4vw, 40px); }

    /* ----- Bố cục quỹ đạo (máy tính): cảnh ghim; tiêu đề + thẻ đặt bằng transform ----- */
    :host(.orbit) .scene { height: 320vh; position: relative; }
    :host(.orbit) .pin { position: sticky; top: 0; width: 100%; height: 100vh; margin: 0; overflow: hidden; }
    :host(.orbit) .o-item { position: absolute; left: 0; top: 0; margin: 0; }
    :host(.orbit) .head { text-align: center; width: min(92vw, 1200px); }
    :host(.orbit) .about-card { width: min(1240px, 100vw - 64px); }

    /* ----- Đầu mục ----- */
    .caption { margin: 0 0 14px; font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: var(--label); }
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: clamp(2.6rem, 6.4vw, 6.5rem);
      font-weight: 500;
      letter-spacing: 0.04em;
      line-height: 0.95;
      text-transform: uppercase;
      color: var(--text);
      text-shadow: 0 0 60px rgba(0, 0, 0, 0.6), 0 0 40px rgba(139, 92, 246, 0.35);
    }

    /* ----- Thẻ duy nhất: nền kính là 1 lớp riêng (để bị hút như 1 mảnh), nội dung chia cột ----- */
    .about-card {
      position: relative;
      isolation: isolate;
      display: flex;
      flex-wrap: wrap;
      gap: clamp(20px, 2.4vw, 40px);
      padding: clamp(22px, 2.4vw, 36px);
    }
    .card-bg {
      position: absolute;
      inset: 0;
      z-index: -1;
      background: var(--orbit-card);
      border-color: var(--border-lit);
      backdrop-filter: blur(10px) saturate(150%);
      -webkit-backdrop-filter: blur(10px) saturate(150%);
    }
    .col { flex: 1 1 220px; min-width: 0; }
    .bio { flex: 1.4 1 300px; }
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
    .tick { display: block; width: 24px; height: 1px; background: var(--primary); box-shadow: var(--glow); flex: none; }
    .lead { margin: 0 0 10px; font-size: 0.92rem; line-height: 1.6; color: var(--muted); }
    .lead:first-of-type { font-size: clamp(1.02rem, 1.2vw, 1.2rem); line-height: 1.45; color: var(--text); }

    .fields { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 22px; }
    .field {
      display: inline-block;
      padding: 6px 13px;
      border-radius: 999px;
      border: 1px solid var(--border-lit);
      font-size: 0.8rem;
      font-weight: 500;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .xp-intro { margin: 0 0 12px; color: var(--muted); font-size: 0.86rem; line-height: 1.5; }
    .stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
    .stat { display: grid; gap: 5px; padding: 12px; border-radius: 12px; border: 1px solid var(--border); background: var(--orbit-cell); }
    .stat:last-child:nth-child(odd) { grid-column: 1 / -1; }
    .value {
      font-family: var(--font-display);
      font-size: clamp(1.4rem, 1.9vw, 2rem);
      font-weight: 300;
      line-height: 1;
      font-variant-numeric: tabular-nums;
      color: var(--text);
    }
    .main .value { color: var(--primary-light); }

    .rows { list-style: none; margin: 0; padding: 0; display: grid; }
    .rows li { position: relative; display: grid; gap: 3px; padding: 11px 0; font-size: 0.95rem; }
    .rows li:first-child { padding-top: 0; }
    .rule { position: absolute; left: 0; right: 0; bottom: 0; height: 1px; background: var(--border); }
    .rows li:last-child .rule { display: none; }
    .rows a { color: var(--text); overflow-wrap: anywhere; transition: color var(--ease-ui); }
    .rows a:hover { color: var(--primary-light); }
    .value-text { font-weight: 500; }

    @media (max-width: 767px) {
      .pin { width: min(100% - 32px, var(--max-width)); }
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
  private readonly headRef = viewChild.required<ElementRef<HTMLElement>>('head');
  private readonly cardRef = viewChild.required<ElementRef<HTMLElement>>('card');
  private readonly motion = useMotion();

  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const [{ gsap }, SplitText] = await Promise.all([loadGsap(), loadSplitText()]);
    if (this.motion.destroyed) return;
    const scene = this.scene().nativeElement;
    const pin = this.pin().nativeElement;
    const head = this.headRef().nativeElement;
    const card = this.cardRef().nativeElement;

    // Bố cục xếp chồng: tiêu đề + thẻ bay vào từ bên phải khi cuộn tới.
    const mm = gsap.matchMedia();
    mm.add('(max-width: 1099px), (max-height: 659px), (hover: none), (pointer: coarse)', () => {
      [head, card].forEach((el) =>
        gsap.from(el, { opacity: 0, x: () => innerWidth * 0.5, rotate: 4, duration: 0.9, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 90%', once: true } }),
      );
    });
    this.motion.add(mm);

    // Bố cục quỹ đạo: mỗi khung hình đặt vị trí tiêu đề + thẻ, rồi các mảnh tự bay vào / bị hút (GSAP ticker).
    const swallows = [new Swallow(head, SplitText), new Swallow(card, SplitText)];
    const onResize = () => swallows.forEach((s) => s.invalidate());
    addEventListener('resize', onResize, { passive: true });
    let smooth = 0;
    let wasOrbit = false;
    const start = performance.now();
    const tick = () => {
      const items = [head, card];
      if (!this.orbit()) {
        if (wasOrbit) {
          swallows.forEach((s) => s.destroy());
          unplace(items);
        }
        wasOrbit = false;
        return;
      }
      wasOrbit = true;
      const raw = sceneProgress(scene);
      if (raw === null) {
        items.forEach((el) => (el.style.visibility = 'hidden'));
        return;
      }
      items.forEach((el) => (el.style.visibility = ''));
      smooth += (raw - smooth) * (Math.abs(raw - smooth) > 0.6 ? 1 : 0.2);
      const { enter, exit } = phases(smooth);
      tickHoleCam();
      const hole = holeNow();
      const W = innerWidth;
      const H = innerHeight;
      const t = (performance.now() - start) / 1000;
      // tiêu đề trên cùng; thẻ nằm giữa khoảng còn lại, trôi nhẹ như đang bay trên quỹ đạo
      const hx = (W - head.offsetWidth) / 2;
      const hy = Math.max(88, H * 0.09);
      const headBottom = hy + head.offsetHeight;
      const cw = card.offsetWidth;
      const ch = card.offsetHeight;
      const cx = (W - cw) / 2 + Math.sin(t * 0.35) * 8;
      const cy = Math.max(headBottom + 20, headBottom + (H - headBottom - ch) / 2) + Math.sin(t * 0.5 + 1) * 6;
      head.style.transform = `translate3d(${hx.toFixed(1)}px, ${hy.toFixed(1)}px, 0)`;
      card.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0)`;
      // khung ghim chưa chạm / đã rời đỉnh màn hình → cộng phần lệch để mảnh tính đúng chỗ trên màn hình
      const top = pin.getBoundingClientRect().top;
      swallows[0].frame(hx, top + hy, enter, exit, hole, W, H);
      swallows[1].frame(cx, top + cy, enter, exit, hole, W, H);
    };
    gsap.ticker.add(tick);
    this.motion.add({
      kill: () => {
        gsap.ticker.remove(tick);
        removeEventListener('resize', onResize);
        swallows.forEach((s) => s.destroy());
      },
    });
  }
}
