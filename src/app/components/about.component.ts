import { AfterViewInit, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, PlainPipe, stripRich } from '../shared/rich-text';
import { CountUpDirective } from '../animations/count-up.directive';
import { loadGsap, loadSplitText, prefersReducedMotion, useMotion } from '../animations/motion';
import { FitTextDirective } from '../shared/fit-text.directive';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { tickHoleCam } from '../shared/hole-camera';
import { ORBIT_QUERY, unplace, useMobileUi, useOrbitMode } from '../shared/orbit';
import { slideState } from '../shared/deck';
import { Swallow, holeNow } from '../shared/spaghetti';
import { slidePanel } from '../shared/space';

/**
 * Giới thiệu — "zoom vào nửa trên hố đen": tiêu đề + 1 THẺ DUY NHẤT trôi trước vòm sáng:
 * Tiểu sử | Thông tin | Thiết bị → Kinh nghiệm (các ô số, xếp ngang) → Địa điểm / email / điện thoại.
 * Máy tính (màn đủ lớn): trang dạng slide (shared/deck.ts) — phần này là 1 lớp cố định trọn màn hình;
 * vào phần thì từng từ / ô số bay vào từ bên phải, rời phần thì bị hố đen hút từng mảnh ("mì ống", shared/spaghetti.ts).
 * Điện thoại / màn nhỏ / giảm chuyển động: thẻ hiện bình thường, các cột xếp xuống dòng.
 * Phần trống thì ẩn. Mọi chữ sửa ở /admin.
 */
@Component({
  selector: 'app-about',
  imports: [RichPipe, PlainPipe, CountUpDirective, EditTargetDirective, FitTextDirective],
  host: { '[class.orbit]': 'orbit()' },
  template: `
    <section id="about" class="scene" [class.section]="!orbit()" #scene appEdit="about|profile:bio,location,email,phone" appEditLabel="mục Giới thiệu">
      <div class="pin" #pin>
        <header class="o-item head" #head>
          <h2 class="title"><span data-suck="chars" [innerHTML]="d().about.title | rich"></span></h2>
        </header>

        <!-- Bố cục: Tiểu sử | Thông tin | Thiết bị → Kinh nghiệm (các ô số xếp ngang) → Địa điểm / email / điện thoại -->
        <!-- điện thoại: lúc đầu GẬP — chỉ tên + Tiểu sử + hé 1 phần mục kế (mờ dần); bấm mũi tên xuống mới mở hết -->
        <div class="o-item about-card" #card [style.--cols]="cols()" [class.fold]="folded()">
          <div class="card-bg glass" data-suck="whole" data-suck-late></div>

          <!-- Tên + vai trò bên trái tiểu sử (sửa ở Thông tin cá nhân) -->
          @if (p().name || p().role) {
            <div class="ident">
              @if (p().name) {
                <!-- mỗi từ 1 dòng: DRACO / NGUYEN / PHOTOGRAPHER -->
                <p class="ident-name" appFit="row" [fitOn]="mobile()">
                  @for (w of nameWords(); track $index) {
                    <span class="word" data-suck="chars" [innerHTML]="w | rich"></span>
                  }
                </p>
              }
              @if (p().role) {
                <p class="ident-role"><span data-suck="chars" [innerHTML]="p().role | rich"></span></p>
              }
              <span class="ident-rule" data-suck="whole"></span>
            </div>
          }

          @if (p().bio.length || extraText()) {
          <!-- Tiểu sử ở trên, Thông tin ở dưới (chung 1 cột) -->
          <div class="story">
          @if (p().bio.length) {
            <section class="bio">
              @if (d().about.bioTab) {
                <h3 class="block-title"><span class="tick" data-suck="whole"></span><span data-suck="chars" [innerHTML]="d().about.bioTab | rich"></span></h3>
              }
              @for (paragraph of p().bio; track $index) {
                <p class="lead"><span data-suck="chars" [innerHTML]="paragraph | rich"></span></p>
              }
            </section>
          }

          <!-- Cột tự đặt tên (giữa Tiểu sử và Thiết bị) -->
          @if (extraText()) {
            <section class="extra" [class.peek]="folded() && peek() === 'info'" appEdit="about:extraText" appEditLabel="thông tin">
              @if (d().about.extraTab) {
                <h3 class="block-title"><span class="tick" data-suck="whole"></span><span data-suck="chars" [innerHTML]="d().about.extraTab | rich"></span></h3>
              }
              <!-- mỗi dòng gõ ở admin = 1 dòng; dòng trống = khoảng cách đoạn.
                   Điện thoại: 2 dòng ngắn liền nhau nằm chung 1 hàng (vd "Năm sinh: 2005 · Giới tính: Nam"), dòng dài trọn hàng -->
              <div class="info-grid">
                @for (line of extraItems(); track $index) {
                  @if (line.text) {
                    <p class="info-line" [class.wide]="line.wide"><span data-suck="chars" [innerHTML]="line.text | rich"></span></p>
                  } @else {
                    <span class="gap" aria-hidden="true"></span>
                  }
                }
              </div>
            </section>
          }
          </div>
          }

          @if (equipment().length) {
            <section class="gear" [class.peek]="folded() && peek() === 'gear'" appEditAdd="profile/equipment" appEditAddLabel="Thêm mục thiết bị">
              @if (d().about.equipmentTab) {
                <h3 class="block-title"><span class="tick" data-suck="whole"></span><span data-suck="chars" [innerHTML]="d().about.equipmentTab | rich"></span></h3>
              }
              <ul class="rows">
                @for (g of equipment(); track $index) {
                  <li [appEdit]="'profile/equipment/' + $index" appEditLabel="mục thiết bị">
                    @if (g.label) {
                      <span class="eyebrow"><span data-suck="chars" [innerHTML]="g.label | rich"></span></span>
                    }
                    @for (line of g.lines; track $index) {
                      <span class="value-text"><span data-suck="chars" [innerHTML]="line | rich"></span></span>
                    }
                    <span class="rule" data-suck="whole"></span>
                  </li>
                }
              </ul>
            </section>
          }

          <!-- Kinh nghiệm: tiêu đề + các ô số xếp ngang -->
          <section class="xp" [class.peek]="folded() && peek() === 'xp'" id="experience" appEdit="experience" appEditLabel="Kinh nghiệm" appEditAdd="experience/highlights" appEditAddLabel="Thêm ô số">
            <div class="xp-head">
              @if (xpTitle()) {
                <h3 class="block-title"><span class="tick" data-suck="whole"></span><span data-suck="chars" [innerHTML]="xpTitle() | rich"></span></h3>
              }
            </div>
            <!-- điện thoại: các ô xếp dọc, mỗi ô 1 dòng; 1 dòng dài quá thì cả nhóm cùng co chữ (appFit) -->
            <div class="stats" [style.--n]="statCount()" appFit [fitOn]="mobile()">
              <div class="stat main" data-suck="whole" data-fit>
                <span class="value" [appCountUp]="e().years"></span>
                <span class="eyebrow"><span [innerHTML]="e().yearsLabel | rich"></span></span>
              </div>
              @for (h of e().highlights; track $index) {
                <div class="stat" data-suck="whole" data-fit [appEdit]="'experience/highlights/' + $index" appEditLabel="ô số">
                  <span class="value" [appCountUp]="h.value"></span>
                  <span class="eyebrow"><span [innerHTML]="h.label | rich"></span></span>
                </div>
              }
            </div>
          </section>

          @if (p().location || p().email || p().phone) {
            <section class="contact" [class.peek]="folded() && peek() === 'contact'">
              <!-- thứ tự: Email · Điện thoại · Địa điểm (địa điểm chỉ hiện nội dung, không nhãn) -->
              @if (p().email) {
                <div class="item">
                  <span class="eyebrow"><span data-suck="chars" [innerHTML]="d().about.emailLabel | rich"></span></span>
                  <button type="button" class="copy" (click)="copy(p().email)"><span data-suck="chars" [textContent]="p().email | plain"></span></button>
                </div>
              }
              @if (p().phone) {
                <div class="item">
                  <span class="eyebrow"><span data-suck="chars" [innerHTML]="d().about.phoneLabel | rich"></span></span>
                  <button type="button" class="copy" (click)="copy(p().phone)"><span data-suck="chars" [textContent]="p().phone | plain"></span></button>
                </div>
              }
              @if (p().location) {
                <div class="item">
                  <span data-suck="chars" [innerHTML]="p().location | rich"></span>
                </div>
              }
              <span class="contact-rule" data-suck="whole"></span>
            </section>
          }
          @if (folded()) {
            <!-- điện thoại: mũi tên xuống — bấm để xổ hết phần Giới thiệu -->
            <button type="button" class="more" (click)="unfold()" [attr.aria-label]="d().about.moreLabel | plain" [attr.title]="d().about.moreLabel | plain"><span aria-hidden="true">›</span></button>
          }
        </div>
      </div>
    </section>
    <!-- thông báo đã sao chép email / điện thoại -->
    <p class="copied glass" role="status" aria-live="polite" #toast>{{ d().about.copiedLabel | plain }}</p>
  `,
  styles: `
    /* ----- Bố cục xếp chồng (điện thoại, màn nhỏ, giảm chuyển động) ----- */
    .pin { width: min(100% - 48px, var(--max-width)); margin-inline: auto; }
    .head { margin-bottom: clamp(24px, 4vw, 40px); }

    /* ----- Trang dạng slide (máy tính): lớp cố định trọn màn hình; tiêu đề + thẻ đặt bằng transform ----- */
    :host(.orbit) .scene { position: fixed; inset: 0; z-index: 1; visibility: hidden; }
    :host(.orbit) .pin { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; overflow: hidden; }
    :host(.orbit) .o-item { position: absolute; left: 0; top: 0; margin: 0; }
    :host(.orbit) .head { text-align: center; width: min(92vw, 1200px); }
    :host(.orbit) .about-card { width: min(1240px, 100vw - 180px); } /* chừa 2 mép cho mũi tên trái / phải */

    /* ----- Đầu mục ----- */
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: clamp(2.2rem, 4.6vw, 4.8rem);
      font-weight: 400;
      letter-spacing: 0.04em;
      line-height: 0.95;
      text-transform: uppercase;
      color: var(--text);
      text-shadow: 0 0 60px rgba(0, 0, 0, 0.6), 0 0 40px rgba(139, 92, 246, 0.35);
    }

    /* ----- Thẻ duy nhất: nền kính là 1 lớp riêng (để bị hút như 1 mảnh) ----- */
    .about-card {
      position: relative;
      isolation: isolate;
      display: grid;
      /* Tên · vai trò | Tiểu sử | Cột thêm | Thiết bị (chỉ các cột có nội dung, tính ở cols()) */
      grid-template-columns: var(--cols, minmax(0, 0.8fr) minmax(0, 1.25fr) minmax(0, 1fr));
      gap: clamp(18px, 2vw, 28px) clamp(24px, 3vw, 48px);
      padding: clamp(20px, 2.2vw, 32px);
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
    .xp,
    .contact { grid-column: 1 / -1; }
    /* Tên + vai trò: cột trái, chữ thương hiệu như phần mở đầu, ngăn với tiểu sử bằng vạch mảnh */
    .ident { position: relative; min-width: 0; padding-right: clamp(12px, 1.6vw, 24px); }
    /* vạch ngăn là 1 mảnh riêng (bị hút cùng nội dung) */
    .ident-rule { position: absolute; top: 0; bottom: 0; right: 0; width: 1px; background: var(--border); }
    /* tên to, chỉ xuống dòng giữa 2 từ (không bao giờ ngắt giữa 1 từ như "NGUYE/N") */
    .ident-name {
      display: grid;
      margin: 0;
      font-family: var(--font-brand); /* tên DRACO NGUYEN: Michroma (như hero) */
      font-size: clamp(2rem, 3.4vw, 3.5rem);
      line-height: 1.12;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--text);
      overflow-wrap: normal;
      word-break: keep-all;
    }
    /* "Photographer": cùng kiểu chữ với "Photographer" ở hero (Unbounded 300, chữ thường, giãn 0.06em) */
    .ident-role {
      margin: 12px 0 0;
      font-family: var(--font-display);
      font-size: clamp(1.1rem, 1.35vw, 1.35rem);
      font-weight: 300;
      letter-spacing: 0.06em;
      color: var(--primary-light);
    }
    .story,
    .bio,
    .extra,
    .gear { min-width: 0; }
    .bio + .extra { margin-top: 18px; }
    /* cột Thông tin: mỗi dòng 1 dòng, dòng trống = khoảng cách nhỏ */
    .info-line { margin: 0 0 4px; font-size: 0.92rem; line-height: 1.5; color: var(--text); }
    .gap { display: block; height: 8px; }
    .block-title {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 0 0 12px;
      font-size: 0.75rem;
      font-weight: 500;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--label);
    }
    .tick { display: block; width: 24px; height: 1px; background: var(--primary); box-shadow: var(--glow); flex: none; }
    /* tiểu sử gọn: chữ nhỏ, dòng sát hơn */
    .lead { margin: 0 0 6px; font-size: 0.85rem; line-height: 1.5; color: var(--muted); }
    .lead:first-of-type { font-size: 0.95rem; line-height: 1.5; color: var(--text); }

    .rows { list-style: none; margin: 0; padding: 0; display: grid; }
    .rows li { position: relative; display: grid; gap: 2px; padding: 9px 0; font-size: 0.95rem; }
    .rows li .eyebrow { margin-bottom: 2px; }
    .rows li:first-child { padding-top: 0; }
    .rule { position: absolute; left: 0; right: 0; bottom: 0; height: 1px; background: var(--border); }
    .rows li:last-child .rule { display: none; }
    .value-text { font-weight: 500; }

    /* Kinh nghiệm: tiêu đề + các ô số xếp ngang */
    .xp-head { display: flex; align-items: baseline; justify-content: space-between; gap: 6px 24px; flex-wrap: wrap; margin-bottom: 12px; }
    .xp-head .block-title { margin: 0; }
    .stats { display: grid; grid-template-columns: repeat(var(--n, 4), minmax(0, 1fr)); gap: 8px; }
    .stat { display: grid; gap: 6px; align-content: start; padding: 14px 16px; border-radius: 14px; border: 1px solid var(--border); background: var(--orbit-cell); }
    .value {
      font-family: var(--font-display);
      font-size: clamp(1.5rem, 2.1vw, 2.2rem);
      font-weight: 300;
      line-height: 1;
      font-variant-numeric: tabular-nums;
      color: var(--text);
    }
    .main .value { color: var(--primary-light); }

    /* Địa điểm / email / điện thoại: 1 hàng ngang ở đáy thẻ */
    .contact {
      position: relative;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 10px 32px;
      padding-top: 14px;
    }
    .contact-rule { position: absolute; left: 0; right: 0; top: 0; height: 1px; background: var(--border); }
    /* mỗi mục 1 dòng: nhãn + thông tin cạnh nhau, không xuống dòng */
    .item { display: flex; align-items: baseline; gap: 10px; font-size: 0.95rem; min-width: 0; white-space: nowrap; }
    .item .eyebrow { flex: none; }
    /* email / điện thoại: bấm = sao chép; rê chuột chỉ sáng lên (không đổi màu tím) */
    .copy {
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      color: var(--muted);
      cursor: pointer;
      transition: color var(--ease-ui), text-shadow var(--ease-ui);
    }
    .copy:hover { color: var(--text); text-shadow: 0 0 12px rgba(255, 255, 255, 0.55); }
    /* link trong mục thiết bị: chỉ tím, không gạch dưới; rê chuột sáng lên */
    .gear ::ng-deep .rich-link { color: var(--primary-light); text-decoration: none; }
    .gear ::ng-deep .rich-link:hover { color: var(--text); }
    .copied {
      position: fixed;
      left: 50%;
      bottom: 28px;
      z-index: 60;
      margin: 0 0 0 -120px;
      width: 240px;
      padding: 10px 18px;
      border-radius: 999px;
      text-align: center;
      font-size: 0.9rem;
      color: var(--text);
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
    }

    /* ===== Giao diện điện thoại (html.m-ui): gọn trong 1 màn hình =====
       Không tiêu đề "Giới thiệu"; DRACO NGUYEN 1 hàng + PHOTOGRAPHER bên dưới (canh giữa); Tiểu sử trọn hàng;
       Thông tin (kèm email · điện thoại · địa điểm) | Thiết bị chia 2 cột; Kinh nghiệm bên dưới, các ô xếp dọc 1 dòng. */
    :host-context(html.m-ui) .scene.section { padding-top: 68px; padding-bottom: 28px; }
    :host-context(html.m-ui) .pin { width: calc(100% - 24px); }
    :host-context(html.m-ui) .head { display: none; }
    :host-context(html.m-ui) .about-card {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'ident' 'bio' 'info' 'contact' 'gear' 'xp'; /* Thông tin (kèm liên hệ) ở trên, Thiết bị bên dưới */
      gap: 14px 16px;
      padding: 18px 16px;
    }
    :host-context(html.m-ui) .story { display: contents; }
    :host-context(html.m-ui) .ident { grid-area: ident; padding: 0; text-align: center; }
    :host-context(html.m-ui) .ident-rule { display: none; }
    :host-context(html.m-ui) .ident-name {
      display: flex;
      justify-content: center;
      gap: 0.4em;
      white-space: nowrap;
      font-size: calc(clamp(1.5rem, 7.2vw, 2.2rem) * var(--fit, 1));
      letter-spacing: 0.08em;
    }
    :host-context(html.m-ui) .ident-role { margin-top: 6px; font-size: 0.95rem; }
    :host-context(html.m-ui) .bio { grid-area: bio; }
    :host-context(html.m-ui) .extra { grid-area: info; margin: 0; }
    :host-context(html.m-ui) .gear { grid-area: gear; }
    :host-context(html.m-ui) .xp { grid-area: xp; }
    :host-context(html.m-ui) .contact { grid-area: contact; flex-direction: column; align-items: flex-start; justify-content: flex-start; align-self: start; gap: 4px; padding: 0; margin-top: -8px; }
    :host-context(html.m-ui) .contact-rule { display: none; }
    /* nhãn Email / Điện thoại viết như các dòng Thông tin: "Email: ..." */
    :host-context(html.m-ui) .contact .eyebrow { font-size: inherit; font-weight: 400; letter-spacing: 0; text-transform: none; color: var(--text); }
    :host-context(html.m-ui) .contact .item { gap: 0.28em; } /* = 1 dấu cách, như "Năm sinh: 2005" ở các dòng Thông tin */
    :host-context(html.m-ui) .info-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); column-gap: 16px; }
    :host-context(html.m-ui) .info-grid .wide,
    :host-context(html.m-ui) .info-grid .gap { grid-column: 1 / -1; }
    :host-context(html.m-ui) .item { font-size: 0.8rem; white-space: normal; overflow-wrap: anywhere; }
    :host-context(html.m-ui) .copy { min-height: 0; text-align: left; color: var(--text); }
    :host-context(html.m-ui) .item { min-height: 0; }
    :host-context(html.m-ui) .block-title { margin-bottom: 8px; font-size: 0.75rem; gap: 8px; }
    :host-context(html.m-ui) .tick { width: 16px; }
    :host-context(html.m-ui) .lead,
    :host-context(html.m-ui) .lead:first-of-type { font-size: 0.82rem; line-height: 1.5; }
    :host-context(html.m-ui) .info-line { font-size: 0.8rem; margin-bottom: 4px; }
    :host-context(html.m-ui) .rows li { padding: 6px 0; font-size: 0.8rem; }
    :host-context(html.m-ui) .stats { grid-template-columns: minmax(0, 1fr); gap: 6px; }
    :host-context(html.m-ui) .stat {
      display: flex;
      align-items: baseline;
      justify-content: space-between; /* số bên trái, nhãn bên phải */
      gap: calc(12px * var(--fit, 1));
      padding: 10px 14px;
      white-space: nowrap;
      overflow: hidden;
    }
    :host-context(html.m-ui) .stat .value { font-size: calc(1.5rem * var(--fit, 1)); }
    /* điện thoại, đang GẬP: chỉ tên + Tiểu sử + hé mục kế (cao ~3.4 dòng, mờ dần xuống dưới, không bấm được) + mũi tên xuống */
    :host-context(html.m-ui) .about-card.fold { grid-template-areas: 'ident' 'bio' 'peek' 'more'; }
    :host-context(html.m-ui) .about-card.fold .extra:not(.peek),
    :host-context(html.m-ui) .about-card.fold .contact:not(.peek),
    :host-context(html.m-ui) .about-card.fold .gear:not(.peek),
    :host-context(html.m-ui) .about-card.fold .xp:not(.peek) { display: none; }
    :host-context(html.m-ui) .about-card.fold .peek {
      grid-area: peek;
      max-height: 3.4em;
      overflow: hidden;
      pointer-events: none;
      -webkit-mask-image: linear-gradient(to bottom, #000 0%, transparent 100%);
      mask-image: linear-gradient(to bottom, #000 0%, transparent 100%);
    }
    .more { display: none; }
    :host-context(html.m-ui) .more {
      grid-area: more;
      justify-self: center;
      display: grid;
      place-items: center;
      width: 56px;
      height: 40px;
      margin: -14px 0 -8px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--text);
      font: inherit;
      font-size: 2rem;
      line-height: 1;
      text-shadow: var(--neon);
      cursor: pointer;
    }
    @media (pointer: coarse) { :host-context(html.m-ui) .more { height: 44px; margin: -16px 0 -10px; } } /* cảm ứng: vùng bấm 44px */
    .more span { display: block; transform: rotate(90deg); }
    :host-context(html.m-ui) .stat .eyebrow { text-align: right; font-size: max(0.75rem, calc(0.8rem * var(--fit, 1))); }

    @media (max-width: 900px) {
      .about-card { grid-template-columns: minmax(0, 1fr); }
      .ident { padding: 0 0 14px; }
      .ident-rule { top: auto; left: 0; width: auto; height: 1px; }
      .story,
      .gear { grid-column: 1 / -1; }
      .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 767px) {
      .pin { width: min(100% - 32px, var(--max-width)); }
      .title { font-size: clamp(1.9rem, 8.6vw, 3rem); } /* "GIỚI THIỆU" vừa 1 dòng trên điện thoại */
    }
  `,
})
export class AboutComponent implements AfterViewInit {
  readonly d = inject(PortfolioService).data;
  readonly p = computed(() => this.d().profile);
  readonly e = computed(() => this.d().experience);
  readonly nameWords = computed(() => this.p().name.trim().split(/\s+/).filter(Boolean));
  /** Tiêu đề phần ô số: luôn "Kinh nghiệm" (chữ cố định). */
  readonly xpTitle = computed(() => this.e().title);
  readonly statCount = computed(() => Math.min(6, 1 + this.e().highlights.length));
  readonly orbit = useOrbitMode();
  readonly mobile = useMobileUi();
  /** Điện thoại: phần Giới thiệu đang gập (chỉ tên + Tiểu sử + hé mục kế) cho tới khi khách bấm mũi tên xuống. */
  private readonly opened = signal(false);
  readonly folded = computed(() => this.mobile() && !this.opened());
  /** Mục hé ra dưới Tiểu sử khi đang gập = mục đầu tiên có nội dung theo thứ tự trên điện thoại. */
  readonly peek = computed(() => {
    const p = this.p();
    if (this.extraText()) return 'info';
    if (p.email || p.phone || p.location) return 'contact';
    if (this.equipment().length) return 'gear';
    return 'xp';
  });

  /** Bấm mũi tên xuống: xổ hết, các mục mới hiện dần lần lượt (GSAP, chỉ opacity / transform). */
  async unfold(): Promise<void> {
    const card = this.cardRef().nativeElement;
    const before = new Set(Array.from(card.querySelectorAll<HTMLElement>('.peek')));
    this.opened.set(true);
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;
    const els = Array.from(card.querySelectorAll<HTMLElement>('.extra, .contact, .gear, .xp')).filter((el) => !before.has(el));
    if (els.length) this.motion.add(gsap.fromTo(els, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.5, stagger: 0.08, ease: 'power2.out', clearProps: 'opacity,transform' }));
  }

  readonly extraText = computed(() => (this.d().about.extraText ?? '').trim());
  /** Các cột của thẻ: chỉ cột có nội dung. */
  readonly cols = computed(() => {
    const p = this.p();
    const c: string[] = [];
    // tên: vừa đúng chữ dài nhất (không ngắt từ); Tiểu sử / Thông tin gọn lại, Thiết bị rộng hơn
    if (p.name || p.role) c.push('max-content');
    if (p.bio.length || this.extraText()) c.push('minmax(0, 1.3fr)');
    if (this.equipment().length) c.push('minmax(0, 1fr)');
    return c.length ? c.join(' ') : 'minmax(0, 1fr)';
  });
  /** Các dòng của cột Thông tin (dòng trống giữa đoạn giữ lại 1 lần để làm khoảng cách). */
  readonly extraLines = computed(() => this.extraText().split(/\r?\n/).map((l) => l.trim()).filter((l, i, a) => l || (i > 0 && a[i - 1])));
  /** Dòng Thông tin + dòng nào chiếm trọn hàng (điện thoại ghép 2 dòng ngắn liền nhau vào 1 hàng). */
  readonly extraItems = computed(() => {
    const lines = this.extraLines();
    const short = (t: string | undefined) => !!t && stripRich(t).length <= 22;
    const out: { text: string; wide: boolean }[] = [];
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i];
      if (short(t) && short(lines[i + 1])) {
        out.push({ text: t, wide: false }, { text: lines[i + 1], wide: false });
        i++;
      } else out.push({ text: t, wide: true });
    }
    return out;
  });
  /** Thiết bị: mỗi mục = nhãn + các dòng nội dung (bỏ mục trống). */
  readonly equipment = computed(() =>
    this.p()
      .equipment.map((g) => ({ label: g.label.trim(), lines: g.text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) }))
      .filter((g) => g.label || g.lines.length),
  );

  private readonly scene = viewChild.required<ElementRef<HTMLElement>>('scene');
  private readonly headRef = viewChild.required<ElementRef<HTMLElement>>('head');
  private readonly cardRef = viewChild.required<ElementRef<HTMLElement>>('card');
  private readonly toastRef = viewChild.required<ElementRef<HTMLElement>>('toast');
  private readonly motion = useMotion();
  private toastTimer = 0;

  /** Bấm email / điện thoại: chép vào bộ nhớ tạm + hiện thông báo (không mở trang khác). */
  async copy(text: string): Promise<void> {
    const value = text.trim();
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    const el = this.toastRef().nativeElement;
    const { gsap } = await loadGsap();
    const quick = prefersReducedMotion();
    clearTimeout(this.toastTimer);
    gsap.killTweensOf(el);
    gsap.fromTo(el, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: quick ? 0 : 0.25, ease: 'power2.out' });
    this.toastTimer = window.setTimeout(() => gsap.to(el, { autoAlpha: 0, y: 8, duration: quick ? 0 : 0.3 }), 1800);
  }

  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const [{ gsap }, SplitText] = await Promise.all([loadGsap(), loadSplitText()]);
    if (this.motion.destroyed) return;
    const scene = this.scene().nativeElement;
    const head = this.headRef().nativeElement;
    const card = this.cardRef().nativeElement;

    // Bố cục xếp chồng (điện thoại): tiêu đề + thẻ hiện dần, trượt lên nhẹ khi cuộn tới (nhẹ, không bay xoay).
    const mm = gsap.matchMedia();
    mm.add(`not all and ${ORBIT_QUERY}`, () => { // đúng NGƯỢC điều kiện trang slide (orbit.ts), không ghi cứng ngưỡng
      [head, card].forEach((el) =>
        gsap.from(el, { opacity: 0, y: 28, duration: 0.7, ease: 'power2.out', scrollTrigger: { trigger: el, start: 'top 90%', once: true } }),
      );
    });
    this.motion.add(mm);

    // Bố cục quỹ đạo: mỗi khung hình đặt vị trí tiêu đề + thẻ, rồi các mảnh tự bay vào / bị hút (GSAP ticker).
    const swallows = [new Swallow(head, SplitText), new Swallow(card, SplitText)];
    for (const s of swallows) s.dust = { extra: 0 }; // dây sáng rơi từ chỗ thật (phía trên hố) xuống mặt phẳng đĩa, ~nửa vòng rồi khuất sau quả cầu
    // phần Giới thiệu = tấm phẳng cố định trong không gian 3D chung: phía TRÊN và gần hố đen (shared/space.ts)
    const panel = slidePanel(scene, 1);
    for (const s of swallows) s.space = panel;
    const onResize = () => swallows.forEach((s) => s.invalidate());
    addEventListener('resize', onResize, { passive: true });
    let wasOrbit = false;
    let lastScale = 1;
    const start = performance.now();
    const tick = () => {
      const items = [head, card];
      if (!this.orbit()) {
        if (wasOrbit) {
          swallows.forEach((s) => s.destroy());
          unplace(items);
          panel.reset();
          scene.style.visibility = '';
        }
        wasOrbit = false;
        return;
      }
      wasOrbit = true;
      const { enter, exit, on } = slideState(1);
      if (!on) {
        scene.style.visibility = 'hidden';
        return;
      }
      tickHoleCam();
      panel.update();
      scene.style.visibility = panel.behind ? 'hidden' : 'visible';
      const hole = holeNow();
      const W = innerWidth;
      const H = innerHeight;
      const t = (performance.now() - start) / 1000;
      // tiêu đề nằm SÁT ngay trên thẻ; cả khối (tiêu đề + thẻ) canh giữa khoảng còn lại (dưới menu, chừa đáy cho nút chuyển phần),
      // thẻ trôi nhẹ như đang bay trên quỹ đạo
      const hx = (W - head.offsetWidth) / 2;
      const TOP = 134; // dưới thanh menu
      const GAP = 18; // khoảng tiêu đề → thẻ
      const headH = head.offsetHeight;
      // màn thấp: thu nhỏ thẻ cho vừa (trang không cuộn), chừa đáy 80px cho nút chuyển phần
      const avail = H - 80 - TOP - headH - GAP;
      const sc = card.offsetHeight > avail ? Math.max(0.66, avail / card.offsetHeight) : 1;
      if (Math.abs(sc - lastScale) > 0.002) {
        lastScale = sc;
        swallows[1].invalidate();
      }
      const cw = card.offsetWidth * sc;
      const ch = card.offsetHeight * sc;
      const hy = TOP + Math.max(0, (avail - ch) / 2);
      // thẻ đứng yên (không trôi lên xuống / qua lại)
      const cx = (W - cw) / 2;
      const cy = hy + headH + GAP;
      head.style.transform = `translate3d(${hx.toFixed(1)}px, ${hy.toFixed(1)}px, 0)`;
      card.style.transformOrigin = '0 0';
      card.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0)` + (sc < 1 ? ` scale(${sc.toFixed(3)})` : '');
      // vào phần: hiện ra tại chỗ, đồng loạt (mờ nhoè → rõ) như phần Mở đầu — KHÔNG ghép từ hạt sáng; rời phần vẫn tan thành dây sáng
      swallows[0].frame(hx, hy, enter, exit, hole, W, H, 'appear');
      swallows[1].frame(cx, cy, enter, exit, hole, W, H, 'appear');
    };
    gsap.ticker.add(tick);
    this.motion.add({
      kill: () => {
        gsap.ticker.remove(tick);
        removeEventListener('resize', onResize);
        swallows.forEach((s) => s.destroy());
        panel.reset();
      },
    });
  }
}
