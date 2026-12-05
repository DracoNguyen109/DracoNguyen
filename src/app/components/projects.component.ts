import { DriveImage, driveFolderId, driveImageUrl, largeImageUrl, listDrive } from '../shared/drive';
import { AfterViewInit, Component, ElementRef, HostListener, OnDestroy, computed, inject, signal, viewChild } from '@angular/core';
import { Project } from '../data/portfolio.data';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, PlainPipe } from '../shared/rich-text';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';
import { holeScreen, tickHoleCam } from '../shared/hole-camera';
import { clamp, clamp01, flight, phases, place, sceneProgress, unplace, useOrbitMode } from '../shared/orbit';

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
 * Dự án — "zoom xuống nửa dưới hố đen": tiêu đề + các nút thể loại (Tốt nghiệp · Concept · Sự kiện...),
 * dưới là các thể loại con (vd: Lễ tốt nghiệp, Pre-graduation). Mặc định chọn thể loại đầu tiên.
 * Máy tính: cảnh ghim 300vh, album trôi chậm theo vành ngoài của hố đen (rê chuột vào thì dừng, nút ‹ › để đẩy),
 * bay vào từ ngoài và bị hút ngược lên hố đen khi cuộn sang Lịch chụp.
 * Điện thoại / màn nhỏ / giảm chuyển động: hàng album cuộn ngang.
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
      <!-- đích của nút "Dự án" ở phần mở đầu: rơi đúng lúc các album đã bay vào -->
      <span id="projects" class="anchor" aria-hidden="true"></span>
      <div class="pin" #pin>
        <div class="o-item head-wrap" data-a="head" appEdit="projects:title,intro,viewLabel,photosLabel,chooseHint,emptyCategory,emptyAlbum,closeLabel" appEditLabel="mục Dự án" appEditAdd="projects/categories" appEditAddLabel="Thêm thể loại">
          <div class="head">
            <h2 class="section-title"><span [innerHTML]="d().projects.title | rich"></span></h2>
            @if (categories().length) {
              <div class="filters">
                <div class="pills" role="tablist">
                  @for (c of categories(); track c) {
                    <button
                      type="button"
                      role="tab"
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
                  <span class="hint"><span [innerHTML]="d().projects.chooseHint | rich"></span></span>
                }
              </div>
            }
          </div>
          @if (rolls().length > 1) {
            <!-- các thể loại con của thể loại đang chọn -->
            <div class="groups">
              @for (r of rolls(); track $index) {
                <button
                  type="button"
                  class="group"
                  [class.active]="$index === groupIndex()"
                  [appEdit]="'projects/categories/' + r.ci + '/groups/' + r.gi"
                  appEditLabel="thể loại con"
                  [appEditAdd]="'projects/categories/' + r.ci + '/groups/' + r.gi + '/albums'"
                  appEditAddLabel="Thêm album"
                  (click)="pickGroup($index)"
                >
                  <span [innerHTML]="r.name | rich"></span>
                </button>
              }
            </div>
          } @else if (roll()?.name) {
            <h3 class="roll-title"><span [innerHTML]="roll()!.name | rich"></span></h3>
          }
          @if (d().projects.intro) {
            <p class="intro"><span [innerHTML]="d().projects.intro | rich"></span></p>
          }
        </div>

        @if (selected()) {
          @if (roll(); as r) {
            <div
              class="track"
              id="project-rolls"
              role="tabpanel"
              [appEdit]="'projects/categories/' + r.ci + '/groups/' + r.gi"
              appEditLabel="thể loại con"
              [appEditAdd]="'projects/categories/' + r.ci + '/groups/' + r.gi + '/albums'"
              appEditAddLabel="Thêm album"
            >
              <button type="button" class="arrow prev" (click)="nudge($event, -1)" aria-label="Album trước">‹</button>
              <div class="strip" (pointerover)="paused = true" (pointerout)="paused = false">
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
              <button type="button" class="arrow next" (click)="nudge($event, 1)" aria-label="Album sau">›</button>
            </div>
          } @else {
            <div class="o-item empty-wrap" data-a="empty" [appEdit]="'projects/categories/' + categoryIndex(selected()!)" appEditLabel="thể loại" [appEditAdd]="'projects/categories/' + categoryIndex(selected()!) + '/groups'" appEditAddLabel="Thêm thể loại con">
              <p class="empty"><span [innerHTML]="d().projects.emptyCategory | rich"></span></p>
            </div>
          }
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
    .track { position: relative; margin-top: clamp(28px, 4vw, 44px); }

    /* ----- Bố cục quỹ đạo (máy tính): album trôi theo vành ngoài, phía nửa dưới hố đen ----- */
    :host(.orbit) .scene { height: 300vh; }
    /* rơi vào lúc các album vừa bay vào xong (18% quãng ghim) */
    :host(.orbit) .anchor { top: calc((100% - 100vh) * 0.18); }
    :host(.orbit) .pin { position: sticky; top: 0; height: 100vh; overflow: hidden; }
    :host(.orbit) .o-item,
    :host(.orbit) .card { position: absolute; left: 0; top: 0; margin: 0; will-change: transform, opacity; }
    :host(.orbit) .head-wrap { width: min(100vw - 48px, var(--max-width)); }
    :host(.orbit) .track { position: absolute; inset: 0; margin: 0; pointer-events: none; }
    :host(.orbit) .strip { display: block; overflow: visible; padding: 0; }
    :host(.orbit) .card { pointer-events: auto; width: clamp(240px, 19vw, 320px); }
    :host(.orbit) .arrow { top: 64%; pointer-events: auto; opacity: 1; display: block; }
    :host(.orbit) .arrow.prev { left: clamp(12px, 2vw, 32px); }
    :host(.orbit) .arrow.next { right: clamp(12px, 2vw, 32px); }

    .groups { display: flex; flex-wrap: wrap; gap: 6px 22px; margin-top: 22px; }
    .group {
      padding: 4px 0;
      border: 0;
      border-bottom: 1px solid transparent;
      background: none;
      color: var(--muted);
      font: inherit;
      font-family: var(--font-display);
      font-size: clamp(0.9rem, 1.3vw, 1.05rem);
      letter-spacing: 0.08em;
      text-transform: uppercase;
      cursor: pointer;
      transition: color var(--ease-ui), border-color var(--ease-ui);
    }
    .group:hover { color: var(--text); }
    .group.active { color: var(--text); border-bottom-color: var(--primary); }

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
      background: var(--card);
      color: var(--muted);
      font: inherit;
      font-size: 0.9rem;
      font-weight: 500;
      cursor: pointer;
      transition: border-color var(--ease-ui), color var(--ease-ui), background-color var(--ease-ui);
    }
    .pill:hover { color: var(--text); border-color: var(--border-ghost); }
    .pill.active { border-color: transparent; background: var(--text); color: #000; }
    .hint { font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: var(--label); }
    .intro { color: var(--muted); margin: 18px 0 0; }
    .empty { color: var(--muted); margin: 0; }

    /* ----- Các cuộn phim ----- */
    .roll-title {
      margin: 22px 0 0;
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
    .track:hover .arrow,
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
  /** Thể loại khách đã bấm; chưa bấm thì dùng thể loại đầu tiên. */
  private readonly chosen = signal<string | null>(null);
  readonly selected = computed(() => {
    const c = this.chosen();
    return c && this.categories().includes(c) ? c : (this.categories()[0] ?? null);
  });
  /** Thể loại con đang xem (vị trí trong rolls()). */
  readonly groupIndex = signal(0);
  readonly roll = computed<Roll | null>(() => {
    const r = this.rolls();
    return r[Math.min(this.groupIndex(), r.length - 1)] ?? null;
  });
  /** Rê chuột vào album → album ngừng trôi. */
  paused = false;
  /** Trạng thái trôi của hàng album (bố cục quỹ đạo): độ dời (px), tốc độ, độ hiện khi đổi thể loại. */
  private readonly drift = { off: 0, v: 0, appear: 1 };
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
    this.groupIndex.set(0);
    this.animateRolls();
  }

  pickGroup(i: number): void {
    if (this.groupIndex() === i) return;
    this.groupIndex.set(i);
    this.animateRolls();
  }

  /** Nút ‹ ›: bố cục quỹ đạo thì đẩy hàng album trôi đi 2 thẻ; bố cục thường thì cuộn ngang. */
  async nudge(event: Event, dir: 1 | -1): Promise<void> {
    if (!this.orbit()) return this.scrollRoll(event, dir);
    const card = this.host.nativeElement.querySelector<HTMLElement>('.track .card');
    const gap = (card?.offsetWidth ?? 300) + 36;
    const { gsap } = await loadGsap();
    gsap.to(this.drift, { off: this.drift.off - dir * gap * 2, duration: 0.9, ease: 'power3.out', overwrite: true });
  }

  /** Bố cục quỹ đạo: mỗi khung hình đặt lại vị trí tiêu đề + album theo tiến độ cuộn (GSAP ticker). */
  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;
    const scene = this.scene().nativeElement;
    const pin = this.pin().nativeElement;
    let smooth = 0;
    let wasOrbit = false;
    let last = performance.now();
    const start = last;
    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const items = Array.from(pin.querySelectorAll<HTMLElement>('.o-item'));
      const cards = Array.from(pin.querySelectorAll<HTMLElement>('.track .card'));
      const arrows = Array.from(pin.querySelectorAll<HTMLElement>('.track .arrow'));
      if (!this.orbit()) {
        if (wasOrbit) unplace([...items, ...cards, ...arrows]);
        wasOrbit = false;
        return;
      }
      wasOrbit = true;
      const raw = sceneProgress(scene);
      if (raw === null) {
        [...items, ...cards, ...arrows].forEach((el) => (el.style.visibility = 'hidden'));
        return;
      }
      smooth += (raw - smooth) * (Math.abs(raw - smooth) > 0.6 ? 1 : 0.2);
      const { enter, exit } = phases(smooth);
      tickHoleCam();
      const hole = holeScreen();
      const W = innerWidth;
      const H = innerHeight;
      const t = (now - start) / 1000;

      // tiêu đề + nút thể loại ở trên cùng
      const itemSizes = items.map((el) => [el.offsetWidth, el.offsetHeight]);
      items.forEach((el, i) => {
        const [w, h] = itemSizes[i];
        const y = el.dataset['a'] === 'head' ? 92 + h / 2 : H * 0.6;
        place(el, w, h, flight(W / 2, y, hole, enter, exit, i));
      });

      // album trôi theo vành ngoài (cung dưới của 1 elip quanh tâm hố đen)
      const n = cards.length;
      if (n) {
        const cw = cards[0].offsetWidth;
        const ch = cards[0].offsetHeight;
        const gap = cw + 36;
        const total = n * gap;
        const loop = total > W * 0.86;
        const span = Math.max(total, W + gap);
        this.drift.v += ((this.paused ? 0 : 24) - this.drift.v) * Math.min(1, dt * 3);
        if (loop) this.drift.off += this.drift.v * dt;
        const rx = 1.05 * W;
        const ry = 0.68 * H;
        cards.forEach((el, i) => {
          let x: number;
          if (loop) {
            const u = (((i * gap + this.drift.off) % span) + span) % span;
            x = W / 2 + u - span / 2 + gap / 2;
          } else {
            x = W / 2 + (i - (n - 1) / 2) * gap;
          }
          const dx = (x - hole.x) / rx;
          const root = Math.sqrt(Math.max(0.02, 1 - dx * dx));
          let y = hole.y + ry * root + Math.sin(t * 0.6 + i * 1.3) * 5;
          y = Math.min(y, H - ch / 2 - 20);
          const tangent = (Math.atan((-ry * dx) / (rx * root)) * 180) / Math.PI;
          const fromCenter = Math.abs(x - W / 2) / (W / 2);
          // thẻ lần lượt hiện khi đổi thể loại; mờ dần khi trôi ra 2 mép màn hình
          const appear = clamp01(this.drift.appear * 1.6 - i * 0.07);
          const edge = clamp01((W / 2 + cw * 0.2 - Math.abs(x - W / 2)) / (cw * 0.7));
          const f = flight(x, y, hole, Math.min(enter, appear), exit, i);
          f.rot += tangent * 0.6;
          f.scale *= 1 - 0.1 * fromCenter * fromCenter;
          f.op *= edge;
          place(el, cw, ch, f);
        });
      }
      const arrowOp = clamp(enter * (1 - exit) * 1.2, 0, 1);
      arrows.forEach((el) => {
        el.style.opacity = arrowOp.toFixed(3);
        el.style.visibility = arrowOp < 0.02 ? 'hidden' : '';
      });
    };
    gsap.ticker.add(tick);
    this.motion.add({ kill: () => gsap.ticker.remove(tick) });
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
      this.drift.off = 0;
      gsap.fromTo(this.drift, { appear: 0 }, { appear: 1, duration: 1.1, ease: 'power2.out', overwrite: true });
      return;
    }
    await new Promise(requestAnimationFrame);
    const root = this.host.nativeElement.querySelector<HTMLElement>('.track');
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
