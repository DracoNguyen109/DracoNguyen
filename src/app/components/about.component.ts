import { Component, computed, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, PlainPipe, stripRich } from '../shared/rich-text';
import { RevealDirective } from '../animations/reveal.directive';
import { CountUpDirective } from '../animations/count-up.directive';

/**
 * Giới thiệu: ảnh đại diện (trái) + thẻ kính (phải) hiện lần lượt từ trên xuống: Tiểu sử · Thiết bị · Lĩnh vực · Kinh nghiệm.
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

            <!-- Tiểu sử · Thiết bị · Lĩnh vực · Kinh nghiệm: hiện hết, xếp từ trên xuống (phần trống thì ẩn) -->
            <div class="blocks">
              @if (show().bio) {
                <section class="block">
                  @if (d().about.bioTab) {
                    <h3 class="block-title"><span [innerHTML]="d().about.bioTab | rich"></span></h3>
                  }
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
                </section>
              }
              @if (show().equipment) {
                <section class="block">
                  @if (d().about.equipmentTab) {
                    <h3 class="block-title"><span [innerHTML]="d().about.equipmentTab | rich"></span></h3>
                  }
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
                </section>
              }
              @if (show().fields) {
                <section class="block">
                  @if (d().about.fieldsTab) {
                    <h3 class="block-title"><span [innerHTML]="d().about.fieldsTab | rich"></span></h3>
                  }
                  <div class="fields">
                    @for (field of p().fields; track $index) {
                      <span class="chip"><span [innerHTML]="field | rich"></span></span>
                    }
                  </div>
                </section>
              }
              <section class="block" id="experience">
                @if (e().title) {
                  <h3 class="block-title"><span [innerHTML]="e().title | rich"></span></h3>
                }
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
              </section>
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
      align-items: start;
    }

    /* ----- Ảnh đại diện ----- */
    .portrait {
      /* nội dung bên phải dài → ảnh đại diện dính theo khi cuộn (máy tính) */
      position: sticky;
      top: 96px;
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
    .blocks { display: grid; gap: 28px; }
    .block + .block { padding-top: 26px; border-top: 1px solid var(--border); }
    .block-title {
      margin: 0 0 14px;
      font-size: 1.15rem;
      font-weight: 800;
      letter-spacing: -0.01em;
      color: var(--text);
    }
    .block p { color: var(--muted); margin: 0 0 14px; }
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

    /* ----- Kinh nghiệm ----- */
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
      .portrait { position: relative; top: auto; max-width: 340px; width: 100%; justify-self: center; }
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

  /** Phần nào có nội dung thì hiện (Kinh nghiệm luôn hiện). */
  readonly show = computed(() => {
    const p = this.p();
    return {
      bio: p.bio.length > 0 || !!(p.location || p.email || p.phone),
      equipment: p.equipment.length > 0,
      fields: p.fields.length > 0,
    };
  });

  /** "Máy ảnh: Sony A7 IV" → nhãn nhỏ "Máy ảnh" + "Sony A7 IV". Không có dấu ":" thì chỉ hiện chữ. */
  readonly equipment = computed(() =>
    this.p().equipment.map((line) => {
      const i = line.indexOf(':');
      return i > 0 && i < 40 ? { label: line.slice(0, i).trim(), value: line.slice(i + 1).trim() } : { label: '', value: line };
    }),
  );
}
