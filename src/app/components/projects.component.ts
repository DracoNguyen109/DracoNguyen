import { DriveImage, driveFolderId, driveImageUrl, largeImageUrl, listDrive } from '../shared/drive';
import { AfterViewInit, Component, ElementRef, HostListener, OnDestroy, computed, inject, signal, viewChild } from '@angular/core';
import { Project } from '../data/portfolio.data';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, PlainPipe } from '../shared/rich-text';
import { loadGsap, loadSplitText, prefersReducedMotion, useMotion } from '../animations/motion';
import { tickHoleCam } from '../shared/hole-camera';
import { unplace, useOrbitMode } from '../shared/orbit';
import { deckTransition, slideState } from '../shared/deck';
import { Swallow, applyWarp, holeNow, makeSeed, warpCss } from '../shared/spaghetti';
import { Cloud, drawDust, dustActive, dustKeep, sampleCloud, warmImages } from '../shared/dust';

/** Thẻ album không biến dạng (tan / ghép bụi chỉ đổi độ đậm của thẻ thật). */
/** Album trôi vào: đà đẩy giảm theo hàm mũ với hằng số thời gian này (giây) → ~3 giây là vào chỗ. */
const BOOST_TAU = 0.9;
/** Album bị hút: nhập đĩa ở vòng ngoài rồi xoáy dần vào (số vòng tự tính theo khoảng cách). */
const DUST = { extra: -1, outside: true };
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
 * là 1 vòng quỹ đạo quanh vành hố đen; album tự quay vòng ra khỏi màn hình rồi quay lại, rê chuột vào album thì
 * vòng đó dừng. Nhiều thể loại con quá thì lăn chuột để xem thêm các vòng (chỉ cuộn các vòng, không chuyển phần).
 * Vào phần: bay vào từ bên phải; rời phần: bị hút từng từ / nút / album vào vùng đen (shared/spaghetti.ts).
 * Điện thoại / màn nhỏ / giảm chuyển động: mỗi thể loại con là 1 hàng album cuộn ngang.
 * Bấm 1 album → cửa sổ xem ảnh (lưới ảnh), bấm 1 ảnh → xem phóng to toàn màn hình.
 */
import { EditedImgComponent } from '../shared/edited-img.component';
import { baseImageUrl } from '../shared/image-edit';
import { EditTargetDirective } from '../shared/edit-target.directive';
@Component({
  selector: 'app-projects',
  imports: [RichPipe, PlainPipe, EditedImgComponent, EditTargetDirective],
  host: { '[class.orbit]': 'orbit()' },
  template: `
    <section id="projects-scene" class="scene" [class.section]="!orbit()" [class.section-alt]="!orbit()" #scene>
      <!-- đích của nút "Dự án" ở phần mở đầu (điện thoại) -->
      <span id="projects" class="anchor" aria-hidden="true"></span>
      <div class="pin" #pin>
        <div class="o-item head-wrap" #head appEdit="projects:title,intro,viewLabel,photosLabel,chooseHint,emptyCategory,emptyAlbum,closeLabel" appEditLabel="mục Dự án" appEditAdd="projects/categories" appEditAddLabel="Thêm thể loại">
          <div class="head">
            <h2 class="section-title"><span data-suck="chars" [innerHTML]="d().projects.title | rich"></span></h2>
            @if (categories().length) {
              <div class="filters">
                <div class="pills" role="tablist">
                  @for (c of categories(); track c) {
                    <button
                      type="button"
                      role="tab"
                      data-suck="whole"
                      [appEdit]="'projects/categories/' + categoryIndex(c)"
                      appEditLabel="thể loại"
                      class="pill"
                      [class.active]="selected() === c"
                      [attr.aria-selected]="selected() === c"
                      aria-controls="project-rolls"
                      (click)="choose(c)"
                    >
                      <span [innerHTML]="c | rich"></span>
                    </button>
                  }
                </div>
                @if (d().projects.chooseHint) {
                  <span class="hint"><span data-suck="chars" [innerHTML]="d().projects.chooseHint | rich"></span></span>
                }
              </div>
            }
          </div>
          @if (d().projects.intro) {
            <p class="intro"><span data-suck="chars" [innerHTML]="d().projects.intro | rich"></span></p>
          }
        </div>

        @if (selected()) {
          <div class="rings" id="project-rolls" role="tabpanel">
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
                  @if (orbit()) {
                    <!-- tên thể loại con chạy trên đường đi của album, dẫn đầu đoàn album -->
                    <span class="ring-label"><span [innerHTML]="r.name | rich"></span></span>
                  }
                }
                <div class="film">
                  <button type="button" class="arrow prev" (click)="scrollRoll($event, -1)" aria-label="Cuộn sang trái">‹</button>
                  <!-- rê chuột vào 1 album → cả vòng (thể loại con) đó ngừng quay -->
                  <div class="strip" (pointerover)="ringPaused[ri] = true" (pointerout)="ringPaused[ri] = false">
                    @for (project of r.items; track $index) {
                      <button
                        type="button"
                        class="card"
                        (click)="openAlbum({ ci: r.ci, gi: r.gi, ai: $index })"
                        [appEdit]="'projects/categories/' + r.ci + '/groups/' + r.gi + '/albums/' + $index"
                        appEditLabel="album"
                      >
                        @if (project.cover || project.images[0]) {
                          <app-img class="card-img" [src]="project.cover || project.images[0]" [alt]="project.title | plain" fit="cover" [width]="300" [height]="200" loading="lazy" />
                        }
                        <span class="shade"></span>
                        @if (project.date) {
                          <span class="date"><span [innerHTML]="project.date | rich"></span></span>
                        }
                        <span class="foot">
                          <span class="name"><span [innerHTML]="project.title | rich"></span></span>
                          @if (photosOf(project).length) {
                            <span class="count">{{ photosOf(project).length }} <span [innerHTML]="d().projects.photosLabel | rich"></span></span>
                          }
                        </span>
                      </button>
                    }
                  </div>
                  <button type="button" class="arrow next" (click)="scrollRoll($event, 1)" aria-label="Cuộn sang phải">›</button>
                </div>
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
            <div class="album-name">
              <h3><span [innerHTML]="a.title | rich"></span></h3>
              @if (a.location) {
                <span class="album-meta"><span [innerHTML]="a.location | rich"></span></span>
              }
            </div>
            <div class="album-right">
              @if (a.date) {
                <span class="album-date"><span [innerHTML]="a.date | rich"></span></span>
              }
              <button type="button" class="round close" (click)="closeAlbum()" [attr.aria-label]="d().projects.closeLabel | plain">✕</button>
            </div>
          </header>
          <div class="album-body" #albumBody>
            @if (a.description) {
              <p class="album-desc"><span [innerHTML]="a.description | rich"></span></p>
            }
            @if (photos().length) {
              <div class="masonry">
                @for (url of photos(); track url; let i = $index) {
                  @let size = driveSizes().get(url);
                  <button type="button" class="tile" (click)="openViewer(i)">
                    <app-img [src]="url" [alt]="(a.title | plain) + ' ' + (i + 1)" fit="natural" loading="lazy" [width]="size?.w || null" [height]="size?.h || null" />
                  </button>
                }
              </div>
            } @else if (driveLoading()) {
              <p class="empty"><span [innerHTML]="d().gallery.loading | rich"></span></p>
            } @else {
              <p class="empty"><span [innerHTML]="d().projects.emptyAlbum | rich"></span></p>
            }
          </div>
        </div>
      </div>
    }

    <!-- Xem 1 ảnh phóng to -->
    @if (viewer() !== null) {
      <div class="lightbox" (click)="closeViewer()">
        <button type="button" class="round lb-close" (click)="closeViewer()" [attr.aria-label]="d().projects.closeLabel | plain">✕</button>
        <div class="lb-title">{{ (viewer() ?? 0) + 1 }}/{{ photos().length }}</div>
        @if (photos().length > 1) {
          <button type="button" class="round lb-nav prev" (click)="step(-1, $event)" aria-label="Ảnh trước">‹</button>
          <button type="button" class="round lb-nav next" (click)="step(1, $event)" aria-label="Ảnh sau">›</button>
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
    :host(.orbit) .strip { display: block; overflow: visible; padding: 0; }
    :host(.orbit) .card { position: absolute; left: 0; top: 0; width: var(--cw, 300px); pointer-events: auto; scroll-snap-align: none; }
    :host(.orbit) .empty-wrap { position: absolute; left: 0; right: 0; top: 60%; text-align: center; pointer-events: auto; }

    /* tên thể loại con nằm trên quỹ đạo, chạy trước đoàn album (vị trí đặt bằng JS) */
    .ring-label {
      position: absolute;
      left: 0;
      top: 0;
      white-space: nowrap;
      pointer-events: auto;
      font-family: var(--font-display);
      font-size: clamp(0.85rem, 1.2vw, 1.05rem);
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--text);
      text-shadow: var(--ring-label-glow);
    }
    :host(:not(.orbit)) .ring-label { display: none; }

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
      gap: 8px;
      padding-top: 6px;
    }
    .pills { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
    .pill {
      padding: 9px 20px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--muted);
      font: inherit;
      font-size: 0.9rem;
      font-weight: 500;
      cursor: pointer;
      transition: border-color var(--ease-ui), color var(--ease-ui), background-color var(--ease-ui);
    }
    .pill:hover { color: var(--text); border-color: var(--border-ghost); }
    .pill.active { border-color: rgba(255, 255, 255, 0.6); color: var(--text); box-shadow: 0 0 18px rgba(139, 92, 246, 0.35); }
    .hint { font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: var(--label); }
    .intro { color: var(--muted); margin: 18px 0 0; }
    .empty { color: var(--muted); margin: 0; }

    /* ----- Các cuộn phim ----- */
    .roll-title {
      font-family: var(--font-display);
      font-size: clamp(1rem, 1.8vw, 1.25rem);
      font-weight: 400;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    /* Hàng album tràn hết chiều ngang, vuốt/cuộn ngang */
    .strip {
      --edge: max(20px, calc((100vw - var(--max-width)) / 2 + 24px));
      display: flex;
      gap: 16px;
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scroll-snap-type: x mandatory;
      scroll-padding-inline: var(--edge);
      padding: 6px var(--edge);
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
    }
    .strip::-webkit-scrollbar { display: none; }

    /* Thẻ album bo 20px: ngày góc trên, tên đè lên ảnh dưới lớp gradient đen */
    .card {
      position: relative;
      flex: none;
      width: clamp(240px, 28vw, 340px);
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
      scroll-snap-align: start;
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
    .date {
      position: absolute;
      top: 16px;
      left: 18px;
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      font-variant-numeric: tabular-nums;
      color: var(--muted);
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
    .name { font-weight: 500; font-size: 1rem; }
    .count { font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); white-space: nowrap; }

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
    .album-name h3 { margin: 0; font-family: var(--font-display); font-size: clamp(1.2rem, 2.8vw, 1.75rem); font-weight: 400; letter-spacing: 0.06em; text-transform: uppercase; }
    .album-meta { color: var(--muted); font-size: 0.88rem; }
    .album-right { display: flex; align-items: center; gap: 14px; }
    .album-date { font-size: clamp(0.95rem, 2.2vw, 1.25rem); font-weight: 400; color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .album-body {
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: clamp(12px, 2vw, 18px);
    }
    .album-desc { color: var(--muted); margin: 0 0 14px; }
    /* Lưới ảnh kiểu masonry: ảnh dọc/ngang xếp tự nhiên theo cột */
    .masonry { columns: 2; column-gap: 10px; }
    @media (min-width: 760px) { .masonry { columns: 3; } }
    .tile {
      display: block;
      width: 100%;
      margin: 0 0 10px;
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
    .tile app-img { min-height: 80px; }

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
    .lb-close { position: absolute; top: 14px; right: 16px; width: 42px; height: 42px; font-size: 1rem; }
    .lb-nav { position: absolute; top: 50%; transform: translateY(-50%); width: 50px; height: 50px; font-size: 1.8rem; line-height: 1; }
    .lb-nav.prev { left: 8px; }
    .lb-nav.next { right: 8px; }

    @media (max-width: 720px) {
      .filters { align-items: flex-start; }
      .pills { justify-content: flex-start; }
      .lightbox { padding: 56px 8px; }
      .album-head { padding: 14px 16px; }
    }
  `,
})
export class ProjectsComponent implements AfterViewInit, OnDestroy {
  readonly d = inject(PortfolioService).data;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = useMotion();

  readonly orbit = useOrbitMode();
  private readonly scene = viewChild.required<ElementRef<HTMLElement>>('scene');
  private readonly pin = viewChild.required<ElementRef<HTMLElement>>('pin');
  private readonly headRef = viewChild.required<ElementRef<HTMLElement>>('head');
  /** Thể loại khách đã bấm; chưa bấm thì dùng thể loại đầu tiên. */
  private readonly chosen = signal<string | null>(null);
  readonly selected = computed(() => {
    const c = this.chosen();
    return c && this.categories().includes(c) ? c : (this.categories()[0] ?? null);
  });
  /** Rê chuột vào 1 album → vòng quỹ đạo (thể loại con) đó ngừng quay. Vị trí = thứ tự trong rolls(). */
  ringPaused: boolean[] = [];
  /** Bố cục quỹ đạo: góc pha + tốc độ quay của từng vòng; độ hiện của album khi đổi thể loại. */
  private readonly spin = { phase: [] as number[], speed: [] as number[], boost: [] as number[], appear: 1, fresh: true };
  private readonly seeds = new WeakMap<HTMLElement, ReturnType<typeof makeSeed>>();
  /** hình hạt bụi của từng album (lấy mẫu lần đầu bị hút; đổi cỡ thẻ thì lấy lại) */
  private readonly clouds = new WeakMap<HTMLElement, { cloud: Cloud; cw: number }>();
  /** album đã đọc sẵn màu ảnh (để hạt bụi đúng màu ảnh) */
  private readonly warmed = new WeakSet<HTMLElement>();
  readonly albumRef = signal<AlbumRef | null>(null);
  readonly album = computed<Project | null>(() => {
    const r = this.albumRef();
    return r ? (this.d().projects.categories[r.ci]?.groups[r.gi]?.albums[r.ai] ?? null) : null;
  });
  private readonly albumBody = viewChild<ElementRef<HTMLElement>>('albumBody');
  /** Vị trí ảnh đang phóng to (null = đóng). */
  readonly viewer = signal<number | null>(null);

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

  /** Ảnh lấy từ thư mục Google Drive của album đang mở (tải khi mở album). */
  private readonly driveImgs = signal<DriveImage[]>([]);
  readonly driveLoading = signal(false);
  private readonly driveUrls = computed(() => this.driveImgs().map((f) => driveImageUrl(f.id, 1200)));
  /** Kích thước ảnh Drive (giữ chỗ trong lưới trước khi ảnh tải xong). */
  readonly driveSizes = computed(() => new Map(this.driveImgs().map((f) => [driveImageUrl(f.id, 1200), { w: f.w, h: f.h }])));
  readonly large = largeImageUrl;

  readonly photos = computed(() => {
    const a = this.album();
    return a ? [...this.photosOf(a), ...this.driveUrls()] : [];
  });

  /** Ảnh của album: ảnh bìa + các ảnh trong album (không trùng). */
  photosOf(p: Project): string[] {
    const images = [...new Set(p.images.filter(Boolean))];
    // Ảnh bìa chỉ thêm (đứng đầu) nếu ảnh gốc của nó chưa có trong album — bìa cắt riêng cho thẻ không bị hiện trùng.
    const coverBase = baseImageUrl(p.cover);
    return coverBase && !images.some((v) => baseImageUrl(v) === coverBase) ? [p.cover, ...images] : images;
  }


  choose(category: string): void {
    if (this.selected() === category) return;
    this.chosen.set(category);
    this.ringPaused = [];
    this.animateRolls();
  }

  /**
   * Bố cục quỹ đạo (GSAP ticker): tiêu đề + nút thể loại ở trên; mỗi thể loại con là 1 vòng elip quanh tâm hố đen
   * (tâm ở mép trên màn hình). Album tự quay vòng: vào từ bên phải, chạy chậm qua cung dưới (phần nhìn thấy),
   * ra khỏi mép trái, vòng nhanh qua phía trên màn hình rồi quay lại. Rê chuột vào album → vòng đó dừng.
   * Đầu cảnh: mọi thứ bay vào từ bên phải; cuối cảnh: bị hút từng mảnh kiểu "mì ống" vào vùng đen.
   */
  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const [{ gsap }, SplitText] = await Promise.all([loadGsap(), loadSplitText()]);
    if (this.motion.destroyed) return;
    const scene = this.scene().nativeElement;
    const pin = this.pin().nativeElement;
    const head = this.headRef().nativeElement;
    const headSw = new Swallow(head, SplitText);
    const onResize = () => headSw.invalidate();
    addEventListener('resize', onResize, { passive: true });
    const TAU = Math.PI * 2;
    const VISIBLE = 0.62 * TAU; // phần vòng quay dành cho cung nhìn thấy (chạy chậm ở đây)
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
    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const cards = Array.from(pin.querySelectorAll<HTMLElement>('.ring .card'));
      if (!this.orbit()) {
        if (wasOrbit) {
          headSw.destroy();
          unplace([head, ...cards]);
          pin.style.removeProperty('--cw');
          scene.style.visibility = '';
        }
        wasOrbit = false;
        return;
      }
      wasOrbit = true;
      const { enter, exit, on } = slideState(2);
      scene.style.visibility = on ? 'visible' : 'hidden';
      if (!on) {
        roll.y = roll.target = 0; // vào lại phần Dự án thì bắt đầu từ vòng đầu
        this.spin.fresh = true; // và album lại trôi vào từ ngoài mép phải
        return;
      }
      tickHoleCam();
      const hole = holeNow();
      const W = innerWidth;
      const H = innerHeight;
      const top = 0;

      const hx = (W - head.offsetWidth) / 2;
      const hy = 134; // dưới mũi tên lên (nằm ngay dưới thanh menu)
      head.style.transform = `translate3d(${hx.toFixed(1)}px, ${hy}px, 0)`;
      headSw.frame(hx, top + hy, enter, exit, hole, W, H);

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
      if (this.spin.fresh) this.spin.phase = [];
      rings.forEach((ring, k) => {
        const list = Array.from(ring.querySelectorAll<HTMLElement>('.card'));
        const N = list.length;
        if (!N) return;
        const ry = bandTop + slot * (k + 0.5) - cy;
        // elip theo mặt đĩa: 2 đầu vòng cong lên trong màn hình (album đi lên phía sau hố thì xa dần, mờ dần)
        const rx = Math.max(W * 0.44, ry * 1.5) + k * W * 0.05;
        const ta = Math.acos(Math.min(0.999, (W / 2 + cw * 0.6) / rx));
        const tb = Math.PI - ta;
        // u (0..2π, đều theo thời gian) → góc θ: cung nhìn thấy [ta, tb] chiếm 62% → chạy chậm khi trên màn hình
        const warp = (u: number) => (u < VISIBLE ? ta + (tb - ta) * (u / VISIBLE) : tb + (TAU - (tb - ta)) * ((u - VISIBLE) / (TAU - VISIBLE)));
        let arc = 0;
        for (let j = 0; j < 12; j++) {
          const th = ta + ((tb - ta) * (j + 0.5)) / 12;
          arc += (Math.hypot(rx * Math.sin(th), ry * Math.cos(th)) * (tb - ta)) / 12;
        }
        const spacing = Math.min(TAU / N, (VISIBLE * (cw + 36)) / Math.max(1, arc));
        if (this.spin.phase[k] === undefined) {
          // lần đầu / vào lại phần / đổi thể loại: đoàn album bắt đầu NGOÀI mép phải (phần khuất của quỹ đạo),
          // được đẩy nhanh lúc đầu rồi chậm dần, dừng ở giữa cung nhìn thấy (đà đẩy giảm dần theo hàm mũ)
          // tên thể loại con chạy trước album đầu → lùi cả đoàn thêm đúng khoảng đó để tên cũng nằm khuất lúc chờ
          const lab = ring.querySelector<HTMLElement>('.ring-label');
          const lead = lab ? (cw * 0.5 + lab.offsetWidth * 0.5 + 24) / Math.max(1, arc / VISIBLE) + 0.06 : 0;
          this.spin.phase[k] = -0.04 - lead;
          this.spin.speed[k] = 0;
          this.spin.boost[k] = (VISIBLE * 0.5 + (spacing * (N - 1)) / 2 + 0.04 + lead) / BOOST_TAU;
        }
        // album chỉ bắt đầu trôi vào khi phần Dự án đã ỔN ĐỊNH (chuyển phần xong, máy quay đứng yên);
        // trước đó đoàn album chờ ở phần khuất ngoài mép phải
        const settled = enter >= 1 && exit <= 0;
        const target = this.ringPaused[k] || !settled ? 0 : TAU / (52 + k * 10);
        this.spin.speed[k] = settled ? this.spin.speed[k] + (target - this.spin.speed[k]) * Math.min(1, dt * 4) : exit > 0 ? this.spin.speed[k] * Math.max(0, 1 - dt * 4) : 0;
        const b = settled ? this.spin.boost[k] ?? 0 : 0;
        if (b) {
          const decay = Math.exp(-dt / BOOST_TAU);
          this.spin.phase[k] += b * BOOST_TAU * (1 - decay);
          this.spin.boost[k] = b * decay < 1e-4 ? 0 : b * decay;
        }
        this.spin.phase[k] += this.spin.speed[k] * dt;
        list.forEach((el, i) => {
          const u = (((this.spin.phase[k] - i * spacing) % TAU) + TAU) % TAU;
          const th = warp(u);
          const x = cx + rx * Math.cos(th);
          const y = cy + ry * Math.sin(th) - shift;
          const off = x < -cw || x > W + cw || y < -ch || y > H + ch;
          const rot = (Math.atan((ry * Math.cos(th)) / (-rx * Math.sin(th) || -1e-6)) * 180) / Math.PI;
          let seed = this.seeds.get(el);
          if (!seed) this.seeds.set(el, (seed = makeSeed()));
          // độ gần: phía trước (đáy vòng) = gần, rõ, to; vòng lên phía sau hố đen = xa, nhỏ, mờ dần
          const near = Math.max(0, Math.sin(th));
          const sc = 0.6 + 0.4 * near;
          const fade = 0.92 * near ** 1.6 + 0.08 * Math.min(1, near * 8); // phía sau hố (sin ≤ 0) = ẩn hẳn
          const rest = { ...REST_W, a: sc, b: sc };
          const base = warpCss(rest, x - cw / 2, y - ch / 2, rot * 0.5);
          if (exit <= 0 && enter >= 1) {
            // đang nghỉ: đọc sẵn màu ảnh album cho lần tan / ghép bụi sau
            if (!off && !this.warmed.has(el)) {
              this.warmed.add(el);
              warmImages(el);
            }
            applyWarp(el, { ...rest, op: fade }, base, off);
            return;
          }
          const left = x - cw / 2;
          const right = x + cw / 2;
          const cloud = () => {
            let c = this.clouds.get(el);
            if (!c || Math.abs(c.cw - cw) > 1) {
              // lấy mẫu lúc thẻ thẳng (chưa xoay), đúng chỗ; xoay khi vẽ hạt
              el.style.transform = `translate3d(${(x - cw / 2).toFixed(1)}px, ${(y - ch / 2).toFixed(1)}px, 0)`;
              c = { cloud: sampleCloud(el), cw };
              this.clouds.set(el, c);
            }
            return c.cloud;
          };
          let op: number;
          if (exit > 0) {
            // bị hút: album tan thành bụi tại chỗ trên quỹ đạo (trái trước), hạt xoáy vào vùng đen
            if (!off && dustActive(left, right, exit, W)) drawDust(cloud(), x, top + y, exit, seed, hole, rot * 0.5, DUST);
            op = dustKeep(left, exit, W);
          } else {
            // xuất hiện: album tự trôi vào từ ngoài mép phải theo quỹ đạo (đà đẩy ở trên), không cần ghép bụi
            op = 1;
          }
          applyWarp(el, { ...rest, op: op * fade }, base, off);
        });
        // tên thể loại con: trên quỹ đạo, ngay trước album đầu tiên (cùng hướng chạy), mờ theo độ xa như album
        const label = ring.querySelector<HTMLElement>('.ring-label');
        if (label) {
          const u = (((this.spin.phase[k] + (cw * 0.5 + label.offsetWidth * 0.5 + 24) / Math.max(1, arc / VISIBLE)) % TAU) + TAU) % TAU;
          const th = warp(u);
          const x = cx + rx * Math.cos(th);
          const y = cy + ry * Math.sin(th) - shift;
          const off = x < -label.offsetWidth || x > W + label.offsetWidth || y < -40 || y > H + 40;
          const rot = (Math.atan((ry * Math.cos(th)) / (-rx * Math.sin(th) || -1e-6)) * 180) / Math.PI;
          const near = Math.max(0, Math.sin(th));
          const sc = 0.7 + 0.3 * near;
          const lw = label.offsetWidth;
          const lh = label.offsetHeight;
          const op = (exit > 0 ? dustKeep(x - lw / 2, exit, W) : 1) * (0.92 * near ** 1.6 + 0.08 * Math.min(1, near * 8));
          applyWarp(label, { ...REST_W, a: sc, b: sc, op }, warpCss({ ...REST_W, a: sc, b: sc }, x - lw / 2, y - lh / 2, rot * 0.5), off);
        }
      });
      this.spin.fresh = false;
    };
    gsap.ticker.add(tick);
    this.motion.add({
      kill: () => {
        gsap.ticker.remove(tick);
        removeEventListener('resize', onResize);
        removeEventListener('wheel', onWheel);
        headSw.destroy();
      },
    });
  }

  /** Nút ‹ › trên hàng album (bố cục thường): trượt khoảng 80% bề ngang bằng GSAP. */
  async scrollRoll(event: Event, dir: 1 | -1): Promise<void> {
    const strip = (event.currentTarget as HTMLElement).parentElement?.querySelector<HTMLElement>('.strip');
    if (!strip) return;
    const target = Math.max(0, Math.min(strip.scrollWidth - strip.clientWidth, strip.scrollLeft + dir * strip.clientWidth * 0.8));
    if (prefersReducedMotion()) {
      strip.scrollLeft = target;
      return;
    }
    const { gsap } = await loadGsap();
    strip.style.scrollSnapType = 'none'; // tắt hít khung trong lúc trượt để không giật
    gsap.killTweensOf(strip);
    gsap.to(strip, {
      scrollLeft: target,
      duration: 0.6,
      ease: 'power3.out',
      onComplete: () => (strip.style.scrollSnapType = ''),
    });
  }

  openAlbum(ref: AlbumRef): void {
    this.albumRef.set(ref);
    this.loadDrive(ref);
    document.body.style.overflow = 'hidden';
    this.animate('album-open');
  }

  /** Tải danh sách ảnh trong thư mục Drive của album (nếu có). Lỗi thì chỉ hiện các ảnh đã upload. */
  private async loadDrive(ref: AlbumRef): Promise<void> {
    this.driveImgs.set([]);
    this.driveLoading.set(false);
    const folder = driveFolderId(this.album()?.driveFolder);
    if (!folder) return;
    this.driveLoading.set(true);
    try {
      const { files } = await listDrive({ folder });
      if (this.albumRef() === ref) this.driveImgs.set(files);
    } catch {
      /* thư mục sai / chưa lưu / thiếu GOOGLE_API_KEY */
    } finally {
      if (this.albumRef() === ref) this.driveLoading.set(false);
    }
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
      return;
    }
    await new Promise(requestAnimationFrame);
    const root = this.host.nativeElement.querySelector<HTMLElement>('.rings');
    if (!root || this.motion.destroyed) return;
    const cards = root.querySelectorAll('.card');
    gsap.killTweensOf(cards);
    gsap.fromTo(cards, { opacity: 0, x: 40 }, { opacity: 1, x: 0, duration: 0.6, stagger: 0.04, ease: 'power3.out', clearProps: 'transform,opacity' });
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
    if (this.albumRef()) document.body.style.overflow = '';
  }
}
