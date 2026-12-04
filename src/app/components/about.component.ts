import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, PlainPipe, stripRich } from '../shared/rich-text';
import { RevealDirective } from '../animations/reveal.directive';
import { CountUpDirective } from '../animations/count-up.directive';

type AboutTab = 'bio' | 'equipment' | 'fields' | 'experience';

/**
 * Giới thiệu: ảnh đại diện (trái) + thẻ kính (phải) chia 4 thẻ: Tiểu sử · Thiết bị · Lĩnh vực · Kinh nghiệm.
 * Ảnh đại diện hợp nhất là ảnh đã TÁCH NỀN (PNG/WebP trong suốt) — có quầng sáng tím phía sau,
 * phần đáy ảnh mờ dần. Ảnh có nền thường vẫn hiển thị đẹp (bo góc).
 */
import { EditedImgComponent } from '../shared/edited-img.component';
@Component({
  selector: 'app-about',
  imports: [RichPipe, PlainPipe, RevealDirective, CountUpDirective, EditedImgComponent],
  template: `
    <section id="about" class="section">
      <div class="container">
        <div class="intro" appReveal="stagger">
          <div class="portrait">
            <span class="halo"></span>
            @if (p().avatar) {
              <app-img class="avatar" [src]="p().avatar" [alt]="p().name | plain" fit="cover" [width]="420" [height]="525" loading="lazy" />
            } @else {
              <div class="avatar initials">{{ initials() }}</div>
            }
          </div>

          <div class="bio glass">
            <h2 class="section-title"><span [innerHTML]="d().about.title | rich"></span></h2>

            <!-- 4 thẻ: Tiểu sử · Thiết bị · Lĩnh vực · Kinh nghiệm -->
            <div class="tabs" role="tablist">
              @for (t of tabs(); track t.id) {
                <button
                  type="button"
                  role="tab"
                  class="tab"
                  [id]="'about-tab-' + t.id"
                  [class.active]="current() === t.id"
                  [attr.aria-selected]="current() === t.id"
                  aria-controls="about-panel"
                  (click)="select(t.id)"
                >
                  <span [innerHTML]="t.label | rich"></span>
                </button>
              }
            </div>

            <div class="panel" id="about-panel" role="tabpanel" [attr.aria-labelledby]="'about-tab-' + current()" #panel>
              @switch (current()) {
                @case ('bio') {
                  @for (paragraph of p().bio; track $index) {
                    <p><span [innerHTML]="paragraph | rich"></span></p>
                  }
                  @if (p().location || p().email || p().phone) {
                    <ul class="info">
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
                  }
                }
                @case ('equipment') {
                  <ul class="list">
                    @for (line of equipment(); track $index) {
                      <li>
                        @if (line.label) {
                          <span class="eyebrow"><span [innerHTML]="line.label | rich"></span></span>
                        }
                        <span [innerHTML]="line.value | rich"></span>
                      </li>
                    }
                  </ul>
                }
                @case ('fields') {
                  <div class="fields">
                    @for (field of p().fields; track $index) {
                      <span class="chip"><span [innerHTML]="field | rich"></span></span>
                    }
                  </div>
                }
                @case ('experience') {
                  <div id="experience">
                    @if (e().intro) {
                      <p><span [innerHTML]="e().intro | rich"></span></p>
                    }
                    <div class="stats">
                      <div class="stat main">
                        <span class="eyebrow"><span [innerHTML]="e().yearsLabel | rich"></span></span>
                        <span class="value" [appCountUp]="e().years"></span>
                      </div>
                      @for (h of e().highlights; track $index) {
                        <div class="stat">
                          <span class="eyebrow"><span [innerHTML]="h.label | rich"></span></span>
                          <span class="value" [appCountUp]="h.value"></span>
                        </div>
                      }
                    </div>
                  </div>
                }
              }
            </div>
          </div>
        </div>
      </div>
    </section>
  `,
  styles: `
    .intro {
      display: grid;
      grid-template-columns: minmax(260px, 5fr) 7fr;
      gap: clamp(28px, 5vw, 64px);
      align-items: center;
    }

    /* ----- Ảnh đại diện ----- */
    .portrait {
      position: relative;
      display: grid;
      place-items: end center;
      isolation: isolate;
    }
    .halo {
      position: absolute;
      left: 50%;
      top: 55%;
      z-index: -1;
      width: 120%;
      aspect-ratio: 1;
      translate: -50% -50%;
      border-radius: 50%;
      background: radial-gradient(closest-side, var(--halo), var(--halo-mid) 45%, var(--halo-low) 75%, transparent);
      pointer-events: none;
    }
    .avatar {
      display: block;
      width: 100%;
      max-width: 420px;
      height: auto;
      aspect-ratio: 4 / 5;
      object-fit: cover;
      object-position: center top;
      border-radius: var(--radius);
      /* đáy ảnh mờ dần → hợp với ảnh đã tách nền */
      -webkit-mask-image: linear-gradient(180deg, #000 72%, transparent 100%);
      mask-image: linear-gradient(180deg, #000 72%, transparent 100%);
      filter: drop-shadow(var(--portrait-shadow));
    }
    .initials {
      display: grid;
      place-items: center;
      font-size: clamp(4rem, 9vw, 6rem);
      font-weight: 800;
      color: var(--text);
      background: var(--glass);
      border: 1px solid var(--border);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
    }

    /* ----- Thẻ giới thiệu ----- */
    .bio { padding: clamp(28px, 4vw, 44px); }
    .bio .section-title { margin-bottom: 20px; }
    .tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding-bottom: 20px;
      margin-bottom: 22px;
      border-bottom: 1px solid var(--border);
    }
    .tab {
      padding: 8px 16px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.025);
      color: var(--muted);
      font: inherit;
      font-size: 0.9rem;
      font-weight: 600;
      cursor: pointer;
      transition: border-color 0.2s, box-shadow 0.2s, color 0.2s;
    }
    .tab:hover { border-color: var(--border-strong); box-shadow: var(--hover-glow); color: var(--text); }
    .tab.active {
      color: var(--text);
      border-color: transparent;
      background: linear-gradient(135deg, var(--primary-deep), var(--primary-light));
      box-shadow: var(--glow);
    }
    /* giữ chiều cao tối thiểu để đổi thẻ ít bị nhảy */
    .panel { min-height: 210px; }
    .panel p { color: var(--muted); margin: 0 0 14px; }
    .info {
      list-style: none;
      display: grid;
      gap: 12px;
      margin: 22px 0 0;
      padding: 20px 0 0;
      border-top: 1px solid var(--border);
    }
    .info li { display: flex; gap: 12px; align-items: baseline; flex-wrap: wrap; }
    .info .eyebrow { min-width: 96px; }

    .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
    .list li {
      display: grid;
      gap: 4px;
      padding: 14px 18px;
      border-radius: 14px;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.02);
    }
    .fields { display: flex; flex-wrap: wrap; gap: 10px; }
    .fields .chip { font-size: 0.95rem; padding: 8px 16px; }

    /* ----- Kinh nghiệm (thẻ thứ 4) ----- */
    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 12px;
      margin-top: 6px;
    }
    .stat {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 12px;
      padding: 20px;
      border-radius: 14px;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.02);
    }
    .stat.main { border-color: var(--border-strong); box-shadow: var(--glow); }
    .value {
      font-size: 2.3rem;
      font-weight: 800;
      line-height: 1;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
    }
    .main .value { color: var(--primary-light); }

    @media (max-width: 820px) {
      .intro { grid-template-columns: 1fr; }
      .portrait { max-width: 340px; width: 100%; justify-self: center; }
    }
  `,
})
export class AboutComponent {
  readonly d = inject(PortfolioService).data;
  readonly p = computed(() => this.d().profile);
  readonly e = computed(() => this.d().experience);
  readonly tel = computed(() => 'tel:' + this.p().phone.replace(/[^\d+]/g, ''));
  readonly initials = computed(() =>
    stripRich(this.p().name)
      .split(' ')
      .filter(Boolean)
      .map((w) => w[0])
      .slice(-2)
      .join('')
      .toUpperCase(),
  );

  /** Các thẻ có nội dung (thẻ trống thì ẩn). Kinh nghiệm luôn có. */
  readonly tabs = computed(() => {
    const d = this.d();
    const all: { id: AboutTab; label: string; show: boolean }[] = [
      { id: 'bio', label: d.about.bioTab, show: d.profile.bio.length > 0 || !!(d.profile.location || d.profile.email || d.profile.phone) },
      { id: 'equipment', label: d.about.equipmentTab, show: d.profile.equipment.length > 0 },
      { id: 'fields', label: d.about.fieldsTab, show: d.profile.fields.length > 0 },
      { id: 'experience', label: d.experience.title, show: true },
    ];
    return all.filter((t) => t.show && t.label);
  });
  private readonly active = signal<AboutTab>('bio');
  readonly current = computed<AboutTab>(() => {
    const tabs = this.tabs();
    return tabs.some((t) => t.id === this.active()) ? this.active() : (tabs[0]?.id ?? 'experience');
  });

  /** "Máy ảnh: Sony A7 IV" → nhãn nhỏ "Máy ảnh" + "Sony A7 IV". Không có dấu ":" thì chỉ hiện chữ. */
  readonly equipment = computed(() =>
    this.p().equipment.map((line) => {
      const i = line.indexOf(':');
      return i > 0 && i < 40 ? { label: line.slice(0, i).trim(), value: line.slice(i + 1).trim() } : { label: '', value: line };
    }),
  );

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly motion = useMotion();

  select(id: AboutTab): void {
    if (id === this.current()) return;
    this.active.set(id);
    this.animatePanel();
  }

  /** Đổi thẻ: nội dung mới trượt lên + hiện dần (GSAP, chỉ transform + opacity). */
  private async animatePanel(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    await new Promise(requestAnimationFrame); // chờ Angular vẽ nội dung thẻ mới
    const el = this.panel()?.nativeElement;
    if (!el || this.motion.destroyed) return;
    const items = el.querySelectorAll(':scope > *, :scope > * > li, .stat, .chip');
    gsap.killTweensOf(items);
    this.motion.add(gsap.fromTo(items, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.45, stagger: 0.04, ease: 'power3.out', clearProps: 'transform,opacity' }));
  }
}
