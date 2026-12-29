import { largeImageUrl } from '../shared/drive';
import { AfterViewInit, Component, DestroyRef, ElementRef, HostListener, OnDestroy, computed, effect, inject, signal, viewChild } from '@angular/core';
import { projectCategory } from '../shared/category-link';
import { Project } from '../data/portfolio.data';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, PlainPipe } from '../shared/rich-text';
import { loadGsap, loadSplitText, prefersReducedMotion, useMotion } from '../animations/motion';
import { coverHole, holeCovered, tickHoleCam } from '../shared/hole-camera';
import { unplace, useMobileUi, useOrbitMode } from '../shared/orbit';
import { deckTransition, slideState } from '../shared/deck';
import { Swallow, applyWarp, holeNow, makeSeed, warpCss } from '../shared/spaghetti';
import { slidePanel } from '../shared/space';
import { Cloud, DustOpts, drawDust, dustActive, dustKeep, sampleCloud, warmImages } from '../shared/dust';
import { EDIT_PREVIEW } from '../shared/edit-mode';

/** Album trôi vào: đà đẩy giảm theo hàm mũ với hằng số thời gian này (giây) → ~6 giây là vào chỗ (trôi từ từ). */
const BOOST_TAU = 2;
/** Tốc độ trôi của đoàn album trên cung nhìn thấy (px/giây, đo dọc đường đi). */
const RING_SPEED = 70;
/** Album ra khỏi mép phải → hiện lại ở mép trái sau ngần này giây (không phải đi hết 1 vòng). */
const RING_GAP_S = 1.5;
/** Album đang trôi nổi (đã kéo ra khỏi dãy) mà không được bấm / giữ trong ngần này giây → mờ dần rồi về lại dãy. */
const FLOAT_IDLE_S = 7;
/** Thời gian mờ dần của album trôi nổi (giây). */
const FLOAT_FADE_S = 2;
/** Album rời phần (chuyển phần): tan thành dây sáng như các phần khác (xoáy vào hố, số vòng tự tính). */
const DUST = { extra: -1, outside: true, density: 0.35 }; // album lớn + nhiều → chỉ vẽ ~1/3 số dây / hạt cho đỡ giật
/** Album về lại dãy (sau khi biến mất): hiện dần trong ngần này giây ngay tại chỗ của nó. */
const RETURN_S = 0.6;
/** Đổi thể loại: dãy cũ mờ hết trong ngần này giây (từ phải sang trái). */
const LEAVE_S = 0.9;
/** Đoàn album đã trôi vào tới giữa thì chạy chậm lại còn ngần này phần tốc độ (giữ mãi). */
const CRUISE = 0.7;
/** Đà đẩy lúc mới vào (lướt nhanh ban đầu): phần quãng đường được đẩy (1 = đẩy tới giữa cung). */
const BOOST_K = 0.45;
/** 2 đầu cung nhìn thấy (vừa vào ở mép trái / sắp ra mép phải): nhanh hơn ngần này phần. */
const EDGE_BOOST = 0.1;
const smooth01 = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Độ mờ khi đổi thể loại của thẻ ở toạ độ x: bên phải mờ trước. */
const leaveFade = (leave: number, x: number, W: number) => {
  if (leave <= 0) return 1;
  const st = 0.55 * Math.min(1, Math.max(0, 1 - x / W));
  return 1 - Math.min(1, Math.max(0, (leave - st) / 0.4));
};
/** Album trôi nổi để yên lâu: KHÔNG dây sáng, chỉ mờ dần rồi mất. */
const fadeOut = (p: number) => {
  const k = Math.min(1, Math.max(0, p));
  return 1 - k * k * (3 - 2 * k);
};

/**
 * Album bị kéo ra khỏi dãy: trôi nổi tự do (kéo được, quăng được).
 * state: 'drag' = đang giữ; 'free' = đã thả, trôi theo đà; 'fade' = tan vào đĩa; 'wait' = đã biến mất, chờ chỗ trống
 * của nó trong dãy đi vào phần khuất (ngoài màn hình) để quay về dãy.
 */
interface Float {
  state: 'drag' | 'free' | 'fade' | 'wait';
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** điểm giữ so với tâm thẻ */
  ox: number;
  oy: number;
  rot: number;
  sc: number;
  idle: number;
  fade: number;
  lastX: number;
  lastY: number;
  lastT: number;
  moved: boolean;
}
const REST_W = { dx: 0, dy: 0, phi: 0, a: 1, b: 1, twist: 0, op: 1, blur: 0 };

interface Roll {
  name: string;
  /** Vị trí trong dữ liệu (để mở đúng album và sửa ở /admin). */
  ci: number;
  gi: number;
  items: Project[];
}

/** Album đang mở: lưu theo vị trí → dữ liệu đổi (vd đang sửa ở /admin) thì cửa sổ cập nhật theo. */
interface AlbumRef {
  ci: number;
  gi: number;
  ai: number;
}

/**
 * Dự án — "zoom xuống nửa dưới hố đen": tiêu đề + các nút thể loại (Tốt nghiệp · Concept · Sự kiện...).
 * Mặc định chọn thể loại đầu tiên. Máy tính (trang dạng slide, shared/deck.ts): lớp cố định trọn màn hình, mỗi thể loại con (vd: Lễ tốt nghiệp, Pre-graduation)
 * là 1 vòng quỹ đạo quanh vành hố đen; album trôi từ mép TRÁI sang mép PHẢI (cùng chiều đĩa sáng), ra khỏi mép phải
 * thì ~1.5 giây sau vào lại ở mép trái; rê chuột lên album KHÔNG làm dừng. Nắm kéo được từng album (trôi nổi, quăng đi;
 * ra khỏi màn hình hoặc để yên 7 giây thì tan vào đĩa rồi về lại dãy — chỗ của nó trong dãy để trống tới lúc đó).
 * Nhiều thể loại con quá thì lăn chuột để xem thêm các vòng (chỉ cuộn các vòng, không chuyển phần).
 * Vào phần: bay vào từ bên trái; rời phần: bị hút từng từ / nút / album vào vùng đen (shared/spaghetti.ts).
 * Điện thoại / màn nhỏ / giảm chuyển động: mỗi thể loại con là 1 hàng album cuộn ngang.
 * Bấm 1 album → cửa sổ xem ảnh (lưới ảnh), bấm 1 ảnh → xem phóng to toàn màn hình.
 */
import { EditedImgComponent } from '../shared/edited-img.component';
import { ZoomDirective } from '../shared/zoom.directive';
import { baseImageUrl, editAspect, parseImage } from '../shared/image-edit';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { FitTextDirective } from '../shared/fit-text.directive';
import { TabLineDirective } from '../shared/ui-motion';

/** Tỉ lệ rộng / cao của ảnh album đã đọc được (nhớ trong tab) + ảnh đang tải để đọc. */
const RATIOS = new Map<string, number>();
const PROBING = new Set<string>();
/** Dãy album bố cục thường: tốc độ trôi (px/giây, TRÁI → PHẢI) + thời gian đà quăng chậm dần về tốc độ thường. */
const STRIP_SPEED = 24;
const STRIP_RELAX_S = 0.9;
interface StripState {
  /** độ dịch hiện tại (px, trong [-set, 0)) */
  x: number;
  /** tốc độ (px/giây) */
  v: number;
  /** bề rộng 1 bộ album (0 = chưa đo) */
  set: number;
  drag: boolean;
  /** bề rộng khung lúc đo */
  w: number;
}

@Component({
  selector: 'app-projects',
  imports: [TabLineDirective, RichPipe, PlainPipe, EditedImgComponent, EditTargetDirective, FitTextDirective, ZoomDirective],
  host: { '[class.orbit]': 'orbit()' },
  template: `
    <section id="projects-scene" class="scene" [class.section]="!orbit()" [class.section-alt]="!orbit()" #scene>
      <!-- đích của nút "Dự án" ở phần mở đầu (điện thoại) -->
      <span id="projects" class="anchor" aria-hidden="true"></span>
      <div class="pin" #pin>
        <div class="o-item head-wrap" #head appEditAdd="projects/categories" appEditAddLabel="Thêm thể loại">
          <div class="head">
            <!-- tiêu đề + lời dẫn chung 1 cột: lời dẫn nằm ngay dưới tiêu đề (không bị đẩy xuống theo khối nút thể loại) -->
            <div class="lead">
              <h2 class="section-title"><span data-suck="chars" [innerHTML]="d().projects.title | rich"></span></h2>
              @if (d().projects.intro && !mobile()) {
                <p class="intro"><span data-suck="chars" [innerHTML]="d().projects.intro | rich"></span></p>
              }
            </div>
            @if (categories().length) {
              <div class="filters">
                <!-- điện thoại: các nút thể loại luôn 1 hàng vừa trang; tên dài thì cả hàng cùng co chữ (appFit) -->
                <div class="pills" role="tablist" appTabLine appFit="row" [fitOn]="mobile()">
                  @for (c of categories(); track c) {
                    <button
                      type="button"
                      role="tab"
                      data-suck="whole"
                      [appEdit]="'projects/categories/' + categoryIndex(c)"
                      appEditLabel="thể loại"
                      class="pill"
                      [class.active]="(pendingCat() ?? selected()) === c"
                      [attr.aria-selected]="(pendingCat() ?? selected()) === c"
                      aria-controls="project-rolls"
                      (click)="choose(c)"
                    >
                      <span [innerHTML]="c | rich"></span>
                    </button>
                  }
                </div>
                @if (d().projects.chooseHint && !mobile()) {
                  <span class="hint"><span data-suck="chars" [innerHTML]="d().projects.chooseHint | rich"></span></span>
                }
              </div>
            }
          </div>
        </div>

        @if (selected()) {
          <!-- tên album luôn 1 dòng: 1 tên dài quá thì mọi tên cùng co chữ (appFit, cả máy tính) -->
          <div class="rings" id="project-rolls" role="tabpanel" appFit [fitGroups]="fitGroups">
            @for (r of rolls(); track $index; let ri = $index) {
              <div
                class="ring"
                [appEdit]="'projects/categories/' + r.ci + '/groups/' + r.gi"
                appEditLabel="thể loại con"
                [appEditAdd]="'projects/categories/' + r.ci + '/groups/' + r.gi + '/albums'"
                appEditAddLabel="Thêm album"
              >
                @if (r.name) {
                  <h3 class="roll-title"><span [innerHTML]="r.name | rich"></span></h3>
                }
                <div class="film">
                  <button type="button" class="arrow prev ico-btn" (click)="scrollRoll($event, -1)" aria-label="Cuộn sang trái"><span class="ico ico-prev" aria-hidden="true"></span></button>
                  <!-- rê chuột vào 1 album → cả vòng (thể loại con) đó ngừng quay -->
                  <!-- điện thoại / màn nhỏ: dãy tự trôi chậm TRÁI → PHẢI thành vòng kín (album lặp), đè + vuốt ngang để kéo (stripDown) -->
                  <div class="strip" (pointerdown)="stripDown($event)">
                    <div class="track" [attr.data-n]="r.items.length">
                    <!-- máy tính (quỹ đạo): tái dùng thẻ theo vị trí (thẻ mới chưa được đặt chỗ sẽ nháy ở góc); điện thoại: khoá theo thể loại
                         → đổi thể loại thì thẻ cũ bị gỡ NGAY, thẻ mới hiện khung chờ (pending) tới khi ảnh tải xong -->
                    @for (project of orbit() ? r.items : loopOf(r.items); track orbit() ? $index : selected() + ':' + $index) {
                      <button
                        type="button"
                        class="card pending"
                        [attr.tabindex]="$index >= r.items.length ? -1 : null"
                        (click)="cardClick($event, { ci: r.ci, gi: r.gi, ai: $index % r.items.length })"
                        (pointerdown)="grab($event)"
                        [appEdit]="'projects/categories/' + r.ci + '/groups/' + r.gi + '/albums/' + ($index % r.items.length)"
                        appEditLabel="album"
                      >
                        @if (project.cover || project.images[0]) {
                          <app-img class="card-img" [src]="project.cover || project.images[0]" [alt]="project.title | plain" fit="cover" [width]="300" [height]="200" loading="lazy" />
                        }
                        <!-- khung chờ (skeleton) khi ảnh bìa chưa tải xong; bỏ lớp pending khi ảnh tải xong / lỗi (onCardImg) -->
                        <span class="sk-card" aria-hidden="true"></span>
                        <span class="shade"></span>
                        <!-- hàng trên: "Góc trái" (date) + tên thể loại con góc phải; luôn 1 dòng, co chung với tên album (appFit của .rings) -->
                        @if (project.date || (orbit() && r.name)) {
                          <span class="top">
                            @if (project.date) {
                              <span class="date" data-fit="date"><span [innerHTML]="project.date | rich"></span></span>
                            }
                            @if (orbit() && r.name) {
                              <span class="sub" data-fit="sub"><span [innerHTML]="r.name | rich"></span></span>
                            }
                          </span>
                        }
                        <span class="foot">
                          <span class="name" data-fit [attr.title]="project.title | plain"><span [innerHTML]="project.title | rich"></span></span>
                        </span>
                      </button>
                    }
                    </div>
                  </div>
                  <button type="button" class="arrow next ico-btn" (click)="scrollRoll($event, 1)" aria-label="Cuộn sang phải"><span class="ico ico-next" aria-hidden="true"></span></button>
                </div>
                <!-- điện thoại: lời dẫn "Bấm vào album..." nhỏ, xám, dưới mỗi dãy, canh phải -->
                @if (mobile() && d().projects.intro) {
                  <p class="roll-hint"><span [innerHTML]="d().projects.intro | rich"></span></p>
                }
              </div>
            } @empty {
              <div class="empty-wrap" [appEdit]="'projects/categories/' + categoryIndex(selected()!)" appEditLabel="thể loại" [appEditAdd]="'projects/categories/' + categoryIndex(selected()!) + '/groups'" appEditAddLabel="Thêm thể loại con">
                <p class="empty"><span [innerHTML]="d().projects.emptyCategory | rich"></span></p>
              </div>
            }
          </div>
        }
      </div>
    </section>

    <!-- Cửa sổ album: tên (trái) · ngày (phải) · lưới ảnh -->
    @if (album(); as a) {
      <div class="album-backdrop" (click)="closeAlbum()" (wheel)="wheelAlbum($event)">
        <div
          class="album glass"
          [appEdit]="'projects/categories/' + albumRef()!.ci + '/groups/' + albumRef()!.gi + '/albums/' + albumRef()!.ai"
          appEditLabel="album"
          role="dialog" aria-modal="true" [attr.aria-label]="a.title | plain" (click)="$event.stopPropagation()">
          <header class="album-head">
            <div class="album-name" appFit>
              <h3 data-fit><span [innerHTML]="a.title | rich"></span></h3>
            </div>
            <div class="album-right">
              @if (a.date) {
                <span class="album-date"><span [innerHTML]="a.date | rich"></span></span>
              }
              <button type="button" class="round close ico-btn" (click)="closeAlbum()" [attr.aria-label]="d().projects.closeLabel | plain"><span class="ico ico-close" aria-hidden="true"></span></button>
            </div>
          </header>
          <div class="album-body" #albumBody>
            @if (photos().length) {
              <!-- các cột rộng hẹp khác nhau chút ít để ĐÁY CÁC CỘT LUÔN BẰNG NHAU (ảnh tự phóng to / thu nhỏ theo cột) -->
              <div class="masonry">
                @for (col of grid(); track $index) {
                  <div class="col" [style.width.px]="col.w">
                    @for (t of col.items; track t.url) {
                      <button type="button" class="tile" [style.aspect-ratio]="t.r" (click)="openViewer(t.i)">
                        <app-img [src]="t.url" [alt]="(a.title | plain) + ' ' + (t.i + 1)" fit="cover" loading="lazy" />
                      </button>
                    }
                  </div>
                }
              </div>
            } @else {
              <p class="empty"><span [innerHTML]="d().projects.emptyAlbum | rich"></span></p>
            }
          </div>
        </div>
      </div>
    }

    <!-- Xem 1 ảnh phóng to -->
    @if (viewer() !== null) {
      <!-- máy tính: kính lúp, bấm đúp 150%, lăn chuột phóng to / thu nhỏ (điện thoại vẫn vuốt để chuyển ảnh) -->
      <div class="lightbox" appZoom zoomTarget=".lb-img" [zoomKey]="viewer()" [zoomTouch]="false" (click)="closeViewer()" (touchstart)="swipeStart($event)" (touchmove)="swipeMove($event)" (touchend)="swipeEnd($event)" (touchcancel)="swipeEnd($event)">
        <button type="button" class="round lb-close ico-btn" (click)="closeViewer()" [attr.aria-label]="d().projects.closeLabel | plain"><span class="ico ico-close" aria-hidden="true"></span></button>
        <div class="lb-title">{{ (viewer() ?? 0) + 1 }}/{{ photos().length }}</div>
        @if (photos().length > 1) {
          <button type="button" class="round lb-nav prev ico-btn" (click)="step(-1, $event)" aria-label="Ảnh trước"><span class="ico ico-prev" aria-hidden="true"></span></button>
          <button type="button" class="round lb-nav next ico-btn" (click)="step(1, $event)" aria-label="Ảnh sau"><span class="ico ico-next" aria-hidden="true"></span></button>
        }
        <app-img class="lb-img" [src]="large(photos()[viewer() ?? 0])" [alt]="album()?.title ?? '' | plain" fit="natural" (click)="$event.stopPropagation()" />
      </div>
    }
  `,
  styles: `
    /* ----- Bố cục xếp chồng (điện thoại, màn nhỏ, giảm chuyển động) ----- */
    .scene { position: relative; }
    .anchor { position: absolute; top: 0; left: 0; width: 1px; height: 1px; pointer-events: none; }
    .head-wrap { width: min(100% - 48px, var(--max-width)); margin-inline: auto; }
    .rings { display: grid; grid-template-columns: minmax(0, 1fr); gap: clamp(28px, 4vw, 44px); margin-top: clamp(28px, 4vw, 44px); }
    .roll-title { width: min(100% - 48px, var(--max-width)); margin: 0 auto 14px; }
    .film { position: relative; }
    .empty-wrap { width: min(100% - 48px, var(--max-width)); margin-inline: auto; }

    /* ----- Trang dạng slide (máy tính): mỗi thể loại con là 1 vòng quỹ đạo quanh vành hố đen ----- */
    :host(.orbit) .scene { position: fixed; inset: 0; z-index: 1; visibility: hidden; }
    :host(.orbit) .pin { position: absolute; inset: 0; overflow: hidden; }
    /* nhiều vòng quá → cuộn được: vòng trôi lên dưới tiêu đề thì mờ dần (--band = mép trên dải vòng) */
    :host(.orbit) .rings.scrolls {
      -webkit-mask-image: linear-gradient(180deg, transparent calc(var(--band, 300px) - 70px), #000 var(--band, 300px));
      mask-image: linear-gradient(180deg, transparent calc(var(--band, 300px) - 70px), #000 var(--band, 300px));
    }
    :host(.orbit) .head-wrap { position: absolute; left: 0; top: 0; margin: 0; width: min(100vw - 180px, var(--max-width)); } /* chừa mép cho mũi tên */
    :host(.orbit) .rings,
    :host(.orbit) .ring,
    :host(.orbit) .film { position: absolute; inset: 0; margin: 0; display: block; pointer-events: none; }
    :host(.orbit) .roll-title,
    :host(.orbit) .arrow { display: none; }
    :host(.orbit) .strip { display: block; overflow: visible; padding: 0; touch-action: auto; cursor: auto; }
    :host(.orbit) .card { position: absolute; left: 0; top: 0; width: var(--cw, 300px); pointer-events: auto; scroll-snap-align: none; touch-action: none; }
    /* album đổi cỡ (0.6–1) + xoay + mờ dần ở 2 mép mỗi khung hình: giữ mỗi album là 1 lớp riêng đã vẽ sẵn để trình duyệt
       chỉ co / xoay lớp đó, không vẽ lại ảnh mỗi khung (vẽ lại không kịp → thẻ trống 1 khung = chớp nháy) */
    :host(.orbit) .card { will-change: transform, opacity; backface-visibility: hidden; }
    /* thẻ vừa được tạo (thể loại mới nhiều album hơn) chưa được tick() đặt chỗ → ẩn, không nháy ở góc trên trái 1 khung.
       tick() luôn ghi opacity / visibility trực tiếp lên thẻ nên quy tắc này chỉ có tác dụng tới khung hình đầu. */
    :host(.orbit) .card:not([style*='opacity']) { visibility: hidden; }
    :host(.orbit) .card.floating { z-index: 3; cursor: grab; }
    :host(.orbit) .card.dragging { cursor: grabbing; }
    :host(.orbit) .empty-wrap { position: absolute; left: 0; right: 0; top: 60%; text-align: center; pointer-events: auto; }


    /* ----- Tiêu đề + nút thể loại ----- */
    .head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 20px 40px;
      flex-wrap: wrap;
    }
    .head .section-title { margin-bottom: 0; }
    .filters {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 16px;
      padding-top: 6px;
    }
    .pills { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
    /* nút thể loại: chỉ chữ (không viên nang); đang chọn = chữ sáng nhấp nháy + gạch dưới */
    .pill {
      --pad-x: 20px;
      position: relative;
      padding: 9px var(--pad-x);
      border-radius: 8px;
      border: 0;
      background: transparent;
      color: var(--muted);
      font: inherit;
      font-size: 0.9rem;
      font-weight: 500;
      cursor: pointer;
      transition: border-color var(--ease-ui), color var(--ease-ui), background-color var(--ease-ui);
    }
    .pill:hover { color: var(--text); border-color: var(--border-ghost); }
    .pill.active { color: var(--text); text-shadow: var(--neon); }
    .pill.active::after { content: ''; position: absolute; left: var(--pad-x); right: var(--pad-x); bottom: 2px; height: 1px; background: var(--toggle-line); box-shadow: var(--toggle-line-glow); }
    .hint { font-size: 0.8rem; letter-spacing: 0.02em; color: var(--label); } /* chỉ hoa chữ đầu, không IN HOA cả câu */
    .lead { min-width: 0; }
    .intro { color: var(--muted); margin: 12px 0 0; }
    .empty { color: var(--muted); margin: 0; }

    /* ----- Các cuộn phim ----- */
    .roll-title {
      font-family: var(--font-display);
      font-size: clamp(1rem, 1.8vw, 1.25rem);
      font-weight: 400;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    /* Hàng album tràn hết chiều ngang, tự trôi thành vòng kín (.track dịch bằng transform, startStrips); vuốt dọc vẫn cuộn trang */
    .strip {
      overflow: hidden;
      padding: 6px 0;
      touch-action: pan-y;
      cursor: grab;
      user-select: none;
      -webkit-user-select: none;
    }
    .track {
      display: flex;
      gap: 16px;
      width: max-content;
      will-change: transform;
    }
    :host(.orbit) .track { display: block; width: auto; will-change: auto; }

    /* Thẻ album bo 20px: ngày góc trên, tên đè lên ảnh dưới lớp gradient đen */
    .card {
      position: relative;
      flex: none;
      width: min(clamp(240px, 28vw, 340px), max(180px, 55svh)); /* cửa sổ thấp: album không cao quá ~37% màn hình */
      aspect-ratio: 3 / 2;
      padding: 0;
      overflow: hidden;
      border-radius: 20px;
      border: 1px solid var(--border);
      background: var(--card);
      color: var(--text);
      font: inherit;
      text-align: left;
      cursor: pointer;
      transition: border-color var(--ease-ui);
    }
    .card:hover { border-color: var(--border-ghost); }
    .card-img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      transition: transform 0.6s cubic-bezier(0.2, 0.7, 0.2, 1);
    }
    .card:hover .card-img { transform: scale(1.04); }
    .shade { position: absolute; inset: 0; background: var(--card-shade); }
    /* khung chờ: ảnh bìa chưa tải xong → ẩn ảnh, hiện ô nền "thở" (GSAP, pulsePending) */
    .sk-card { display: none; position: absolute; inset: 0; background: var(--cell-ticked); }
    .card.pending .sk-card { display: block; }
    .card.pending .card-img { opacity: 0; }
    /* hàng trên của thẻ: "Góc trái" | tên thể loại con (góc phải). Mọi chữ trên thẻ luôn 1 dòng: chữ dài thì
       MỌI thẻ cùng co, MỖI LOẠI co riêng (--fit-date / --fit-sub / --fit của tên album, fitGroups của .rings); chữ đã ở cỡ tối thiểu 0.75rem thì co khoảng giãn chữ,
       vẫn không vừa mới "…" */
    .top {
      position: absolute;
      top: 16px;
      left: 18px;
      right: 18px;
      display: flex;
      justify-content: space-between;
      gap: 10px;
    }
    .date,
    .sub {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 0.75rem;
      font-weight: 500;
      text-transform: uppercase;
    }
    .date {
      letter-spacing: calc(0.18em * var(--fit-date, 1));
      font-variant-numeric: tabular-nums;
      color: var(--muted);
    }
    .sub {
      margin-left: auto;
      letter-spacing: calc(0.14em * var(--fit-sub, 1));
      color: var(--text);
    }
    .foot {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
      padding: 16px 18px;
    }
    /* tên album luôn 1 dòng (dài quá thì "…", rê chuột xem đủ tên) */
    .name { min-width: 0; flex: 1; font-weight: 500; font-size: max(0.75rem, calc(1rem * var(--fit, 1))); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    .arrow {
      position: absolute;
      top: 50%;
      z-index: 1;
      width: 44px;
      height: 44px;
      translate: 0 -50%;
      border-radius: 50%;
      border: 1px solid var(--border);
      background: var(--nav-bg);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      color: var(--text);
      font-size: 1.6rem;
      line-height: 1;
      cursor: pointer;
      opacity: 0;
      transition: opacity var(--ease-ui), border-color var(--ease-ui);
    }
    .arrow.prev { left: 12px; }
    .arrow.next { right: 12px; }
    .arrow:hover { border-color: var(--border-ghost); }
    .film:hover .arrow,
    .arrow:focus-visible { opacity: 1; }
    @media (hover: none) {
      .arrow { display: none; }
    }

    /* ----- Cửa sổ album ----- */
    .album-backdrop {
      position: fixed;
      inset: 0;
      z-index: 56; /* trên nút chatbot (55), dưới thông báo cập nhật (60) */
      display: grid;
      place-items: center;
      padding: clamp(12px, 4vw, 48px);
      background: var(--overlay);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
    }
    .album {
      display: flex;
      flex-direction: column;
      width: min(1040px, 100%);
      max-height: 100%;
      overflow: hidden;
      background: var(--nav-bg-solid);
    }
    .album-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 20px clamp(18px, 3vw, 32px);
      border-bottom: 1px solid var(--border);
    }
    .album-name { display: grid; gap: 2px; min-width: 0; }
    .album-name h3 { margin: 0; font-family: var(--font-display); font-size: max(0.75rem, calc(clamp(1.2rem, 2.8vw, 1.75rem) * var(--fit, 1))); font-weight: 400; letter-spacing: 0.06em; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .album-right { display: flex; align-items: center; gap: 14px; }
    .album-date { font-size: clamp(0.95rem, 2.2vw, 1.25rem); font-weight: 400; color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .album-body {
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: clamp(12px, 2vw, 18px);
    }
    /* Lưới ảnh theo cột (grid() tính bề rộng từng cột để mọi cột cao bằng nhau) */
    .masonry { display: flex; align-items: flex-start; gap: 10px; }
    .col { display: flex; flex-direction: column; gap: 10px; flex: none; min-width: 0; }
    .tile {
      display: block;
      width: 100%;
      margin: 0;
      padding: 0;
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
      background: var(--card);
      break-inside: avoid;
      cursor: zoom-in;
      transition: border-color var(--ease-ui);
    }
    .tile:hover { border-color: var(--border-ghost); }
    .tile app-img { width: 100%; height: 100%; }

    .round {
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.05);
      color: var(--text);
      cursor: pointer;
      border-radius: 50%;
      transition: border-color var(--ease-ui), background-color var(--ease-ui);
    }
    .round:hover { border-color: var(--border-ghost); background: rgba(255, 255, 255, 0.1); }
    .close { flex: none; width: 40px; height: 40px; font-size: 0.95rem; }

    /* ----- Xem ảnh phóng to ----- */
    .lightbox {
      position: fixed;
      inset: 0;
      z-index: 57;
      display: grid;
      place-items: center;
      padding: 64px 72px;
      background: var(--nav-bg-solid);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
    }
    .lb-img {
      max-width: 100%;
      border-radius: 12px;
      /* ảnh chưa chỉnh: theo kích thước ảnh, không cao quá màn hình */
      --img-w: auto;
      --img-max-h: calc(100dvh - 128px);
    }
    /* ảnh đã chỉnh: tự tính rộng theo tỉ lệ khung cắt (--r do app-img đặt) */
    .lb-img.edited { width: min(100%, calc((100dvh - 128px) * var(--r))); }
    .lb-title { position: absolute; top: 20px; left: 24px; color: var(--muted); font-weight: 600; }
    /* ảnh đã phóng to tràn ra thì nút + số thứ tự vẫn nằm trên */
    .lightbox .round, .lightbox .lb-title { z-index: 2; }
    .lightbox { overflow: hidden; }
    .lb-close { position: absolute; top: 14px; right: 16px; width: 42px; height: 42px; font-size: 1rem; }
    .lb-nav { position: absolute; top: 50%; transform: translateY(-50%); width: 50px; height: 50px; font-size: 1.8rem; line-height: 1; }
    .lb-nav.prev { left: 8px; }
    .lb-nav.next { right: 8px; }

    /* ===== Giao diện điện thoại (html.m-ui) ===== */
    :host-context(html.m-ui) .head { flex-direction: column; align-items: stretch; gap: 16px; }
    :host-context(html.m-ui) .lead { text-align: center; }
    :host-context(html.m-ui) .filters { width: 100%; max-width: 100%; align-items: center; padding: 0; }
    :host-context(html.m-ui) .pills { width: 100%; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; justify-content: safe center; /* chữ ≥ 0.75rem không vừa → vuốt ngang, không cắt mép trái */ gap: calc(6px * var(--fit, 1)); padding: 0; }
    @media (pointer: coarse) { .pill { min-height: 44px; } } /* cảm ứng: nút thể loại cao ≥ 44px */
    :host-context(html.m-ui) .pill { --pad-x: calc(14px * var(--fit, 1)); flex: none; white-space: nowrap; padding: calc(8px * var(--fit, 1)) var(--pad-x); font-size: max(0.75rem, calc(0.85rem * var(--fit, 1))); }
    :host-context(html.m-ui) .head-wrap,
    :host-context(html.m-ui) .roll-title { width: calc(100% - 32px); }
    :host-context(html.m-ui) .rings { gap: 22px; margin-top: 22px; }
    :host-context(html.m-ui) .roll-title { margin-bottom: 10px; font-size: 0.85rem; }
    /* thẻ album to: màn dọc hẹp (điện thoại) ~1.5 album / màn hình, màn rộng hơn (tỉ lệ ≥ 3:4, máy tính bảng / màn ngang) ~2 album;
       màn ngang thấp (vd 844 × 390) giới hạn theo chiều cao để không to quá */
    :host-context(html.m-ui) .track { gap: 10px; }
    :host-context(html.m-ui) .card { --per: 1.5; width: min(calc((100vw - 16px - 10px) / var(--per)), max(160px, 65svh)); border-radius: 14px; }
    @media (min-aspect-ratio: 3/4) { :host-context(html.m-ui) .card { --per: 2; } }
    :host-context(html.m-ui) .top { top: 9px; left: 10px; right: 10px; gap: 6px; }
    :host-context(html.m-ui) .date { letter-spacing: calc(0.08em * var(--fit-date, 1)); }
    :host-context(html.m-ui) .foot { padding: 8px 10px; }
    /* tên album: co chung cho vừa 1 dòng, KHÔNG xuống dòng, không nhỏ hơn 0.75rem (vẫn không vừa thì "…") */
    :host-context(html.m-ui) .name { font-size: max(0.75rem, calc(0.8rem * var(--fit, 1))); }
    .roll-hint { width: calc(100% - 32px); margin: 8px auto 0; text-align: right; font-size: 0.75rem; color: var(--faint); }

    @media (max-width: 720px) {
      .filters { align-items: flex-start; max-width: 100%; }
      /* nhiều thể loại: 1 hàng vuốt ngang (không rớt dòng lộn xộn) */
      .pills { justify-content: flex-start; flex-wrap: nowrap; overflow-x: auto; max-width: 100%; scrollbar-width: none; padding-bottom: 2px; }
      .pills::-webkit-scrollbar { display: none; }
      .pill { flex: none; }
      .lightbox { padding: 56px 8px; }
      .album-head { padding: 14px 16px; }
    }
    /* cảm ứng: nút đóng cửa sổ album / ảnh phóng to ≥ 44px */
    @media (pointer: coarse) {
      .close { width: 44px; height: 44px; }
      .lb-close { width: 44px; height: 44px; }
    }
  `,
})
export class ProjectsComponent implements AfterViewInit, OnDestroy {
  readonly d = inject(PortfolioService).data;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Ảnh bìa album tải xong / lỗi (load không nổi bọt → bắt ở pha capture trên host): bỏ khung chờ, ảnh hiện dần. */
  private readonly cardImgDone = (() => {
    const on = (e: Event) => {
      const img = e.target as HTMLElement;
      if (img.tagName !== 'IMG') return;
      const card = img.closest<HTMLElement>('.card.pending');
      if (!card) return;
      card.classList.remove('pending');
      if (prefersReducedMotion()) return;
      const pic = card.querySelector<HTMLElement>('.card-img');
      loadGsap().then(({ gsap }) => {
        gsap.killTweensOf(card.querySelector('.sk-card'));
        if (pic && e.type === 'load') gsap.fromTo(pic, { opacity: 0 }, { opacity: 1, duration: 0.35, ease: 'power2.out', clearProps: 'opacity' });
      });
    };
    const el = this.host.nativeElement;
    el.addEventListener('load', on, true);
    el.addEventListener('error', on, true);
    inject(DestroyRef).onDestroy(() => {
      el.removeEventListener('load', on, true);
      el.removeEventListener('error', on, true);
    });
    return true;
  })();
  private readonly motion = useMotion();

  readonly orbit = useOrbitMode();
  readonly mobile = useMobileUi();
  private readonly scene = viewChild.required<ElementRef<HTMLElement>>('scene');
  private readonly pin = viewChild.required<ElementRef<HTMLElement>>('pin');
  private readonly headRef = viewChild.required<ElementRef<HTMLElement>>('head');
  /** Thể loại khách đã bấm; chưa bấm thì dùng thể loại đầu tiên. */
  private readonly chosen = signal<string | null>(null);
  readonly selected = computed(() => {
    const c = this.chosen();
    return c && this.categories().includes(c) ? c : (this.categories()[0] ?? null);
  });
  /** Album vừa về lại dãy → thời gian đã hiện lại (giây). */
  private readonly returning = new Map<HTMLElement, number>();
  private readonly seeds = new WeakMap<HTMLElement, ReturnType<typeof makeSeed>>();
  /** hình hạt bụi của từng album (lấy mẫu lần đầu bị hút; đổi cỡ thẻ thì lấy lại) */
  private readonly clouds = new WeakMap<HTMLElement, { cloud: Cloud; cw: number }>();
  /** album đã đọc sẵn màu ảnh (để dây sáng đúng màu ảnh) */
  private readonly warmed = new WeakSet<HTMLElement>();
  /** Album đã bị kéo ra khỏi dãy (trôi nổi / chờ về dãy). */
  private readonly floats = new Map<HTMLElement, Float>();
  /** Vị trí + cỡ hiện tại của từng thẻ trên quỹ đạo (để bắt đầu kéo đúng chỗ). */
  private readonly placed = new WeakMap<HTMLElement, { x: number; y: number; rot: number; sc: number }>();
  /** Bố cục quỹ đạo: góc pha + tốc độ quay của từng vòng; độ hiện của album khi đổi thể loại. */
  private readonly spin = { phase: [] as number[], speed: [] as number[], boost: [] as number[], appear: 1, fresh: true, leave: 0 };
  /** Thể loại vừa bấm, đang chờ dãy cũ mờ hết (nút đã sáng ngay). */
  readonly pendingCat = signal<string | null>(null);
  readonly albumRef = signal<AlbumRef | null>(null);
  /** Cửa sổ album đang mở → tạm dừng vẽ hố đen phía sau (shared/hole-camera.ts coverHole). */
  private readonly coverFx = effect((onCleanup) => {
    if (!this.albumRef()) return;
    coverHole(true);
    onCleanup(() => coverHole(false));
  });
  readonly album = computed<Project | null>(() => {
    const r = this.albumRef();
    return r ? (this.d().projects.categories[r.ci]?.groups[r.gi]?.albums[r.ai] ?? null) : null;
  });
  private readonly albumBody = viewChild<ElementRef<HTMLElement>>('albumBody');
  private readonly bodyWatch = effect((onCleanup) => {
    const el = this.albumBody()?.nativeElement;
    if (!el) return;
    const pad = () => {
      const st = getComputedStyle(el);
      return el.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
    };
    this.bodyW.set(pad());
    const ro = new ResizeObserver(() => this.bodyW.set(pad()));
    ro.observe(el);
    onCleanup(() => ro.disconnect());
  });
  private readonly ratioWatch = effect(() => {
    const list = this.photos();
    if (list.length) queueMicrotask(() => this.probeRatios(list));
  });
  /** Vị trí ảnh đang phóng to (null = đóng). */
  readonly viewer = signal<number | null>(null);

  /** nhóm co chữ trên thẻ album: '' = tên album, 'date' = góc trái, 'sub' = góc phải (mỗi loại cùng cỡ ở mọi album) */
  readonly fitGroups = ['', 'date', 'sub'];
  readonly categories = computed(() => [...new Set(this.d().projects.categories.map((c) => c.name.trim()).filter(Boolean))]);

  /** Các cuộn phim của thể loại đang chọn = các thể loại con có album (gộp nếu trùng tên thể loại). */
  readonly rolls = computed<Roll[]>(() => {
    const cat = this.selected();
    if (!cat) return [];
    return this.d()
      .projects.categories.flatMap((c, ci) => (c.name.trim() === cat ? c.groups.map((g, gi) => ({ name: g.name.trim(), ci, gi, items: g.albums })) : []))
      .filter((r) => r.items.length);
  });

  /** Vị trí (trong dữ liệu) của thể loại đầu tiên có tên này. */
  categoryIndex(name: string): number {
    return this.d().projects.categories.findIndex((c) => c.name.trim() === name);
  }

  readonly large = largeImageUrl;

  readonly photos = computed(() => {
    const a = this.album();
    return a ? this.photosOf(a) : [];
  });

  /** Bề rộng vùng lưới ảnh của cửa sổ album (px, không tính lề trong). */
  private readonly bodyW = signal(0);
  /** Tỉ lệ rộng / cao đã biết của ảnh (tăng version → tính lại lưới). */
  private readonly ratioVer = signal(0);

  /**
   * Lưới ảnh album: chia ảnh (theo thứ tự) vào cột đang thấp nhất, rồi tính BỀ RỘNG từng cột sao cho mọi cột cao
   * bằng nhau (ảnh hiện đủ tỉ lệ, cột ít ảnh / ảnh ngang thì rộng ra → ảnh to lên). Cột i rộng w: cao = w·Σ(1/tỉ lệ) + khe.
   */
  readonly grid = computed(() => {
    this.ratioVer();
    const list = this.photos();
    const W = this.bodyW();
    const GAP = 10;
    if (!list.length || W <= 0) return [];
    const K = Math.max(1, Math.min(list.length, W >= 640 ? 3 : 2));
    const cols = Array.from({ length: K }, () => ({ s: 0, items: [] as { url: string; i: number; r: number }[] }));
    list.forEach((url, i) => {
      const r = RATIOS.get(url) ?? 1.5; // chưa biết tỉ lệ: tạm 3:2, biết rồi thì tính lại
      let k = 0;
      for (let j = 1; j < K; j++) if (cols[j].s < cols[k].s) k = j;
      cols[k].s += 1 / r;
      cols[k].items.push({ url, i, r });
    });
    const used = cols.filter((c) => c.items.length);
    const Wt = W - 1 - GAP * (used.length - 1); // chừa 1px tránh làm tròn tràn dòng
    // cao chung H: Σ w_k = Wt với w_k = (H − GAP·(n_k − 1)) / S_k
    const inv = used.reduce((a, c) => a + 1 / c.s, 0);
    const H = (Wt + used.reduce((a, c) => a + (GAP * (c.items.length - 1)) / c.s, 0)) / inv;
    return used.map((c) => ({ w: Math.max(40, (H - GAP * (c.items.length - 1)) / c.s), items: c.items }));
  });

  /** Đọc tỉ lệ ảnh album (ảnh đã căn khung: lấy từ thông số; ảnh thường: tải trước ở mức ưu tiên thấp, 6 ảnh cùng lúc). */
  private probeRatios(list: string[]): void {
    const todo: string[] = [];
    for (const url of list) {
      if (RATIOS.has(url) || PROBING.has(url)) continue;
      const e = parseImage(url).edit;
      if (e) RATIOS.set(url, editAspect(e));
      else todo.push(url);
    }
    this.ratioVer.update((v) => v + 1);
    let next = 0;
    const run = () => {
      if (next >= todo.length) return;
      const url = todo[next++];
      PROBING.add(url);
      const im = new Image();
      im.decoding = 'async';
      (im as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'low';
      const done = () => {
        PROBING.delete(url);
        if (im.naturalWidth && im.naturalHeight) {
          RATIOS.set(url, im.naturalWidth / im.naturalHeight);
          this.ratioVer.update((v) => v + 1);
        }
        run();
      };
      im.onload = done;
      im.onerror = done;
      im.src = parseImage(url).url;
    };
    for (let k = 0; k < 6; k++) run();
  }

  /** Ảnh của album: ảnh bìa + các ảnh trong album (không trùng). */
  photosOf(p: Project): string[] {
    const images = [...new Set(p.images.filter(Boolean))];
    // Ảnh bìa chỉ thêm (đứng đầu) nếu ảnh gốc của nó chưa có trong album — bìa cắt riêng cho thẻ không bị hiện trùng.
    const coverBase = baseImageUrl(p.cover);
    return coverBase && !images.some((v) => baseImageUrl(v) === coverBase) ? [p.cover, ...images] : images;
  }


  choose(category: string): void {
    if ((this.pendingCat() ?? this.selected()) === category) return;
    projectCategory.set(category);
    if (!this.orbit() || prefersReducedMotion()) {
      this.chosen.set(category);
      this.dropFloats();
      this.animateRolls();
      return;
    }
    // máy tính: dãy album đang thấy mờ dần LẦN LƯỢT TỪ PHẢI sang trái (spin.leave), xong mới đổi sang thể loại mới
    // → album mới bay vào từ ngoài mép trái như lần đầu
    const busy = this.pendingCat() !== null;
    this.pendingCat.set(category);
    if (busy) return;
    loadGsap().then(({ gsap }) => {
      gsap.to(this.spin, {
        leave: 1,
        duration: LEAVE_S,
        ease: 'none',
        overwrite: true,
        onComplete: () => {
          const next = this.pendingCat();
          this.pendingCat.set(null);
          if (next && next !== this.selected()) {
            // KHÔNG đặt lại leave ở đây: onComplete chạy TRONG khung hình của GSAP, trước tick() vẽ album → nếu leave = 0
            // ngay mà đoàn album chưa được xếp lại ra ngoài mép trái thì album cũ hiện rõ lại đúng 1 khung (nháy sáng).
            // fresh = true → tick() kế tiếp xếp đoàn mới ra ngoài mép trái (ẩn) rồi mới đặt leave = 0.
            this.spin.fresh = true;
            this.chosen.set(next);
            this.dropFloats();
            this.animateRolls();
          } else {
            this.spin.leave = 0;
          }
        },
      });
    });
  }

  /**
   * Bố cục quỹ đạo (GSAP ticker): tiêu đề + nút thể loại ở trên; mỗi thể loại con là 1 vòng elip quanh tâm hố đen
   * (tâm ở mép trên màn hình). Album trôi đều (px/giây) qua cung dưới từ mép trái sang mép phải; ra khỏi mép phải thì
   * sau RING_GAP_S giây vào lại ở mép trái.
   * Đầu cảnh: mọi thứ bay vào từ bên trái; cuối cảnh: tan thành dây sáng bị hút vào vùng đen.
   */
  async ngAfterViewInit(): Promise<void> {
    // phần Dự án ra khỏi màn hình → dừng hẳn vòng trôi dãy album; vào lại thì chạy tiếp
    const io = new IntersectionObserver(([en]) => {
      this.stripsVisible = en.isIntersecting;
      if (this.stripsVisible) this.startStrips();
    });
    io.observe(this.host.nativeElement);
    this.motion.add({ kill: () => io.disconnect() });
    this.startStrips();
    if (prefersReducedMotion()) return;
    const [{ gsap }, SplitText] = await Promise.all([loadGsap(), loadSplitText()]);
    if (this.motion.destroyed) return;
    const scene = this.scene().nativeElement;
    const pin = this.pin().nativeElement;
    const head = this.headRef().nativeElement;
    const headSw = new Swallow(head, SplitText);
    headSw.dust = { extra: -1, outside: true, density: 0.5 };
    // phần Dự án = tấm phẳng cố định trong không gian 3D chung: phía DƯỚI, sát mặt phẳng đĩa sáng (shared/space.ts)
    const panel = slidePanel(scene, 2);
    headSw.space = panel;
    let dust: DustOpts = DUST;
    const onResize = () => headSw.invalidate();
    addEventListener('resize', onResize, { passive: true });
    let wasOrbit = false;
    let last = performance.now();
    // cuộn các vòng khi có nhiều thể loại con (lăn chuột trên phần Dự án)
    const roll = { y: 0, target: 0, max: 0 };
    const onWheel = (e: WheelEvent) => {
      if (!this.orbit() || this.albumRef() || roll.max <= 0 || e.ctrlKey) return;
      const { from, to, t } = deckTransition();
      if (to !== 2 || from !== to || t < 1) return;
      const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1;
      roll.target = Math.max(0, Math.min(roll.max, roll.target + e.deltaY * unit));
    };
    addEventListener('wheel', onWheel, { passive: true });
    const seedOf = (el: HTMLElement) => {
      let seed = this.seeds.get(el);
      if (!seed) this.seeds.set(el, (seed = makeSeed()));
      return seed;
    };
    /** Hình hạt của thẻ (lấy mẫu lúc thẻ thẳng, đúng chỗ; xoay khi vẽ). */
    const cloudOf = (el: HTMLElement, x: number, y: number, cw: number, ch: number) => {
      let c = this.clouds.get(el);
      if (!c || Math.abs(c.cw - cw) > 1) {
        el.style.transform = `translate3d(${(x - cw / 2).toFixed(1)}px, ${(y - ch / 2).toFixed(1)}px, 0)`;
        c = { cloud: panel.withRest(() => sampleCloud(el)), cw };
        this.clouds.set(el, c);
      }
      return c.cloud;
    };
    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const cards = Array.from(pin.querySelectorAll<HTMLElement>('.ring .card'));
      if (!this.orbit()) {
        if (wasOrbit) {
          this.startStrips();
          headSw.destroy();
          this.dropFloats();
          unplace([head, ...cards]);
          pin.style.removeProperty('--cw');
          panel.reset();
          scene.style.visibility = '';
        }
        wasOrbit = false;
        return;
      }
      wasOrbit = true;
      const { enter, exit, on } = slideState(2);
      if (!on) scene.style.visibility = 'hidden';
      if (!on) {
        roll.y = roll.target = 0; // vào lại phần Dự án thì bắt đầu từ vòng đầu
        this.spin.fresh = true; // và album lại trôi vào từ ngoài mép trái
        if (this.floats.size) this.dropFloats();
        return;
      }
      tickHoleCam();
      panel.update();
      scene.style.visibility = panel.behind ? 'hidden' : 'visible';
      if (exit > 0) dust = { ...DUST, space: panel.rest() };
      const hole = holeNow();
      const W = innerWidth;
      const H = innerHeight;

      const hx = (W - head.offsetWidth) / 2;
      const hy = 134; // dưới thanh menu
      head.style.transform = `translate3d(${hx.toFixed(1)}px, ${hy}px, 0)`;
      headSw.frame(hx, hy, enter, exit, hole, W, H);

      // các vòng quỹ đạo: tâm cố định ở chỗ hố đen của chặng Dự án (giữa, mép trên)
      const rings = Array.from(pin.querySelectorAll<HTMLElement>('.ring'));
      const n = rings.length;
      if (!n) return;
      const cx = W * 0.5;
      const cy = -0.02 * H;
      const bandTop = Math.max(hy + head.offsetHeight + 40, H * 0.4);
      // chừa đáy cho nút chuyển phần; mỗi vòng cao tối thiểu 150px (album 120px), không đủ chỗ thì cho cuộn
      const room = H - 80 - bandTop;
      const slot = Math.max(150, room / n);
      roll.max = Math.max(0, slot * n - room);
      roll.target = Math.min(roll.target, roll.max);
      roll.y += (roll.target - roll.y) * Math.min(1, dt * 8);
      const shift = roll.y;
      const ringsEl = pin.querySelector<HTMLElement>('.rings');
      if (ringsEl) {
        ringsEl.classList.toggle('scrolls', roll.max > 0);
        ringsEl.style.setProperty('--band', `${bandTop.toFixed(0)}px`);
      }
      const ch = Math.max(96, Math.min(210, slot * 0.8));
      const cw = ch * 1.5;
      pin.style.setProperty('--cw', `${cw.toFixed(0)}px`);
      if (this.spin.fresh) {
        this.spin.phase = [];
        this.spin.leave = 0; // đoàn mới đã xếp ngoài mép trái (ẩn) → bỏ lớp mờ của lần đổi thể loại
        if (this.floats.size) this.dropFloats();
      }
      const settled = enter >= 1 && exit <= 0;
      rings.forEach((ring, k) => {
        const list = Array.from(ring.querySelectorAll<HTMLElement>('.card'));
        const N = list.length;
        if (!N) return;
        const ry = bandTop + slot * (k + 0.5) - cy;
        // elip theo mặt đĩa: 2 đầu vòng cong lên trong màn hình (album đi lên phía sau hố thì xa dần, mờ dần)
        const rx = Math.max(W * 0.44, ry * 1.5) + k * W * 0.05;
        // cung nhìn thấy θ ∈ [ta, tb]; x = tâm − rx·cos θ → θ = ta ở NGOÀI mép TRÁI, θ = tb ở ngoài mép PHẢI
        // (cùng chiều phía trước đĩa sáng: vào từ trái, ra bên phải)
        const ta = Math.acos(Math.min(0.999, (W / 2 + cw * 0.6) / rx));
        const tb = Math.PI - ta;
        // bảng độ dài cung → đổi quãng đường thành góc, để album trôi đều; 2 đầu cung trôi NHANH HƠN 10%
        // (vừa xuất hiện lại ở mép trái: nhanh rồi chậm dần về mức thường; gần trôi hết qua phải: nhanh dần lên)
        const SEG = 48;
        const cum = [0];
        for (let j = 1; j <= SEG; j++) {
          const pj = (j - 0.5) / SEG;
          const th = ta + (tb - ta) * pj;
          const g = 1 + EDGE_BOOST * Math.max(1 - smooth01(0, 0.22, pj), smooth01(0.7, 0.95, pj));
          cum.push(cum[j - 1] + (Math.hypot(rx * Math.sin(th), ry * Math.cos(th)) * (tb - ta)) / SEG / g);
        }
        const visLen = cum[SEG];
        const thetaAt = (v: number) => {
          let lo = 0;
          let hi = SEG;
          while (hi - lo > 1) {
            const m = (lo + hi) >> 1;
            if (cum[m] <= v) lo = m;
            else hi = m;
          }
          const f = (v - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
          return ta + ((tb - ta) * (lo + f)) / SEG;
        };
        const pitch = cw + 36;
        const lead = 0;
        const speed = RING_SPEED / (1 + k * 0.15);
        // 1 vòng = cung nhìn thấy + đoạn khuất ngắn (ra mép phải → ~1.5 giây sau vào lại ở mép trái);
        // nhiều album quá thì vòng dài ra cho đủ chỗ xếp hàng
        const loop = Math.max(visLen + speed * RING_GAP_S, N * pitch + lead + 24);
        if (this.spin.phase[k] === undefined) {
          // lần đầu / vào lại phần / đổi thể loại: đoàn album (tên thể loại con dẫn đầu) chờ ngay NGOÀI mép trái,
          // được đẩy lúc đầu rồi chậm dần, dừng khi đoàn nằm giữa cung nhìn thấy
          this.spin.phase[k] = -lead - 12;
          this.spin.speed[k] = 0;
          const dist = Math.min(visLen * 0.5 + ((N - 1) * pitch) / 2, visLen * 0.85) + lead + 12;
          this.spin.boost[k] = (BOOST_K * dist) / BOOST_TAU; // đà đẩy ban đầu (lướt nhanh lúc mới vào) — giảm còn BOOST_K
        }
        // album chỉ bắt đầu trôi vào khi phần Dự án đã ỔN ĐỊNH (chuyển phần xong, máy quay đứng yên)
        // album KHÔNG dừng khi rê chuột lên (luôn trôi)
        // đoàn album đang được đẩy vào (đà đầu) thì chạy như cũ; tới giữa (đà gần hết) thì chậm lại còn CRUISE và giữ mãi
        // giảm tốc TỪ TỪ trên 1 quãng dài: theo đà đẩy còn lại (đà giảm dần trong vài giây) → tốc độ trượt dần từ 100% về CRUISE
        const slow = smooth01(0, speed * 1.5, this.spin.boost[k] ?? 0);
        const target = settled ? speed * (CRUISE + (1 - CRUISE) * slow) : 0;
        const ease = 3;
        this.spin.speed[k] = settled ? this.spin.speed[k] + (target - this.spin.speed[k]) * Math.min(1, dt * ease) : exit > 0 ? this.spin.speed[k] * Math.max(0, 1 - dt * 4) : 0;
        const b = settled ? this.spin.boost[k] ?? 0 : 0;
        if (b) {
          const decay = Math.exp(-dt / BOOST_TAU);
          this.spin.phase[k] += b * BOOST_TAU * (1 - decay);
          this.spin.boost[k] = b * decay < 1e-3 ? 0 : b * decay;
        }
        this.spin.phase[k] += this.spin.speed[k] * dt;
        const head0 = this.spin.phase[k];
        /** Vị trí trên quỹ đạo của điểm cách đầu đoàn v px (null = đang ở đoạn khuất). */
        const at = (v: number) => {
          // v < 0: album còn đang xếp hàng chờ NGOÀI mép trái (chưa vào lần nào) → ẩn, không được quấn sang cuối cung
          if (v < 0) return null;
          const u = v % loop;
          if (u > visLen) return null;
          const th = thetaAt(u);
          const x = cx - rx * Math.cos(th);
          const y = cy + ry * Math.sin(th) - shift;
          // hướng tiếp tuyến (đi sang phải): dx/dθ = rx·sinθ, dy/dθ = ry·cosθ
          const rot = (Math.atan2(ry * Math.cos(th), rx * Math.sin(th)) * 180) / Math.PI;
          return { x, y, rot, near: Math.max(0, Math.sin(th)) };
        };
        list.forEach((el, i) => {
          const pos = at(head0 - i * pitch);
          const fl = this.floats.get(el);
          if (fl) {
            // album đã biến mất → về NGAY chỗ của nó trong dãy (hiện dần tại chỗ)
            if (fl.state === 'wait') {
              this.unfloat(el);
              this.returning.set(el, 0);
            }
            return;
          }
          if (!pos) {
            applyWarp(el, REST_W, 'translate3d(-9999px, 0, 0)', true);
            return;
          }
          const { x, y, rot, near } = pos;
          const off = x < -cw || x > W + cw || y < -ch || y > H + ch;
          // độ gần: phía trước (đáy vòng) = gần, rõ, to; vòng lên phía sau hố đen = xa, nhỏ, mờ dần
          const sc = 0.6 + 0.4 * near;
          const fade = 0.92 * near ** 1.6 + 0.08 * Math.min(1, near * 8);
          const rest = { ...REST_W, a: sc, b: sc };
          const base = warpCss(rest, x - cw / 2, y - ch / 2, rot * 0.5);
          this.placed.set(el, { x, y, rot: rot * 0.5, sc });
          let op = 1;
          const back = this.returning.get(el);
          if (back !== undefined) {
            const t2 = back + dt;
            if (t2 >= RETURN_S) this.returning.delete(el);
            else this.returning.set(el, t2);
            op = 1 - fadeOut(t2 / RETURN_S);
          }
          if (exit <= 0 && enter >= 1) {
            // đang nghỉ: đọc sẵn màu ảnh album cho lần tan thành dây sáng
            if (!off && !this.warmed.has(el)) {
              this.warmed.add(el);
              warmImages(el);
            }
          } else if (exit > 0) {
            // chuyển phần: album tan thành dây sáng tại chỗ trên quỹ đạo, xoáy vào hố đen
            const left = x - cw / 2;
            const right = x + cw / 2;
            if (!off && dustActive(left, right, exit, W)) drawDust(cloudOf(el, x, y, cw, ch), x, y, exit, seedOf(el), hole, rot * 0.5, dust);
            op *= dustKeep(left, right, exit, W);
          }
          op *= leaveFade(this.spin.leave, x, W);
          applyWarp(el, { ...rest, op: op * fade }, base, off || op <= 0);
        });
      });

      // album trôi nổi (đã kéo ra khỏi dãy)
      for (const [el, f] of this.floats) {
        if (!el.isConnected) {
          this.floats.delete(el);
          continue;
        }
        if (f.state === 'wait') {
          applyWarp(el, REST_W, 'translate3d(-9999px, 0, 0)', true);
          continue;
        }
        if (f.state === 'free') {
          // trôi theo đà, chậm dần (ma sát), vẫn trôi nhẹ chứ không đứng hẳn
          f.x += f.vx * dt;
          f.y += f.vy * dt;
          const fr = Math.exp(-dt * 1.4);
          f.vx *= fr;
          f.vy *= fr;
          f.rot += (0 - f.rot) * Math.min(1, dt * 2);
          f.sc += (1 - f.sc) * Math.min(1, dt * 3);
          f.idle += dt;
          // bị quăng ra khỏi màn hình → biến mất, chờ về dãy
          const m = Math.max(cw, ch);
          if (f.x < -m || f.x > W + m || f.y < -m || f.y > H + m) {
            f.state = 'wait';
            applyWarp(el, REST_W, 'translate3d(-9999px, 0, 0)', true);
            continue;
          }
          if (f.idle > FLOAT_IDLE_S) {
            f.state = 'fade';
            f.fade = 0;
          }
        }
        // để yên lâu / rời phần Dự án: chỉ mờ dần rồi mất
        if (f.state === 'fade') {
          f.fade = Math.min(1, f.fade + dt / FLOAT_FADE_S);
          f.x += f.vx * dt;
          f.y += f.vy * dt;
        }
        let op = f.state === 'fade' ? fadeOut(f.fade) : 1;
        if (exit > 0) {
          // chuyển phần: album trôi nổi cũng tan thành dây sáng
          const left = f.x - cw / 2;
          const right = f.x + cw / 2;
          if (dustActive(left, right, exit, W)) drawDust(cloudOf(el, f.x, f.y, cw, ch), f.x, f.y, exit, seedOf(el), hole, f.rot, dust);
          op *= dustKeep(left, right, exit, W);
        }
        const w = { ...REST_W, a: f.sc, b: f.sc, op };
        const base = warpCss(w, f.x - cw / 2, f.y - ch / 2, f.rot);
        if (op < 1) {
          applyWarp(el, w, base, op <= 0);
          if (f.state === 'fade' && f.fade >= 1) f.state = 'wait';
        } else {
          applyWarp(el, w, base);
        }
      }
      this.spin.fresh = false;
    };
    gsap.ticker.add(tick);
    this.motion.add({
      kill: () => {
        gsap.ticker.remove(tick);
        removeEventListener('resize', onResize);
        removeEventListener('wheel', onWheel);
        headSw.destroy();
        panel.reset();
      },
    });
  }

  /**
   * Nắm kéo 1 album (máy tính, trang dạng slide): kéo quá vài px thì album rời khỏi dãy và trôi nổi theo chuột
   * (chỗ của nó trong dãy để trống). Thả ra: bay tiếp theo đà (lướt nhanh = quăng đi); ra khỏi màn hình thì biến mất
   * rồi quay về dãy. Trôi nổi mà không được bấm / giữ trong 7 giây → tan vào đĩa bồi tụ rồi về dãy.
   */
  grab(e: PointerEvent): void {
    if (!this.orbit() || EDIT_PREVIEW || e.button !== 0 || prefersReducedMotion()) return;
    const { from, to, t } = deckTransition();
    if (to !== 2 || from !== to || t < 1) return;
    const el = e.currentTarget as HTMLElement;
    const cur = this.floats.get(el);
    if (cur && cur.state !== 'free' && cur.state !== 'drag') return;
    const start = cur ? { x: cur.x, y: cur.y, rot: cur.rot, sc: cur.sc } : this.placed.get(el);
    if (!start) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let f = cur ?? null;
    if (f) {
      // đang trôi nổi: giữ lại ngay (dừng trôi, tính lại giờ chờ)
      f.state = 'drag';
      f.vx = f.vy = 0;
      f.idle = 0;
      f.moved = false;
      f.ox = x0 - f.x;
      f.oy = y0 - f.y;
      f.lastX = x0;
      f.lastY = y0;
      f.lastT = performance.now();
      el.classList.add('dragging');
    }
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      if (!f) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
        // rời khỏi dãy
        f = {
          state: 'drag', x: start.x, y: start.y, vx: 0, vy: 0, ox: x0 - start.x, oy: y0 - start.y,
          rot: start.rot, sc: start.sc, idle: 0, fade: 0, lastX: x0, lastY: y0, lastT: performance.now(), moved: true,
        };
        this.floats.set(el, f);
        el.classList.add('floating', 'dragging');
      }
      const now = performance.now();
      const dtm = Math.max(1, now - f.lastT) / 1000;
      // vận tốc mượt (để quăng): trung bình trượt theo thời gian
      const k = Math.min(1, dtm / 0.06);
      f.vx += ((ev.clientX - f.lastX) / dtm - f.vx) * k;
      f.vy += ((ev.clientY - f.lastY) / dtm - f.vy) * k;
      f.lastX = ev.clientX;
      f.lastY = ev.clientY;
      f.lastT = now;
      f.x = ev.clientX - f.ox;
      f.y = ev.clientY - f.oy;
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) >= 6) f.moved = true;
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.classList.remove('dragging');
      if (!f) return;
      // thả: đứng yên quá 0.1 giây trước khi thả thì không quăng
      if (performance.now() - f.lastT > 100) f.vx = f.vy = 0;
      f.state = 'free';
      f.idle = 0;
      if (f.moved) this.dragged = el;
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  /** Bấm album: mở cửa sổ ảnh (trừ khi vừa kéo thả album đó). */
  cardClick(e: Event, ref: AlbumRef): void {
    const el = e.currentTarget as HTMLElement;
    // vừa kéo dãy album (điện thoại) → không mở album
    if (this.stripDragged) {
      this.stripDragged = false;
      return;
    }
    if (this.dragged === el) {
      this.dragged = null;
      return;
    }
    const f = this.floats.get(el);
    if (f) f.idle = 0;
    this.openAlbum(ref);
  }

  private dragged: HTMLElement | null = null;

  /** Album về lại dãy. */
  private unfloat(el: HTMLElement): void {
    this.floats.delete(el);
    el.classList.remove('floating', 'dragging');
  }

  /** Bỏ mọi album trôi nổi (đổi thể loại, rời phần, đổi bố cục). */
  private dropFloats(): void {
    for (const el of this.floats.keys()) el.classList.remove('floating', 'dragging');
    this.floats.clear();
  }

  /** Nút ‹ › trên hàng album (bố cục thường): trượt khoảng 80% bề ngang bằng GSAP. */
  scrollRoll(event: Event, dir: 1 | -1): void {
    const strip = (event.currentTarget as HTMLElement).parentElement?.querySelector<HTMLElement>('.strip');
    if (!strip) return;
    // đẩy dãy 1 cú (nhanh rồi chậm dần về tốc độ trôi thường); › = xem tiếp bên phải = dãy dịch sang trái
    this.stripState(strip).v = -dir * strip.clientWidth * 1.6;
    this.startStrips();
  }

  // ===== Dãy album bố cục thường (điện thoại / màn nhỏ): tự trôi chậm trái → phải thành vòng kín, kéo được =====

  /** Lặp album đủ dài để dãy nối vòng liền (≥ 2 lần, tổng ≥ 8 thẻ). */
  loopOf<T>(items: T[]): T[] {
    if (!items.length) return items;
    const reps = Math.max(2, Math.ceil(8 / items.length));
    return Array.from({ length: reps }, () => items).flat();
  }

  private stripDragged = false;
  private readonly strips = new WeakMap<HTMLElement, StripState>();
  private stripRaf = 0;
  private stripsVisible = true;
  private stripLast = 0;

  private stripState(strip: HTMLElement): StripState {
    let st = this.strips.get(strip);
    if (!st) this.strips.set(strip, (st = { x: 0, v: STRIP_SPEED, set: 0, drag: false, w: 0 }));
    return st;
  }

  /** Bề rộng 1 bộ album (từ thẻ đầu tới thẻ đầu của bản lặp kế). */
  private measureStrip(strip: HTMLElement, st: StripState): void {
    const track = strip.firstElementChild as HTMLElement | null;
    const n = Number(track?.dataset['n']) || 0;
    const cards = track?.children;
    st.w = strip.clientWidth;
    st.set = cards && n && cards.length > n ? (cards[n] as HTMLElement).offsetLeft - (cards[0] as HTMLElement).offsetLeft : 0;
  }

  /** Đè + vuốt ngang dãy album: dãy đi theo tay (đi ngược / nhanh hơn); thả ra trôi theo đà rồi chậm dần về tốc độ thường. */
  stripDown(e: PointerEvent): void {
    if (this.orbit() || EDIT_PREVIEW || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const strip = e.currentTarget as HTMLElement;
    const st = this.stripState(strip);
    this.stripDragged = false;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let lastX = x0;
    let lastT = performance.now();
    let vel = 0;
    let active = false;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      if (!active) {
        if (Math.abs(ev.clientX - x0) < 6 || Math.abs(ev.clientX - x0) < Math.abs(ev.clientY - y0)) return;
        active = true;
        st.drag = true;
        this.stripDragged = true;
        strip.style.cursor = 'grabbing';
        try {
          strip.setPointerCapture(ev.pointerId);
        } catch {
          /* bỏ qua */
        }
        lastX = ev.clientX;
        lastT = performance.now();
        return;
      }
      const now = performance.now();
      const dx = ev.clientX - lastX;
      st.x += dx;
      vel = vel * 0.7 + (dx / (Math.max(1, now - lastT) / 1000)) * 0.3;
      lastX = ev.clientX;
      lastT = now;
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      strip.removeEventListener('pointermove', move);
      strip.removeEventListener('pointerup', up);
      strip.removeEventListener('pointercancel', up);
      if (!active) return;
      st.drag = false;
      strip.style.cursor = '';
      // ngừng tay trước khi thả → không quăng
      st.v = performance.now() - lastT > 90 ? 0 : Math.max(-3000, Math.min(3000, vel));
      setTimeout(() => (this.stripDragged = false), 60); // cú click ngay sau khi kéo bị bỏ
    };
    strip.addEventListener('pointermove', move);
    strip.addEventListener('pointerup', up);
    strip.addEventListener('pointercancel', up);
    this.startStrips();
  }

  /** Vòng vẽ dãy album (chỉ ở bố cục thường; dãy ngoài màn hình / đang mở album thì đứng yên). */
  startStrips(): void {
    if (this.stripRaf || this.motion.destroyed || this.orbit() || !this.stripsVisible) return;
    this.stripLast = performance.now();
    const tick = (now: number) => {
      this.stripRaf = 0;
      if (this.motion.destroyed || this.orbit() || !this.stripsVisible) return;
      const dt = Math.min(0.1, (now - this.stripLast) / 1000);
      this.stripLast = now;
      const base = prefersReducedMotion() ? 0 : STRIP_SPEED;
      const H = innerHeight;
      const paused = holeCovered(); // đang mở album / khung chat trên điện thoại
      for (const strip of this.host.nativeElement.querySelectorAll<HTMLElement>('.strip')) {
        const st = this.stripState(strip);
        const r = strip.getBoundingClientRect();
        if (paused || r.bottom < -50 || r.top > H + 50) continue;
        if (!st.set || st.w !== strip.clientWidth) this.measureStrip(strip, st);
        if (!st.set) continue;
        if (!st.drag) {
          st.v += (base - st.v) * (1 - Math.exp(-dt / STRIP_RELAX_S)); // đà quăng chậm dần về tốc độ thường
          st.x += st.v * dt;
        }
        st.x = (((st.x % st.set) + st.set) % st.set) - st.set; // vòng kín: x luôn trong [-1 bộ, 0)
        (strip.firstElementChild as HTMLElement).style.transform = `translate3d(${st.x.toFixed(1)}px, 0, 0)`;
      }
      this.stripRaf = requestAnimationFrame(tick);
    };
    this.stripRaf = requestAnimationFrame(tick);
  }

  openAlbum(ref: AlbumRef): void {
    this.albumRef.set(ref);
    document.body.style.overflow = 'hidden';
    this.animate('album-open');
  }

  async closeAlbum(): Promise<void> {
    if (!this.albumRef()) return;
    await this.animate('album-close');
    this.albumRef.set(null);
    this.viewer.set(null);
    document.body.style.overflow = '';
  }

  /** Đang mở album: lăn chuột ở bất kỳ đâu trên màn hình cũng cuộn lưới ảnh (không chỉ khi chuột nằm trong album). */
  wheelAlbum(event: WheelEvent): void {
    const body = this.albumBody()?.nativeElement;
    if (!body || body.contains(event.target as Node) || event.ctrlKey) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? body.clientHeight : 1;
    body.scrollTop += event.deltaY * unit;
  }

  openViewer(index: number): void {
    this.viewer.set(index);
    this.animate('open');
  }

  async closeViewer(): Promise<void> {
    if (this.viewer() === null) return;
    await this.animate('close');
    this.viewer.set(null);
  }

  /** Ảnh phóng to: vuốt trái / phải (điện thoại) để xem ảnh bên cạnh — ảnh đi theo ngón tay, thả ra thì chuyển ảnh. */
  private swipe: { x: number; y: number; dx: number; on: boolean } | null = null;
  swipeStart(e: TouchEvent): void {
    const t = e.touches[0];
    this.swipe = e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY, dx: 0, on: false } : null;
  }
  swipeMove(e: TouchEvent): void {
    const t = e.touches[0];
    const sw = this.swipe;
    if (!sw || !t || this.photos().length < 2) return;
    const dx = t.clientX - sw.x;
    if (!sw.on && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(t.clientY - sw.y)) sw.on = true;
    if (!sw.on) return;
    sw.dx = dx;
    const img = this.host.nativeElement.querySelector<HTMLElement>('.lb-img');
    if (img) img.style.transform = `translate3d(${dx.toFixed(0)}px, 0, 0)`;
  }
  swipeEnd(e: Event): void {
    const sw = this.swipe;
    this.swipe = null;
    if (!sw?.on) return;
    e.preventDefault(); // không để cú chạm thành cú bấm đóng ảnh
    const img = this.host.nativeElement.querySelector<HTMLElement>('.lb-img');
    if (img) img.style.transform = '';
    if (Math.abs(sw.dx) > 50) this.step(sw.dx < 0 ? 1 : -1);
  }

  step(delta: number, event?: Event): void {
    event?.stopPropagation();
    const n = this.photos().length;
    const i = this.viewer();
    if (!n || i === null) return;
    this.viewer.set((i + delta + n) % n);
    this.animate(delta > 0 ? 'next' : 'prev');
  }

  /** Đổi thể loại / thể loại con: album mới lần lượt bay vào (GSAP, chỉ transform + opacity). */
  private async animateRolls(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    if (this.orbit()) {
      // album của thể loại mới bay vào từ bên phải (dùng chung đường bay "xuất hiện")
      this.spin.fresh = true;
      gsap.fromTo(this.spin, { appear: 0 }, { appear: 1, duration: 1.4, ease: 'none', overwrite: true });
      // thẻ được tái dùng (theo vị trí) đã đổi ảnh nhưng ảnh mới chưa tải xong → trình duyệt vẫn vẽ ảnh CŨ:
      // đưa về khung chờ để đoàn mới bay vào không mang ảnh của thể loại trước
      await new Promise(requestAnimationFrame);
      if (this.motion.destroyed) return;
      for (const img of this.host.nativeElement.querySelectorAll<HTMLImageElement>('.rings .card .card-img img')) {
        if (!img.complete) img.closest('.card')?.classList.add('pending');
      }
      this.pulsePending(gsap);
      return;
    }
    await new Promise(requestAnimationFrame);
    const root = this.host.nativeElement.querySelector<HTMLElement>('.rings');
    if (!root || this.motion.destroyed) return;
    this.pulsePending(gsap);
    const cards = root.querySelectorAll('.card');
    gsap.killTweensOf(cards);
    gsap.fromTo(cards, { opacity: 0, x: -40 }, { opacity: 1, x: 0, duration: 0.6, stagger: 0.04, ease: 'power3.out', clearProps: 'transform,opacity' });
  }

  /** Khung chờ của album chưa tải ảnh "thở" nhẹ (chỉ opacity); dừng từng ô khi ảnh của nó tải xong. */
  private pulsePending(gsap: typeof import('gsap').gsap): void {
    const sk = this.host.nativeElement.querySelectorAll<HTMLElement>('.card.pending .sk-card');
    if (sk.length) this.motion.add(gsap.fromTo(sk, { opacity: 0.45 }, { opacity: 1, duration: 0.8, ease: 'sine.inOut', repeat: -1, yoyo: true, stagger: 0.06, overwrite: true }));
  }

  /** Cửa sổ album mở/đóng, ảnh phóng to mở/đóng/chuyển ảnh (GSAP). */
  private async animate(kind: 'album-open' | 'album-close' | 'open' | 'close' | 'next' | 'prev'): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    await new Promise(requestAnimationFrame); // chờ Angular vẽ cửa sổ / ảnh mới
    const q = <T extends HTMLElement>(sel: string) => this.host.nativeElement.querySelector<T>(sel);
    if (kind === 'album-open' || kind === 'album-close') {
      const backdrop = q('.album-backdrop');
      const win = q('.album');
      if (!backdrop || !win) return;
      gsap.killTweensOf([backdrop, win]);
      if (kind === 'album-open') {
        gsap.fromTo(backdrop, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power2.out' });
        gsap.fromTo(win, { opacity: 0, y: 30, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: 'power3.out' });
        const tiles = win.querySelectorAll('.tile');
        if (tiles.length) gsap.fromTo(tiles, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.45, stagger: 0.03, delay: 0.15, ease: 'power2.out' });
      } else {
        gsap.to(win, { opacity: 0, y: 20, scale: 0.98, duration: 0.22, ease: 'power2.in' });
        await gsap.to(backdrop, { opacity: 0, duration: 0.22, ease: 'power2.in' });
      }
      return;
    }
    const box = q('.lightbox');
    const img = q('.lb-img');
    if (!box || !img) return;
    gsap.killTweensOf([box, img]);
    if (kind === 'open') {
      gsap.fromTo(box, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power2.out' });
      gsap.fromTo(img, { opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'power3.out' });
    } else if (kind === 'close') {
      await gsap.to(box, { opacity: 0, duration: 0.22, ease: 'power2.in' });
    } else {
      const x = kind === 'next' ? 40 : -40;
      gsap.fromTo(img, { opacity: 0, x }, { opacity: 1, x: 0, duration: 0.4, ease: 'power3.out' });
    }
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (this.viewer() !== null) {
      if (e.key === 'Escape') this.closeViewer();
      if (e.key === 'ArrowLeft') this.step(-1);
      if (e.key === 'ArrowRight') this.step(1);
    } else if (this.albumRef() && e.key === 'Escape') {
      this.closeAlbum();
    }
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.stripRaf);
    if (this.albumRef()) document.body.style.overflow = '';
  }
}
