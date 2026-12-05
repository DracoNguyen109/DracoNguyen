import { AfterViewInit, Component, ElementRef, computed, inject, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, PlainPipe, stripRich } from '../shared/rich-text';
import { CountUpDirective } from '../animations/count-up.directive';
import { loadGsap, loadSplitText, prefersReducedMotion, useMotion } from '../animations/motion';
import { EditedImgComponent } from '../shared/edited-img.component';
import { EditTargetDirective } from '../shared/edit-target.directive';

/**
 * Giới thiệu — bố cục "tạp chí ảnh" + hiệu ứng điện ảnh (GSAP + ScrollTrigger, chỉ transform/opacity):
 *  - Ảnh đại diện (trái, dính theo khi cuộn trên máy tính) trong khung ngắm máy ảnh: 2 lá "màn trập"
 *    mở ra để lộ ảnh, 4 góc khung ngắm thu vào, ảnh trôi chậm (parallax).
 *  - Tiêu đề hiện từng chữ; tiểu sử "sáng dần từng từ" theo nhịp cuộn (như rửa ảnh trong phòng tối).
 *  - Thiết bị: từng dòng trượt vào kèm vạch kẻ chạy ngang. Lĩnh vực: dải chữ chạy vô tận như cuộn phim.
 *  - Kinh nghiệm: thẻ số hiện lần lượt + đếm số.
 * Mọi nội dung lấy từ dữ liệu (profile + about + experience), sửa ở /admin. Phần trống thì ẩn.
 */
@Component({
  selector: 'app-about',
  imports: [RichPipe, PlainPipe, CountUpDirective, EditedImgComponent, EditTargetDirective],
  host: { '[class.static]': 'static' },
  template: `
    <section id="about" class="section" #root appEdit="about|profile:avatar,bio,equipment,fields,location,email,phone" appEditLabel="mục Giới thiệu">
      <div class="container layout">
        <!-- Ảnh đại diện trong khung ngắm -->
        <div class="portrait">
          <span class="halo"></span>
          <div class="viewfinder">
            <div class="frame">
              @if (p().avatar) {
                <app-img class="avatar" [src]="p().avatar" [alt]="p().name | plain" fit="cover" [width]="420" [height]="525" loading="lazy" />
              } @else {
                <div class="avatar initials">{{ initials() }}</div>
              }
              <span class="shutter top"></span>
              <span class="shutter bottom"></span>
            </div>
            <span class="corner tl"></span>
            <span class="corner tr"></span>
            <span class="corner bl"></span>
            <span class="corner br"></span>
          </div>
          @if (p().name) {
            <p class="caption"><span [innerHTML]="p().name | rich"></span> · <span [innerHTML]="p().role | rich"></span></p>
          }
        </div>

        <!-- Nội dung xếp từ trên xuống -->
        <div class="story">
          <h2 class="title"><span class="split" [innerHTML]="d().about.title | rich"></span></h2>

          @if (show().bio) {
            <section class="block">
              @if (d().about.bioTab) {
                <h3 class="block-title"><span [innerHTML]="d().about.bioTab | rich"></span></h3>
              }
              <div class="bio">
                @for (paragraph of p().bio; track $index) {
                  <p class="lead"><span [innerHTML]="paragraph | rich"></span></p>
                }
              </div>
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
              <ul class="gear">
                @for (line of equipment(); track $index) {
                  <li>
                    <span class="gear-label eyebrow">
                      @if (line.label) {
                        <span [innerHTML]="line.label | rich"></span>
                      }
                    </span>
                    <span class="gear-value" [innerHTML]="line.value | rich"></span>
                    <span class="gear-line"></span>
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
              <!-- Dải chữ chạy vô tận (cuộn phim); bản sao thứ 2 chỉ để nối vòng, trình đọc màn hình bỏ qua -->
              <div class="marquee">
                <div class="track">
                  @for (copy of [0, 1]; track copy) {
                    <div class="run" [attr.aria-hidden]="copy === 1 ? 'true' : null">
                      @for (field of p().fields; track $index) {
                        <span class="field"><span [innerHTML]="field | rich"></span></span>
                        <span class="dot"></span>
                      }
                    </div>
                  }
                </div>
              </div>
            </section>
          }

          <section class="block" id="experience" appEdit="experience" appEditLabel="Kinh nghiệm" appEditAdd="experience/highlights" appEditAddLabel="Thêm thành tích">
            @if (e().title) {
              <h3 class="block-title"><span [innerHTML]="e().title | rich"></span></h3>
            }
            @if (e().intro) {
              <p class="muted-text"><span [innerHTML]="e().intro | rich"></span></p>
            }
            <div class="stats">
              <div class="stat main">
                <span class="eyebrow"><span [innerHTML]="e().yearsLabel | rich"></span></span>
                <span class="value" [appCountUp]="e().years"></span>
              </div>
              @for (h of e().highlights; track $index) {
                <div class="stat" [appEdit]="'experience/highlights/' + $index" appEditLabel="thành tích">
                  <span class="eyebrow"><span [innerHTML]="h.label | rich"></span></span>
                  <span class="value" [appCountUp]="h.value"></span>
                </div>
              }
            </div>
          </section>
        </div>
      </div>
    </section>
  `,
  styles: `
    .layout {
      display: grid;
      grid-template-columns: minmax(260px, 5fr) 7fr;
      gap: clamp(32px, 6vw, 88px);
      align-items: start;
    }

    /* ----- Ảnh đại diện trong khung ngắm ----- */
    .portrait {
      position: sticky;
      top: 104px;
      isolation: isolate;
    }
    .halo {
      position: absolute;
      left: 50%;
      top: 48%;
      z-index: -1;
      width: 125%;
      aspect-ratio: 1;
      translate: -50% -50%;
      border-radius: 50%;
      background: radial-gradient(closest-side, var(--halo), var(--halo-mid) 45%, var(--halo-low) 75%, transparent);
      pointer-events: none;
    }
    .viewfinder {
      position: relative;
      max-width: 420px;
      margin-inline: auto;
      padding: 14px;
    }
    .frame {
      position: relative;
      overflow: hidden;
      aspect-ratio: 4 / 5;
      border-radius: calc(var(--radius) - 4px);
    }
    .avatar {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center top;
      /* đáy ảnh mờ dần → hợp với ảnh đã tách nền */
      -webkit-mask-image: linear-gradient(180deg, #000 74%, transparent 100%);
      mask-image: linear-gradient(180deg, #000 74%, transparent 100%);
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
    }
    /* 2 lá màn trập: mặc định thu hết (scaleY 0); GSAP đặt về 1 rồi mở ra → JS lỗi thì ảnh vẫn hiện */
    .shutter {
      position: absolute;
      left: 0;
      right: 0;
      height: 50.5%;
      background: linear-gradient(180deg, var(--surface), var(--bg));
      transform: scaleY(0);
      pointer-events: none;
    }
    .shutter.top { top: 0; transform-origin: top; border-bottom: 1px solid var(--primary-light); }
    .shutter.bottom { bottom: 0; transform-origin: bottom; border-top: 1px solid var(--primary-light); }
    /* 4 góc khung ngắm */
    .corner {
      position: absolute;
      width: 28px;
      height: 28px;
      border: 0 solid var(--primary-light);
      filter: drop-shadow(0 0 6px var(--primary-soft));
      pointer-events: none;
    }
    .corner.tl { top: 0; left: 0; border-top-width: 2px; border-left-width: 2px; border-top-left-radius: 10px; }
    .corner.tr { top: 0; right: 0; border-top-width: 2px; border-right-width: 2px; border-top-right-radius: 10px; }
    .corner.bl { bottom: 0; left: 0; border-bottom-width: 2px; border-left-width: 2px; border-bottom-left-radius: 10px; }
    .corner.br { bottom: 0; right: 0; border-bottom-width: 2px; border-right-width: 2px; border-bottom-right-radius: 10px; }
    .caption {
      margin: 14px 0 0;
      text-align: center;
      font-size: 0.78rem;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--muted);
    }

    /* ----- Nội dung ----- */
    .story { min-width: 0; } /* dải chữ chạy rất dài không được đẩy rộng cột */
    .title {
      margin: 0 0 clamp(26px, 4vw, 40px);
      font-size: clamp(2.4rem, 6vw, 4.4rem);
      font-weight: 800;
      letter-spacing: -0.04em;
      line-height: 1;
    }
    .block { padding: clamp(24px, 3.5vw, 34px) 0; border-top: 1px solid var(--border); }
    .block-title {
      margin: 0 0 18px;
      font-size: 0.78rem;
      font-weight: 700;
      letter-spacing: 0.2em;
      text-transform: uppercase;
      color: var(--primary-light);
    }
    .lead {
      margin: 0 0 16px;
      font-size: clamp(1.15rem, 2vw, 1.45rem);
      line-height: 1.55;
      font-weight: 500;
      letter-spacing: -0.01em;
      color: var(--text);
    }
    .muted-text { color: var(--muted); margin: 0 0 18px; }
    .info {
      list-style: none;
      display: grid;
      gap: 12px;
      margin: 22px 0 0;
      padding: 0;
    }
    .info li { display: flex; gap: 12px; align-items: baseline; flex-wrap: wrap; }
    .info .eyebrow { min-width: 96px; }

    /* Thiết bị: dạng bảng thông số, vạch kẻ chạy ngang */
    .gear { list-style: none; margin: 0; padding: 0; display: grid; }
    .gear li {
      position: relative;
      display: grid;
      grid-template-columns: minmax(90px, 0.35fr) 1fr;
      gap: 6px 20px;
      align-items: baseline;
      padding: 14px 0;
    }
    .gear-value { font-size: 1.05rem; font-weight: 600; }
    .gear-line {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 1px;
      background: linear-gradient(90deg, var(--primary-light), var(--border) 40%, transparent);
      transform-origin: left;
    }

    /* Lĩnh vực: dải chữ chạy như cuộn phim */
    /* mục Giới thiệu cắt phần tràn ngang (dải chữ chạy lúc chờ hiệu ứng trượt vào) */
    #about { overflow-x: clip; }
    .marquee {
      overflow: hidden;
      -webkit-mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
      mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
    }
    .track { display: flex; width: max-content; }
    .run { display: flex; align-items: center; flex: none; }
    .field {
      padding: 0 18px;
      font-size: clamp(1.4rem, 3vw, 2.1rem);
      font-weight: 800;
      letter-spacing: -0.02em;
      white-space: nowrap;
      color: var(--text);
    }
    /* chữ xen kẽ: đặc trắng / viền tím rỗng */
    .run .field:nth-of-type(even) {
      color: transparent;
      -webkit-text-stroke: 1px var(--primary-light);
    }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--primary); box-shadow: var(--glow); flex: none; }
    /* Giảm chuyển động: không chạy, xuống dòng bình thường, bỏ bản sao */
    :host(.static) .marquee { -webkit-mask-image: none; mask-image: none; }
    :host(.static) .track { width: auto; }
    :host(.static) .run { flex-wrap: wrap; row-gap: 10px; }
    :host(.static) .run[aria-hidden] { display: none; }

    /* Kinh nghiệm */
    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 12px;
    }
    .stat {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 14px;
      padding: 22px;
      border-radius: 16px;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.02);
      transition: border-color 0.25s, box-shadow 0.25s;
    }
    .stat:hover { border-color: var(--border-strong); box-shadow: var(--hover-glow); }
    .stat.main { border-color: var(--border-strong); box-shadow: var(--glow); }
    .value {
      font-size: 2.4rem;
      font-weight: 800;
      line-height: 1;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
    }
    .main .value { color: var(--primary-light); }

    @media (max-width: 820px) {
      .layout { grid-template-columns: 1fr; }
      .portrait { position: relative; top: auto; max-width: 340px; width: 100%; justify-self: center; }
    }
  `,
})
export class AboutComponent implements AfterViewInit {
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

  /** Người dùng bật "giảm chuyển động": không có hiệu ứng, dải chữ hiện tĩnh. */
  readonly static = prefersReducedMotion();
  private readonly root = viewChild.required<ElementRef<HTMLElement>>('root');
  private readonly motion = useMotion();

  async ngAfterViewInit(): Promise<void> {
    if (this.static) return;
    const [{ gsap }, SplitText] = await Promise.all([loadGsap(), loadSplitText()]);
    const root = this.root().nativeElement;
    if (this.motion.destroyed) return;

    this.motion.add(
      gsap.context(() => {
        const q = (sel: string) => Array.from(root.querySelectorAll<HTMLElement>(sel));
        const once = (el: Element | null, start = 'top 85%') => ({ trigger: el, start, once: true });

        // 1) Khung ngắm: 4 góc thu vào, màn trập mở, ảnh phóng nhẹ rồi về đúng cỡ.
        const shutters = q('.shutter');
        gsap.set(shutters, { scaleY: 1 });
        gsap
          .timeline({ scrollTrigger: once(root.querySelector('.portrait'), 'top 80%') })
          .from(q('.corner'), { opacity: 0, scale: 1.6, duration: 0.6, ease: 'power3.out', stagger: 0.05 })
          .to(shutters, { scaleY: 0, duration: 0.9, ease: 'expo.inOut' }, 0.15)
          .from(q('.frame .avatar'), { scale: 1.18, duration: 1.4, ease: 'power3.out' }, 0.25)
          .from(q('.caption'), { opacity: 0, y: 12, duration: 0.6, ease: 'power2.out' }, 0.8);

        // Ảnh trôi chậm khi cuộn (parallax nhẹ, chỉ máy tính).
        gsap.matchMedia().add('(min-width: 821px)', () => {
          gsap.to(q('.viewfinder'), { y: -40, ease: 'none', scrollTrigger: { trigger: root, start: 'top bottom', end: 'bottom top', scrub: true } });
        });

        // 2) Tiêu đề hiện từng chữ.
        const title = root.querySelector('.title .split');
        if (title) {
          const split = new SplitText(title, { type: 'chars,words' });
          gsap.from(split.chars, { opacity: 0, yPercent: 90, rotate: 6, duration: 0.8, ease: 'power4.out', stagger: 0.025, scrollTrigger: once(title) });
        }

        // 3) Tiểu sử sáng dần từng từ theo nhịp cuộn (như ảnh hiện dần trong phòng tối).
        const bio = root.querySelector('.bio');
        if (bio) {
          const words = new SplitText(bio.querySelectorAll('.lead'), { type: 'words' }).words;
          gsap.fromTo(words, { opacity: 0.18 }, { opacity: 1, ease: 'none', stagger: 0.05, scrollTrigger: { trigger: bio, start: 'top 78%', end: 'bottom 45%', scrub: 0.6 } });
        }
        const info = q('.info li');
        if (info.length) gsap.from(info, { opacity: 0, x: -16, duration: 0.6, stagger: 0.08, ease: 'power2.out', scrollTrigger: once(root.querySelector('.info'), 'top 90%') });

        // 4) Thiết bị: vạch kẻ chạy ngang, từng dòng trượt vào.
        const gear = root.querySelector('.gear');
        if (gear) {
          gsap
            .timeline({ scrollTrigger: once(gear) })
            .from(q('.gear-line'), { scaleX: 0, duration: 0.9, ease: 'power3.inOut', stagger: 0.12 })
            .from(q('.gear li > :not(.gear-line)'), { opacity: 0, y: 14, duration: 0.6, ease: 'power3.out', stagger: 0.06 }, 0.1);
        }

        // 5) Lĩnh vực: dải chữ chạy vô tận; cuộn trang nhanh thì dải chạy nhanh hơn một chút.
        const track = root.querySelector<HTMLElement>('.track');
        if (track) {
          const loop = gsap.to(track, { xPercent: -50, duration: Math.max(14, this.p().fields.length * 5), ease: 'none', repeat: -1 });
          gsap.from(root.querySelector('.marquee'), { opacity: 0, x: 60, duration: 1, ease: 'power3.out', scrollTrigger: once(track, 'top 92%') });
          let settle: ReturnType<typeof setTimeout> | undefined;
          gsap.timeline({
            scrollTrigger: {
              trigger: track,
              start: 'top bottom',
              end: 'bottom top',
              onUpdate: (self) => {
                loop.timeScale(1 + Math.min(3, Math.abs(self.getVelocity()) / 600));
                clearTimeout(settle);
                settle = setTimeout(() => gsap.to(loop, { timeScale: 1, duration: 0.8, ease: 'power2.out' }), 120);
              },
            },
          });
        }

        // 6) Kinh nghiệm: thẻ số bật lên lần lượt (số tự đếm bằng appCountUp).
        gsap.from(q('.stat'), { opacity: 0, y: 30, scale: 0.96, duration: 0.7, ease: 'back.out(1.6)', stagger: 0.08, scrollTrigger: once(root.querySelector('.stats'), 'top 88%') });

        // Tiêu đề nhỏ của từng phần trượt vào.
        q('.block-title').forEach((el) => gsap.from(el, { opacity: 0, x: -20, duration: 0.6, ease: 'power2.out', scrollTrigger: once(el, 'top 90%') }));
      }, root),
    );
  }
}
