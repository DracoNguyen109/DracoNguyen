import { Component, computed, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, PlainPipe, stripRich } from '../shared/rich-text';
import { RevealDirective } from '../animations/reveal.directive';
import { CountUpDirective } from '../animations/count-up.directive';

/**
 * Giới thiệu: ảnh đại diện (trái) + tiểu sử (phải), bên dưới là Kinh nghiệm.
 * Ảnh đại diện hợp nhất là ảnh đã TÁCH NỀN (PNG/WebP trong suốt) — có quầng sáng tím phía sau,
 * phần đáy ảnh mờ dần. Ảnh có nền thường vẫn hiển thị đẹp (bo góc).
 */
@Component({
  selector: 'app-about',
  imports: [RichPipe, PlainPipe, RevealDirective, CountUpDirective],
  template: `
    <section id="about" class="section">
      <div class="container">
        <div class="intro" appReveal="stagger">
          <div class="portrait">
            <span class="halo"></span>
            @if (p().avatar) {
              <img class="avatar" [src]="p().avatar" [alt]="p().name | plain" width="420" height="525" loading="lazy" decoding="async" />
            } @else {
              <div class="avatar initials">{{ initials() }}</div>
            }
          </div>

          <div class="bio glass">
            <h2 class="section-title"><span [innerHTML]="d().about.title | rich"></span></h2>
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
          </div>
        </div>

        <!-- Kinh nghiệm (nằm dưới phần giới thiệu) -->
        <div id="experience" class="experience">
          <h3 class="sub" appReveal><span [innerHTML]="e().title | rich"></span></h3>
          @if (e().intro) {
            <p class="sub-intro" appReveal [revealDelay]="0.1"><span [innerHTML]="e().intro | rich"></span></p>
          }
          <div class="stats" appReveal="stagger">
            <div class="stat glass main">
              <span class="eyebrow"><span [innerHTML]="e().yearsLabel | rich"></span></span>
              <span class="value" [appCountUp]="e().years"></span>
            </div>
            @for (h of e().highlights; track $index) {
              <div class="stat glass">
                <span class="eyebrow"><span [innerHTML]="h.label | rich"></span></span>
                <span class="value" [appCountUp]="h.value"></span>
              </div>
            }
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

    /* ----- Tiểu sử ----- */
    .bio { padding: clamp(28px, 4vw, 44px); }
    .bio p { color: var(--muted); margin: 0 0 14px; }
    .info {
      list-style: none;
      display: grid;
      gap: 12px;
      margin: 26px 0 0;
      padding: 22px 0 0;
      border-top: 1px solid var(--border);
    }
    .info li { display: flex; gap: 12px; align-items: baseline; flex-wrap: wrap; }
    .info .eyebrow { min-width: 96px; }

    /* ----- Kinh nghiệm ----- */
    .experience { margin-top: clamp(56px, 8vw, 96px); }
    .sub {
      margin: 0;
      font-size: clamp(1.5rem, 3vw, 2rem);
      font-weight: 800;
      letter-spacing: -0.02em;
    }
    .sub-intro { color: var(--muted); margin: 8px 0 0; max-width: 640px; }
    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 16px;
      margin-top: 28px;
    }
    .stat {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 26px 24px;
    }
    .stat.main {
      border-color: var(--border-strong);
      box-shadow: var(--glass-shadow), var(--glow);
    }
    .value {
      font-size: 2.6rem;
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
}
