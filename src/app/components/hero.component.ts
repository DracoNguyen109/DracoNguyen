import { AfterViewInit, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, stripRich } from '../shared/rich-text';
import { loadGsap, loadSplitText, prefersReducedMotion, useMotion } from '../animations/motion';
import { introNavShow, onHoleReady, setHoleForm, setIntroNavShow, takeIntro, tickHoleCam } from '../shared/hole-camera';
import { useMobileUi, useOrbitMode } from '../shared/orbit';
import { closeCover } from '../shared/cover';
import { deckGo, slideState } from '../shared/deck';
import { Swallow, holeNow } from '../shared/spaghetti';
import { slidePanel } from '../shared/space';


/**
 * Phần mở đầu: khung bo lớn trong suốt nhìn xuống NỀN HỐ ĐEN 3D dùng chung của cả trang (góc nhìn quen thuộc,
 * hố đen ở giữa). Tên thương hiệu in hoa cỡ khổng lồ (Michroma), dòng vai trò nhỏ. KHÔNG có nút (đã bỏ 3 nút Dự án / Bảng giá / Liên hệ).
 * INTRO (mới mở web): hố đen hình thành — vật chất xoáy từ ngoài vào tạo thành vành sáng — rồi từng từ / nút HIỆN RA
 * tại chỗ (phần duy nhất "hiện ra" thay vì bay vào từ bên phải). Chữ mờ còn 1% (mắt không thấy) chứ không opacity 0 hẳn, để trình duyệt vẫn tính là đã vẽ (LCP).
 * Máy tính (slide): bấm mũi tên phải thì chữ bị hút vào hố đen; quay lại thì hiện ra lại tại chỗ. Điện thoại: cuộn xuống thì bị hút.
 */
@Component({
  selector: 'app-hero',
  imports: [RichPipe],
  host: { '[class.deck]': 'deck()' },
  template: `
    <section id="home" class="hero" #hero>
      <div class="stage">
        <!-- phía sau là nền hố đen 3D dùng chung của cả trang (app-black-hole trong site-layout) -->

        <div class="content" #content [class.intro-wait]="waiting()">
          <!-- điện thoại: bấm tên / "Photographer" = như bấm "Khám phá" (khách hay bấm vào chữ này) -->
          <h1 [style.--chars]="nameChars()" [style.--word]="nameWord()" (click)="tapTitle()">
            <span class="name" #name><span data-suck="chars" [innerHTML]="d().profile.name | rich"></span></span>
          </h1>
          <!-- đường sáng mảnh giữa tên và vai trò: làm tên nổi lên mà không phát sáng chữ -->
          <span class="line" data-suck="whole" aria-hidden="true"></span>
          <p class="role" (click)="tapTitle()"><span data-suck="chars" [innerHTML]="d().profile.role | rich"></span></p>
          @if (d().hero.exploreLabel) {
            <!-- "Khám phá": sang phần kế (slide) / cuộn tới Giới thiệu (điện thoại) -->
            <button type="button" class="explore" (click)="explore()">
              <span data-suck="chars" [innerHTML]="d().hero.exploreLabel | rich"></span>
            </button>
          }
        </div>
      </div>
    </section>
  `,
  styles: `
    /* Thẻ bo lớn nền đen chứa toàn bộ phần mở đầu (như mẫu) */
    .hero {
      position: relative;
      padding: 8px; /* trong suốt: nhìn xuyên xuống nền hố đen 3D dùng chung */
    }
    .stage {
      position: relative;
      min-height: clamp(620px, calc(100vh - 16px), 1080px);
      min-height: clamp(620px, calc(100svh - 16px), 1080px);
      padding: 112px 0 72px;
      display: flex;
      align-items: center;
      justify-content: center;
      isolation: isolate; /* không cắt nội dung: chữ còn rơi xuống hố đen khi cuộn */
      border-radius: clamp(20px, 2.6vw, 36px);
      border: 1px solid var(--border-lit);
      background: transparent; /* nhìn xuyên xuống nền hố đen */
    }
    /* Đường sáng mảnh dưới tên: sáng nhất ở giữa, tắt dần 2 đầu, ánh tím nhẹ */
    .line {
      display: block;
      width: min(60vw, 320px);
      height: 1px;
      margin: clamp(12px, 1.6vw, 20px) auto 0;
      background: linear-gradient(90deg, transparent, var(--primary-light) 28%, var(--halo-core) 50%, var(--primary-light) 72%, transparent);
      box-shadow: 0 0 10px var(--primary), 0 0 2px var(--halo-core);
      opacity: 0.9;
    }
    :host(.deck) .line { position: absolute; left: 50%; top: calc(52.6vh + 26px); width: min(44vw, 620px); margin: 0; translate: -50% -50%; }
    /* Trang dạng slide (máy tính): phần mở đầu là 1 lớp cố định chiếm trọn màn hình */
    :host(.deck) { position: fixed; inset: 0; z-index: 1; }
    :host(.deck) .hero { height: 100%; }
    /* không viền: phần mở đầu là tấm phẳng trong không gian 3D, viền khung sẽ lộ ra khi máy quay bay (intro / chuyển phần) */
    :host(.deck) .stage { min-height: 0; height: 100%; padding: 0; border-color: transparent; }
    /* Khối chữ (tên + "Photographer") canh giữa theo chiều dọc phần màn hình dưới thanh menu, trùng tâm hố đen (56%, HERO trong home.component.ts). */
    :host(.deck) .content { position: absolute; inset: 0; padding: 0; display: block; }
    :host(.deck) h1 { position: absolute; left: 50%; top: calc(46vh + 26px); translate: -50% -50%; }
    :host(.deck) .role { position: absolute; left: 50%; top: calc(58.5vh + 26px); translate: -50% -50%; margin: 0; white-space: nowrap; }
    :host(.deck) .explore { position: absolute; left: 50%; top: calc(67vh + 26px); translate: -50% -50%; margin: 0; }
    /* "Khám phá": chữ nhỏ in hoa giãn rộng, trắng phát sáng tím; rê chuột thì sáng hơn + gạch dưới (không nền, không viền) */
    .explore {
      position: relative; /* slide (máy tính): :host(.deck) .explore đặt absolute, mạnh hơn */
      display: block;
      margin: clamp(18px, 2.4vw, 30px) auto 0;
      padding: 8px 14px;
      border: 0;
      background: transparent;
      color: var(--text);
      font-family: var(--font-body);
      font-size: 0.8rem;
      font-weight: 500;
      letter-spacing: 0.34em;
      text-transform: uppercase;
      cursor: pointer;
      /* phát sáng tím đều (--neon) để nổi trên nền hố đen */
      text-shadow: var(--neon);
      transition: text-shadow var(--ease-ui);
    }
    /* gạch dưới (vạch riêng vì chữ được tách thành từng khối từ): chỉ hiện khi rê chuột, có ánh tím */
    .explore::after {
      content: '';
      position: absolute;
      left: 14px;
      right: calc(14px + 0.34em); /* bỏ khoảng giãn chữ sau ký tự cuối */
      bottom: 3px;
      height: 1px;
      background: var(--halo-core);
      box-shadow: 0 0 8px var(--primary);
      opacity: 0;
      transition: opacity var(--ease-ui);
    }
    /* rê chuột: sáng hơn + gạch dưới */
    .explore:hover { text-shadow: var(--neon-strong); }
    /* điện thoại: "Khám phá" to + sáng hơn, dễ thấy (là 1 trong 2 lối vào trang) */
    :host-context(html.m-ui) .explore { margin-top: 34px; padding: 12px 20px; font-size: 1.02rem; font-weight: 600; letter-spacing: 0.4em; }
    :host-context(html.m-ui) .explore::after { left: 20px; right: calc(20px + 0.4em); }
    .explore:hover::after { opacity: 1; }
    .explore:focus-visible { outline: 2px solid var(--text); outline-offset: 3px; border-radius: 8px; }
    /* chờ intro (hố đen đang hình thành): chữ mờ còn 1% + nhoè (mắt không thấy, vẫn tính LCP) — JS tự bỏ khi bắt đầu cho từng từ hiện ra */
    .intro-wait { opacity: 0.01; filter: blur(12px); }

    .content {
      width: 100%;
      padding: 0 clamp(16px, 4vw, 48px);
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
    }
    /* Tên thương hiệu: khổng lồ, in hoa, giãn chữ .12em, trắng; cỡ chữ tự co theo số ký tự để không tràn ngang.
       Khối chữ rộng đúng bằng tên → lời chào canh trái thẳng mép chữ đầu. */
    h1 {
      margin: 0;
      color: var(--text);
      font-family: var(--font-brand); /* tên DRACO NGUYEN: Michroma */
      font-size: clamp(28px, min(6.4vw, calc(58vw / (var(--chars, 6) * 1.18))), 120px); /* tên gọn lại, nằm gọn trên đĩa bồi tụ */
      font-weight: 400;
      letter-spacing: 0.12em;
      line-height: 1.05;
      text-transform: uppercase;
      text-align: center;
      text-shadow: 0 0 40px rgba(0, 0, 0, 0.7); /* tách chữ khỏi vòng sáng phía sau */
    }
    .name { display: block; white-space: nowrap; margin-right: -0.12em; } /* bù khoảng giãn chữ sau ký tự cuối → tên canh giữa đúng */
    /* dòng vai trò nhỏ (trắng, không tô màu) */
    .role {
      margin: clamp(10px, 1.4vw, 20px) 0 0;
      font-family: var(--font-display); /* chữ công nghệ (Unbounded), mảnh 300 (không đậm) */
      font-size: clamp(1.4rem, 2.7vw, 2.7rem);
      font-weight: 300;
      letter-spacing: 0.06em;
      line-height: 1.3;
      color: var(--text);
    }
    /* Điện thoại: tấm bìa trọn 1 màn hình (trang không cuộn); chừa đáy cho "Đặt lịch ngay" */
    :host-context(html.m-cover) .hero { padding: 0; }
    :host-context(html.m-cover) .stage { min-height: 0; height: 100svh; padding: 60px 0 96px; border: 0; border-radius: 0; }
    @media (max-width: 767px) {
      .stage { padding: 104px 0 56px; border-color: transparent; } /* điện thoại: không viền khung (lộ thành đường mảnh quanh màn hình) */
      /* điện thoại: tên 48–72px, được xuống dòng giữa 2 từ (không cắt giữa từ) */
      h1 { font-size: clamp(30px, calc(86vw / (var(--word, 6) * 1.18)), 72px); }
      .name { white-space: normal; }
    }
    /* Điện thoại / màn dọc (tấm bìa): đặt chữ THEO TÂM HỐ ĐEN trong ảnh nền tĩnh (site-layout .m-hole: hero-hole.webp
       1170 × 2532, object-fit cover, object-position 50% 55%; tâm bóng đen ở 56% chiều cao ảnh, bán kính 11.06%) —
       cùng tỉ lệ như máy tính: tên ngay trên tâm (−0.35 bán kính), đường sáng ở tâm, "Photographer" dưới (+0.3),
       "Khám phá" dưới nữa (+0.8). Tên luôn 1 dòng, cỡ chữ co theo bề ngang. Đổi ảnh nền thì đo lại 0.56 / 0.1106. */
    :host-context(html.m-cover) .stage {
      --ih: max(100svh, calc(100vw * 2532 / 1170));
      --hc: calc((100svh - var(--ih)) * 0.55 + var(--ih) * 0.56);
      --hr: calc(var(--ih) * 0.1106);
      padding: 0;
    }
    :host-context(html.m-cover) .content { position: absolute; inset: 0; padding: 0; display: block; }
    :host-context(html.m-cover) h1 {
      position: absolute;
      left: 50%;
      top: calc(var(--hc) - var(--hr) * 0.35);
      translate: -50% -50%;
      font-size: clamp(18px, calc(88vw / (var(--chars, 12) * 1.18)), 64px);
    }
    :host-context(html.m-cover) .name { white-space: nowrap; }
    /* bấm được (= "Khám phá"), không nháy ô xanh khi chạm */
    :host-context(html.m-cover) h1,
    :host-context(html.m-cover) .role { cursor: pointer; -webkit-tap-highlight-color: transparent; user-select: none; }
    :host-context(html.m-cover) .line { position: absolute; left: 50%; top: var(--hc); width: min(60vw, 420px); margin: 0; translate: -50% -50%; }
    :host-context(html.m-cover) .role { position: absolute; left: 50%; top: calc(var(--hc) + var(--hr) * 0.3); translate: -50% -50%; margin: 0; white-space: nowrap; font-size: clamp(1.1rem, 5.4vw, 2.2rem); }
    /* "Khám phá" (điện thoại / màn dọc): ở ĐÁY màn hình, cùng tâm dọc với vòng tròn chat góc dưới phải (vòng tròn 54px
       cách đáy --chat-gap 16px khi ≤ 720px / 24px rộng hơn → tâm cách đáy 43px / 51px); hiện ngay cùng chữ hero, thay cho "Đặt lịch ngay" */
    :host-context(html.m-cover) .explore { position: absolute; left: 50%; top: auto; bottom: calc(51px + env(safe-area-inset-bottom, 0px)); translate: -50% 50%; margin: 0; white-space: nowrap; }
    @media (max-width: 720px) {
      :host-context(html.m-cover) .explore { bottom: calc(43px + env(safe-area-inset-bottom, 0px)); } /* cùng tâm dọc với nút chat (cũng cộng vùng an toàn) */
    }
    /* màn rất hẹp (≤ 360px): nút gọn lại để không chạm vùng nút chat ở góc dưới phải */
    @media (max-width: 360px) {
      :host-context(html.m-ui) .explore { padding-inline: 12px; letter-spacing: 0.28em; }
      :host-context(html.m-ui) .explore::after { left: 12px; right: calc(12px + 0.28em); }
    }
  `,
})
export class HeroComponent implements AfterViewInit {
  /** "Khám phá": máy tính (slide) → sang phần Giới thiệu; điện thoại → cuộn tới Giới thiệu. */
  explore(): void {
    if (deckGo(1)) return;
    if (this.mobile()) closeCover(); // điện thoại: rời tấm bìa, vào trang ở phần Giới thiệu
    else document.getElementById('about')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }
  private readonly mobile = useMobileUi();
  /** Điện thoại / màn dọc: bấm tên hoặc "Photographer" cũng vào trang như "Khám phá" (máy tính: không làm gì). */
  tapTitle(): void {
    if (this.mobile()) this.explore();
  }

  readonly d = inject(PortfolioService).data;
  /** Số ký tự của tên / của từ dài nhất → CSS tự co cỡ chữ cho vừa bề ngang. */
  readonly nameChars = computed(() => Math.max(4, stripRich(this.d().profile.name).trim().length));
  readonly nameWord = computed(() => Math.max(4, ...stripRich(this.d().profile.name).trim().split(/\s+/).map((w) => w.length)));
  private readonly hero = viewChild.required<ElementRef<HTMLElement>>('hero');
  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content');
  private readonly motion = useMotion();
  readonly deck = useOrbitMode();
  /**
   * Chữ mờ hẳn ngay từ khung hình đầu cho tới khung hình đầu của hiệu ứng (intro, hoặc vào lại Home từ trang khác)
   * → không nháy chữ rõ rồi mới mờ.
   */
  readonly waiting = signal(!prefersReducedMotion() && !this.mobile()); // điện thoại: không intro, chữ hiện ngay

  /**
   * Hiệu ứng hero (GSAP):
   * - Intro (1 lần mỗi lần mở web): đợi nền hố đen vẽ được khung đầu → luồng ánh sáng từ bên phải xoáy vào tạo thành vành (~4.6 giây)
   *   → từ giây ~2.6 (hố đen vẫn đang hình thành, máy quay vẫn đang tiến lại) toàn bộ chữ hiện ra ĐỒNG LOẠT tại chỗ (mờ nhoè → rõ).
   *   Vào lại Home từ trang khác: chỉ hiện ra nhanh (~1.3 giây).
   * - Rời phần mở đầu (máy tính, bấm mũi tên phải): từng từ bị hố đen hút riêng ("mì ống"). Điện thoại: không hút, chỉ hiện dần.
   */
  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    // điện thoại: KHÔNG có intro (nền là ảnh tĩnh) → chữ + menu hiện ngay
    const still = this.mobile();
    if (still) setIntroNavShow(1);
    const intro = takeIntro();
    // phòng khi thư viện hiệu ứng không tải được: không để chữ mờ mãi
    const unwait = setTimeout(() => (this.waiting.set(false), setIntroNavShow(1)), 14000);
    this.motion.add({ kill: () => (clearTimeout(unwait), setIntroNavShow(1)) });
    const [{ gsap }, SplitText] = await Promise.all([loadGsap(), loadSplitText()]);
    if (this.motion.destroyed) {
      if (intro) setHoleForm(1);
      setIntroNavShow(1);
      return;
    }
    const hero = this.hero().nativeElement;
    const content = this.content().nativeElement;

    const show = { v: 0 };
    if (intro) {
      const form = { f: 0 };
      let started = false;
      const start = () => {
        if (started || this.motion.destroyed) return;
        started = true;
        const tl = gsap.timeline();
        // luồng ánh sáng từ bên phải xoáy vào (~0–2.6s) → vành bồi đầy, vòng photon bừng lên (tới 4.6s)
        tl.to(form, { f: 1, duration: 4.6, ease: 'sine.inOut', onUpdate: () => setHoleForm(form.f) }, 0);
        tl.to(show, { v: 1, duration: 1.8, ease: 'none', onUpdate: () => setIntroNavShow(show.v) }, 2.6); // hiện cùng lúc với lúc hố đen đang hình thành; menu hiện cùng nhịp
        this.motion.add(tl);
      };
      onHoleReady(start);
      const safety = setTimeout(start, 10000); // nền lỗi hẳn: vẫn hiện nội dung (không có WebGL thì nền báo sẵn sàng ngay)
      this.motion.add({ kill: () => (clearTimeout(safety), setHoleForm(1)) });
    } else if (still) {
      show.v = 1;
    } else {
      // vào lại Home sau khi menu bị ẩn (rời Ảnh của bạn): menu hiện lại cùng nhịp với chữ hero
      const navHidden = introNavShow() < 1;
      this.motion.add(gsap.to(show, { v: 1, duration: 1.3, ease: 'none', onUpdate: () => navHidden && setIntroNavShow(show.v) }));
    }

    const sw = new Swallow(content, SplitText);
    sw.dust = { extra: 0, local: true }; // xoáy từ đúng chỗ, ~nửa vòng vào rồi khuất sau quả cầu (phần phía sau bị che)
    // phần Mở đầu = tấm phẳng cố định trong không gian 3D chung, ngay chính diện hố đen (shared/space.ts)
    const panel = slidePanel(hero, 0);
    let restAt: { x: number; y: number } | null = null;
    const onResize = () => {
      sw.invalidate();
      restAt = null;
    };
    addEventListener('resize', onResize, { passive: true });
    const tick = () => {
      let enter = show.v;
      let exit = 0;
      if (this.deck()) {
        if (mobileDone || content.style.opacity) {
          mobileDone = false;
          content.style.opacity = '';
        }
        const st = slideState(0);
        if (!st.on) {
          hero.style.visibility = 'hidden';
          return;
        }
        tickHoleCam();
        panel.update();
        hero.style.visibility = panel.behind ? 'hidden' : '';
        sw.space = panel;
        enter = Math.min(enter, st.enter);
        exit = st.exit;
        if (!restAt) {
          const r = panel.withRest(() => content.getBoundingClientRect());
          restAt = { x: r.left, y: r.top };
        }
        sw.frame(restAt.x, restAt.y, enter, exit, holeNow(), innerWidth, innerHeight, 'appear');
        if (this.waiting()) this.waiting.set(false);
        return;
      } else {
        // điện thoại / màn nhỏ: KHÔNG hút, không tách chữ — cả khối chữ chỉ hiện dần theo intro rồi thôi (nhẹ tối đa)
        if (sw.space) {
          sw.space = undefined;
          panel.reset();
          sw.destroy();
          hero.style.visibility = '';
        }
        if (mobileDone) return;
        content.style.opacity = enter >= 1 ? '' : enter.toFixed(3);
        if (this.waiting()) this.waiting.set(false);
        if (enter >= 1) mobileDone = true;
        return;
      }
    };
    let mobileDone = false;
    gsap.ticker.add(tick);
    this.motion.add({
      kill: () => {
        gsap.ticker.remove(tick);
        removeEventListener('resize', onResize);
        sw.destroy();
        panel.reset();
      },
    });
  }
}
