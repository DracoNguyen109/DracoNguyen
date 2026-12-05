import { AfterViewInit, Component, ElementRef, computed, inject, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, PlainPipe, stripRich } from '../shared/rich-text';
import { CountUpDirective } from '../animations/count-up.directive';
import { loadGsap, loadSplitText, prefersReducedMotion, useMotion } from '../animations/motion';
import { EditedImgComponent } from '../shared/edited-img.component';
import { EditTargetDirective } from '../shared/edit-target.directive';

/**
 * Giới thiệu — bố cục "tạp chí ảnh" + hiệu ứng điện ảnh (GSAP + ScrollTrigger, chỉ transform/opacity):
 *  - Ảnh đại diện (trái, dính theo khi cuộn trên máy tính) trong khung chân dung 4:5 bo 28px, hiện dần, trôi chậm (parallax).
 *  - Tiêu đề hiện từng chữ; tiểu sử "sáng dần từng từ" theo nhịp cuộn (như rửa ảnh trong phòng tối).
 *  - Thiết bị: từng dòng trượt vào kèm vạch kẻ chạy ngang. Lĩnh vực: dải chữ chạy vô tận như cuộn phim.
 *  - Kinh nghiệm: các ô số liền nhau chung viền, hiện lần lượt + đếm số.
 * Mọi nội dung lấy từ dữ liệu (profile + about + experience), sửa ở /admin. Phần trống thì ẩn.
 */
@Component({
  selector: 'app-about',
  imports: [RichPipe, PlainPipe, CountUpDirective, EditedImgComponent, EditTargetDirective],
  host: { '[class.static]': 'static' },
  template: `
    <section id="about" class="section" #root appEdit="about|profile:avatar,bio,equipment,fields,location,email,phone" appEditLabel="mục Giới thiệu">
      <div class="container layout">
        <!-- Ảnh đại diện: khung chân dung 4:5 bo 28px -->
        <div class="portrait">
          <div class="viewfinder">
            <div class="frame">
              @if (p().avatar) {
                <app-img class="avatar" [src]="p().avatar" [alt]="p().name | plain" fit="cover" [width]="420" [height]="525" loading="lazy" />
              } @else {
                <div class="avatar initials">{{ initials() }}</div>
              }
            </div>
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
      gap: clamp(40px, 6vw, 96px);
      align-items: start;
    }

    /* ----- Ảnh đại diện: khung 4:5 bo 28px, viền mảnh ----- */
    .portrait {
      position: sticky;
      top: 104px;
    }
    .viewfinder {
      position: relative;
      max-width: 440px;
      margin-inline: auto;
    }
    .frame {
      position: relative;
      overflow: hidden;
      aspect-ratio: 4 / 5;
      border-radius: 28px;
      border: 1px solid var(--border);
      background: var(--card);
    }
    .avatar {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center top;
    }
    .initials {
      display: grid;
      place-items: center;
      font-family: var(--font-display);
      font-size: clamp(3.5rem, 8vw, 5rem);
      font-weight: 300;
      color: var(--text);
    }
    .caption {
      margin: 16px 0 0;
      text-align: center;
      font-size: 11px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--label);
    }

    /* ----- Nội dung ----- */
    .story { min-width: 0; } /* dải chữ chạy rất dài không được đẩy rộng cột */
    .title {
      margin: 0 0 clamp(24px, 3.5vw, 40px);
      font-family: var(--font-display);
      font-size: clamp(1.8rem, 4.4vw, 3.25rem);
      font-weight: 400;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      line-height: 1.1;
    }
    .block { padding: clamp(24px, 3vw, 40px) 0; border-top: 1px solid var(--border); }
    .block-title {
      margin: 0 0 24px;
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--label);
    }
    .lead {
      margin: 0 0 16px;
      font-size: clamp(1.125rem, 1.8vw, 1.375rem);
      line-height: 1.6;
      font-weight: 400;
      color: var(--text);
    }
    .muted-text { color: var(--muted); margin: 0 0 24px; }

    /* Danh sách thông tin dạng hàng: nhãn 160px / giá trị, kẻ dưới mảnh */
    .info,
    .gear { list-style: none; margin: 0; padding: 0; display: grid; }
    .info { margin-top: 24px; border-top: 1px solid var(--border); }
    .info li,
    .gear li {
      position: relative;
      display: grid;
      grid-template-columns: 160px minmax(0, 1fr);
      gap: 4px 24px;
      align-items: baseline;
      padding: 16px 0;
    }
    .info li { border-bottom: 1px solid var(--border); }
    .info a { color: var(--text); overflow-wrap: anywhere; transition: color var(--ease-ui); }
    .info a:hover { color: var(--primary-light); }
    .gear-value { font-size: 1rem; font-weight: 500; }
    .gear-line {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 1px;
      background: var(--border);
      transform-origin: left;
    }

    /* Lĩnh vực: dải chữ chạy ngang, Unbounded nhẹ in hoa, viền trên/dưới mảnh */
    /* mục Giới thiệu cắt phần tràn ngang (dải chữ chạy lúc chờ hiệu ứng trượt vào) */
    #about { overflow-x: clip; }
    .marquee {
      overflow: hidden;
      padding: 20px 0;
      border-block: 1px solid var(--border);
      -webkit-mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
      mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
    }
    .track { display: flex; width: max-content; }
    .run { display: flex; align-items: center; flex: none; }
    .field {
      padding: 0 24px;
      font-family: var(--font-display);
      font-size: clamp(1.2rem, 2.6vw, 1.9rem);
      font-weight: 300;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      white-space: nowrap;
      color: var(--text);
    }
    /* chữ xen kẽ: đặc trắng / viền trắng rỗng */
    .run .field:nth-of-type(even) {
      color: transparent;
      -webkit-text-stroke: 1px var(--muted);
    }
    .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--label); flex: none; }
    /* Giảm chuyển động: không chạy, xuống dòng bình thường, bỏ bản sao */
    :host(.static) .marquee { -webkit-mask-image: none; mask-image: none; }
    :host(.static) .track { width: auto; }
    :host(.static) .run { flex-wrap: wrap; row-gap: 10px; }
    :host(.static) .run[aria-hidden] { display: none; }

    /* Kinh nghiệm: các ô liền nhau chung viền (khe 1px), số rất lớn, nhãn nhỏ bên dưới */
    .stats {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 1px;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: 20px;
      background: var(--border);
    }
    .stat {
      display: flex;
      flex-direction: column-reverse;
      justify-content: flex-end;
      gap: 12px;
      padding: clamp(20px, 2.4vw, 32px);
      background: var(--bg);
      transition: background-color var(--ease-ui);
    }
    .stat:hover { background: #0a0912; }
    .stat:last-child:nth-child(odd) { grid-column: 1 / -1; }
    .value {
      font-family: var(--font-display);
      font-size: clamp(2rem, 4.4vw, 3.5rem);
      font-weight: 300;
      line-height: 1;
      letter-spacing: 0.02em;
      font-variant-numeric: tabular-nums;
      color: var(--text);
    }

    @media (max-width: 767px) {
      .layout { grid-template-columns: 1fr; }
      .portrait { position: relative; top: auto; max-width: 360px; width: 100%; justify-self: center; }
      .info li,
      .gear li { grid-template-columns: 1fr; }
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

        // 1) Khung chân dung: hiện dần + trượt lên 16px, ảnh thu nhẹ về đúng cỡ.
        gsap
          .timeline({ scrollTrigger: once(root.querySelector('.portrait'), 'top 80%') })
          .from(q('.frame'), { opacity: 0, y: 16, duration: 0.9, ease: 'power3.out' })
          .from(q('.frame .avatar'), { scale: 1.06, duration: 1.4, ease: 'power3.out' }, 0)
          .from(q('.caption'), { opacity: 0, y: 12, duration: 0.6, ease: 'power2.out' }, 0.3);

        // Ảnh trôi chậm khi cuộn (parallax nhẹ, chỉ máy tính).
        gsap.matchMedia().add('(min-width: 768px)', () => {
          gsap.to(q('.viewfinder'), { y: -32, ease: 'none', scrollTrigger: { trigger: root, start: 'top bottom', end: 'bottom top', scrub: true } });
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
        gsap.from(q('.stat > *'), { opacity: 0, y: 16, duration: 0.9, ease: 'power3.out', stagger: 0.08, scrollTrigger: once(root.querySelector('.stats'), 'top 88%') });

        // Tiêu đề nhỏ của từng phần trượt vào.
        q('.block-title').forEach((el) => gsap.from(el, { opacity: 0, x: -20, duration: 0.6, ease: 'power2.out', scrollTrigger: once(el, 'top 90%') }));
      }, root),
    );
  }
}
