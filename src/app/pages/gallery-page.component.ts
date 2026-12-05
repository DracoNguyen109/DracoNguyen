import { Component, ElementRef, HostListener, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { PortfolioService } from '../services/portfolio.service';
import { PlainPipe, RichPipe } from '../shared/rich-text';
import { RevealDirective } from '../animations/reveal.directive';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { EDIT_PREVIEW } from '../shared/edit-mode';
import { EditedImgComponent } from '../shared/edited-img.component';
import { DriveImage, driveFolderId, driveImageUrl, listDriveFolder } from '../shared/drive';
import { ClientFolder } from '../data/portfolio.data';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';

/** Thư mục của kho ảnh như server trả về (folder = mã thư mục Drive). */
interface GalleryFolder {
  name: string;
  folder: string;
  children: GalleryFolder[];
}
interface Gallery {
  code: string;
  name: string;
  note: string;
  folders: GalleryFolder[];
}
type State = { status: 'idle' | 'loading' | 'notfound' | 'error' } | { status: 'ok'; gallery: Gallery };

/**
 * Trang "Ảnh của bạn":
 * - /anh-cua-ban: khách nhập mã khách hàng.
 * - /anh-cua-ban/:code: kho ảnh của khách (/api/gallery): các dự án con → thư mục con (nhiều cấp, admin tự tạo).
 *   Mỗi thư mục hiện ảnh trong thư mục Google Drive tương ứng (/api/drive, chỉ ảnh cấp 1). ?p=0.1 = đường dẫn thư mục đang mở.
 */
@Component({
  selector: 'app-gallery-page',
  imports: [EditTargetDirective, FormsModule, RouterLink, RichPipe, PlainPipe, RevealDirective, EditedImgComponent],
  template: `
    <section class="section page" appEdit="gallery" appEditLabel="trang Ảnh của bạn">
      @if (code()) {
        @let st = state();
        <div class="container">
          @if (st.status === 'ok') {
            @let gal = st.gallery;
            <h1 class="section-title" appReveal><span [innerHTML]="resultTitle() | rich"></span></h1>
            <p class="intro" appReveal [revealDelay]="0.1"><span [innerHTML]="(gal.note || g().resultMessage) | rich"></span></p>

            @if (path().length) {
              <nav class="crumbs" aria-label="breadcrumb">
                <button type="button" class="btn btn-outline small" (click)="go(path().slice(0, -1))">‹ <span [innerHTML]="g().upLabel | rich"></span></button>
                <span class="trail">
                  <a class="crumb" [routerLink]="[]" [queryParams]="{ p: null }"><span [innerHTML]="gal.name | rich"></span></a>
                  @for (c of chain(); track $index) {
                    <span class="sep">/</span>
                    @if ($last) {
                      <span class="crumb current"><span [innerHTML]="c.name | rich"></span></span>
                    } @else {
                      <a class="crumb" [routerLink]="[]" [queryParams]="{ p: path().slice(0, $index + 1).join('.') }"><span [innerHTML]="c.name | rich"></span></a>
                    }
                  }
                </span>
              </nav>
            }

            @if (children().length) {
              <div class="folders" appReveal="stagger">
                @for (f of children(); track $index) {
                  <button type="button" class="folder glass" (click)="openChild($index)" [appEdit]="editPath($index)" appEditLabel="thư mục">
                    <span class="folder-name"><span [innerHTML]="f.name | rich"></span></span>
                    @if (f.children.length) {
                      <span class="folder-meta">{{ f.children.length }} <span [innerHTML]="g().foldersLabel | rich"></span></span>
                    }
                  </button>
                }
              </div>
            }

            @if (current(); as cur) {
              @if (cur.folder) {
                <div class="photos-head">
                  @if (images().length) {
                    <span class="eyebrow">{{ images().length }} <span [innerHTML]="g().photosLabel | rich"></span></span>
                  }
                  @if (g().openDriveLabel) {
                    <a class="drive-link" [href]="'https://drive.google.com/drive/folders/' + cur.folder" target="_blank" rel="noopener noreferrer"><span [innerHTML]="g().openDriveLabel | rich"></span> ↗</a>
                  }
                </div>
                @if (imagesState() === 'loading') {
                  <p class="message"><span [innerHTML]="g().loading | rich"></span></p>
                } @else if (imagesState() === 'error') {
                  <p class="message"><span [innerHTML]="g().driveError | rich"></span></p>
                } @else if (!images().length) {
                  <p class="message"><span [innerHTML]="g().emptyFolder | rich"></span></p>
                } @else {
                  <div class="masonry">
                    @for (img of images(); track img.id; let i = $index) {
                      <button type="button" class="tile" (click)="openViewer(i)">
                        <app-img [src]="thumb(img)" [alt]="img.name" fit="natural" loading="lazy" [width]="img.w || null" [height]="img.h || null" />
                      </button>
                    }
                  </div>
                }
              } @else if (!children().length) {
                <p class="message"><span [innerHTML]="g().emptyFolder | rich"></span></p>
              }
            }

            @if (g().backLabel) {
              <a routerLink="/anh-cua-ban" class="btn btn-outline back"><span [innerHTML]="g().backLabel | rich"></span></a>
            }
          } @else {
            <div class="narrow">
              <h1 class="section-title" appReveal><span [innerHTML]="g().title | rich"></span></h1>
              <div class="glass box">
                @if (st.status === 'notfound') {
                  <p class="message"><span [innerHTML]="g().notFound | rich"></span></p>
                } @else if (st.status === 'error') {
                  <p class="message"><span [innerHTML]="g().driveError | rich"></span></p>
                } @else {
                  <p class="message"><span [innerHTML]="g().loading | rich"></span></p>
                }
                @if (st.status === 'notfound' || st.status === 'error') {
                  <a routerLink="/anh-cua-ban" class="btn btn-outline"><span [innerHTML]="g().backLabel | rich"></span></a>
                }
              </div>
            </div>
          }
        </div>
      } @else {
        <div class="container narrow">
          <h1 class="section-title" appReveal><span [innerHTML]="g().title | rich"></span></h1>
          @if (g().intro) {
            <p class="intro" appReveal [revealDelay]="0.1"><span [innerHTML]="g().intro | rich"></span></p>
          }
          <form class="glass box" appReveal="scale" (ngSubmit)="submit()">
            <label>
              <span [innerHTML]="g().codeLabel | rich"></span>
              <input
                name="code"
                [(ngModel)]="value"
                (ngModelChange)="error.set(false)"
                [placeholder]="g().codePlaceholder | plain"
                autocomplete="off"
                autocapitalize="characters"
                spellcheck="false"
                maxlength="64"
              />
            </label>
            @if (error() && g().emptyError) {
              <p class="error" role="alert"><span [innerHTML]="g().emptyError | rich"></span></p>
            }
            <button class="btn btn-primary" type="submit"><span [innerHTML]="g().submitLabel | rich"></span></button>
          </form>
        </div>
      }
    </section>

    @if (viewer() !== null) {
      @let img = images()[viewer() ?? 0];
      <div class="lightbox" (click)="closeViewer()">
        <button type="button" class="round lb-close" (click)="closeViewer()" [attr.aria-label]="g().closeLabel | plain">✕</button>
        <div class="lb-title">{{ (viewer() ?? 0) + 1 }}/{{ images().length }}</div>
        @if (images().length > 1) {
          <button type="button" class="round lb-nav prev" (click)="step(-1, $event)" aria-label="‹">‹</button>
          <button type="button" class="round lb-nav next" (click)="step(1, $event)" aria-label="›">›</button>
        }
        @if (img) {
          <app-img class="lb-img" [src]="big(img)" [alt]="img.name" fit="natural" (click)="$event.stopPropagation()" />
        }
      </div>
    }
  `,
  styles: `
    /* chừa chỗ cho header cố định (72px) và đủ cao để chân trang không nhảy lên giữa màn hình */
    .page { padding-top: calc(72px + 40px); min-height: 80vh; min-height: 80svh; }
    .narrow { max-width: 620px; }
    .intro { color: var(--muted); margin-top: -16px; }
    .box { display: grid; gap: 20px; margin-top: 32px; padding: 32px; }
    .message { margin: 0; color: var(--muted); font-size: 1.05rem; }
    .box .btn { justify-self: start; }
    label {
      display: grid;
      gap: 8px;
      font-size: 0.78rem;
      font-weight: 600;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--muted);
    }
    input {
      font: inherit;
      font-size: 1rem;
      letter-spacing: normal;
      padding: 13px 16px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    input:focus { outline: none; border-color: var(--border-strong); box-shadow: 0 0 0 3px var(--primary-soft), var(--hover-glow); }
    .error { margin: -8px 0 0; color: var(--danger); font-size: 0.9rem; }

    .crumbs { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin: 8px 0 24px; }
    .small { font-size: 0.9rem; }
    .trail { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; color: var(--muted); font-size: 0.92rem; }
    .crumb { color: var(--muted); text-decoration: none; transition: color 0.2s; }
    a.crumb:hover { color: var(--primary-light); }
    .crumb.current { color: var(--text); font-weight: 600; }
    .sep { opacity: 0.5; }

    .folders { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; margin: 8px 0 32px; }
    .folder {
      display: grid;
      gap: 6px;
      padding: 22px 22px 20px;
      text-align: left;
      color: var(--text);
      font: inherit;
      cursor: pointer;
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    .folder:hover { border-color: var(--border-strong); box-shadow: var(--glass-shadow), var(--glow); }
    .folder-name { font-weight: 700; font-size: 1.08rem; overflow-wrap: anywhere; }
    .folder-meta { color: var(--muted); font-size: 0.85rem; }

    .photos-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
    .drive-link { color: var(--primary-light); font-size: 0.9rem; text-decoration: none; }
    .drive-link:hover { text-decoration: underline; }
    .masonry { columns: 3 260px; column-gap: 12px; }
    .tile {
      display: block;
      width: 100%;
      margin: 0 0 12px;
      padding: 0;
      border: 0;
      border-radius: 12px;
      overflow: hidden;
      background: var(--surface);
      cursor: zoom-in;
      break-inside: avoid;
      min-height: 120px; /* giữ chỗ khi chưa biết kích thước ảnh Drive */
    }
    .tile app-img { width: 100%; height: auto; }
    .back { margin-top: 40px; }

    .lightbox {
      position: fixed;
      inset: 0;
      z-index: 1100;
      display: grid;
      place-items: center;
      padding: 56px 72px;
      background: var(--overlay);
      backdrop-filter: blur(6px);
    }
    .lb-img { max-width: 100%; max-height: 100%; --img-w: auto; --img-max-h: calc(100vh - 112px); border-radius: 8px; }
    .lb-title { position: absolute; top: 18px; left: 50%; transform: translateX(-50%); color: var(--muted); font-size: 0.9rem; }
    .round {
      position: absolute;
      width: 44px;
      height: 44px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--nav-bg-solid);
      color: var(--text);
      font-size: 1.3rem;
      cursor: pointer;
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    .round:hover { border-color: var(--border-strong); box-shadow: var(--hover-glow); }
    .lb-close { top: 12px; right: 12px; }
    .lb-nav { top: 50%; margin-top: -22px; }
    .lb-nav.prev { left: 14px; }
    .lb-nav.next { right: 14px; }
    @media (max-width: 720px) {
      .box { padding: 24px 20px; }
      .box .btn { justify-self: stretch; text-align: center; }
      .masonry { columns: 2 140px; column-gap: 8px; }
      .tile { margin-bottom: 8px; }
      .lightbox { padding: 56px 8px; }
      .lb-nav { top: auto; bottom: 14px; margin: 0; }
    }
  `,
})
export class GalleryPageComponent {
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = useMotion();
  private readonly data = inject(PortfolioService).data;
  readonly g = computed(() => this.data().gallery);
  /** Mã khách hàng lấy từ địa chỉ /anh-cua-ban/:code (withComponentInputBinding). */
  readonly code = input<string>('');
  /** Thư mục đang mở: ?p=0.2 (vị trí từng cấp). */
  readonly p = input<string>('');
  readonly error = signal(false);
  value = '';

  private readonly fetched = signal<State>({ status: 'idle' });
  /** Khung xem trước trong /admin: dùng bản nháp đang sửa (thấy ngay thư mục vừa thêm). */
  readonly state = computed<State>(() => {
    if (!EDIT_PREVIEW) return this.fetched();
    const want = this.code().trim().toUpperCase();
    const c = this.data().clients.items.find((x) => x.code.trim().toUpperCase() === want);
    return c ? { status: 'ok', gallery: { code: c.code, name: c.name, note: c.note, folders: toGallery(c.folders) } } : { status: 'notfound' };
  });
  private readonly gallery = computed(() => {
    const s = this.state();
    return s.status === 'ok' ? s.gallery : null;
  });
  readonly resultTitle = computed(() =>
    this.g()
      .resultTitle.replaceAll('{code}', this.gallery()?.code || this.code())
      .replaceAll('{name}', this.gallery()?.name || ''),
  );

  readonly path = computed(() =>
    (this.p() || '')
      .split('.')
      .filter((x) => x !== '')
      .map(Number)
      .filter((n) => Number.isInteger(n) && n >= 0),
  );
  /** Các thư mục từ dự án con tới thư mục đang mở (đường dẫn sai thì cắt bớt). */
  readonly chain = computed(() => {
    const out: GalleryFolder[] = [];
    let list = this.gallery()?.folders ?? [];
    for (const i of this.path()) {
      const f = list[i];
      if (!f) break;
      out.push(f);
      list = f.children;
    }
    return out;
  });
  readonly current = computed(() => this.chain().at(-1) ?? null);
  readonly children = computed(() => (this.current() ? this.current()!.children : (this.gallery()?.folders ?? [])));

  readonly images = signal<DriveImage[]>([]);
  readonly imagesState = signal<'idle' | 'loading' | 'error'>('idle');
  readonly viewer = signal<number | null>(null);

  constructor() {
    // Đổi mã → tải kho ảnh.
    effect(() => {
      const code = this.code().trim();
      if (EDIT_PREVIEW || !code) return;
      untracked(() => this.loadGallery(code));
    });
    // Đổi thư mục → tải ảnh Drive của thư mục đó.
    effect(() => {
      const folder = this.current()?.folder ?? '';
      const code = this.gallery()?.code ?? '';
      untracked(() => this.loadImages(folder, code));
    });
  }

  private async loadGallery(code: string): Promise<void> {
    this.fetched.set({ status: 'loading' });
    try {
      const res = await fetch(`/api/gallery?code=${encodeURIComponent(code)}`, { signal: AbortSignal.timeout(10000) });
      if (code !== this.code().trim()) return;
      if (res.status === 404) return this.fetched.set({ status: 'notfound' });
      if (!res.ok) return this.fetched.set({ status: 'error' });
      this.fetched.set({ status: 'ok', gallery: (await res.json()) as Gallery });
    } catch {
      if (code === this.code().trim()) this.fetched.set({ status: 'error' });
    }
  }

  private async loadImages(folder: string, code: string): Promise<void> {
    this.viewer.set(null);
    this.images.set([]);
    if (!folder) return this.imagesState.set('idle');
    this.imagesState.set('loading');
    try {
      const files = await listDriveFolder(folder, code);
      if (this.current()?.folder !== folder) return;
      this.images.set(files);
      this.imagesState.set('idle');
      this.animateTiles();
    } catch {
      if (this.current()?.folder === folder) this.imagesState.set('error');
    }
  }

  submit(): void {
    const code = this.value.trim();
    if (!code) {
      this.error.set(true);
      return;
    }
    this.router.navigate(['/anh-cua-ban', code]);
  }

  /** Mở thư mục theo đường dẫn vị trí (rỗng = danh sách dự án con). */
  go(path: number[]): void {
    this.router.navigate([], { queryParams: { p: path.length ? path.join('.') : null } });
  }

  openChild(i: number): void {
    this.go([...this.path().slice(0, this.chain().length), i]);
  }

  /** Đích sửa trong /admin của thư mục con thứ i ở cấp đang xem. */
  editPath(i: number): string {
    const c = this.gallery();
    const ci = c ? this.data().clients.items.findIndex((x) => x.code.trim().toUpperCase() === c.code.trim().toUpperCase()) : -1;
    if (ci < 0) return '';
    let target = `clients/items/${ci}/folders`;
    for (const idx of this.path().slice(0, this.chain().length)) target += `/${idx}/children`;
    return `${target}/${i}`;
  }

  thumb(img: DriveImage): string {
    return driveImageUrl(img.id, 800);
  }

  big(img: DriveImage): string {
    return driveImageUrl(img.id, 2400);
  }

  openViewer(i: number): void {
    this.viewer.set(i);
    this.animate('open');
  }

  async closeViewer(): Promise<void> {
    if (this.viewer() === null) return;
    await this.animate('close');
    this.viewer.set(null);
  }

  step(delta: number, event?: Event): void {
    event?.stopPropagation();
    const n = this.images().length;
    const i = this.viewer();
    if (!n || i === null) return;
    this.viewer.set((i + delta + n) % n);
    this.animate(delta > 0 ? 'next' : 'prev');
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (this.viewer() === null) return;
    if (e.key === 'Escape') this.closeViewer();
    if (e.key === 'ArrowLeft') this.step(-1);
    if (e.key === 'ArrowRight') this.step(1);
  }

  /** Ảnh trong lưới hiện lần lượt (GSAP, chỉ transform + opacity). */
  private async animateTiles(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    await new Promise(requestAnimationFrame);
    if (this.motion.destroyed) return;
    const tiles = this.host.nativeElement.querySelectorAll('.tile');
    if (tiles.length) this.motion.add(gsap.fromTo(tiles, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.45, stagger: { each: 0.03, amount: 0.8 }, ease: 'power2.out', clearProps: 'transform,opacity' }));
  }

  /** Ảnh phóng to mở / đóng / chuyển ảnh (GSAP). */
  private async animate(kind: 'open' | 'close' | 'next' | 'prev'): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    await new Promise(requestAnimationFrame);
    const box = this.host.nativeElement.querySelector<HTMLElement>('.lightbox');
    const img = this.host.nativeElement.querySelector<HTMLElement>('.lb-img');
    if (!box || !img) return;
    gsap.killTweensOf([box, img]);
    if (kind === 'open') {
      gsap.fromTo(box, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power2.out' });
      gsap.fromTo(img, { opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'power3.out' });
    } else if (kind === 'close') {
      await gsap.to(box, { opacity: 0, duration: 0.22, ease: 'power2.in' });
    } else {
      gsap.fromTo(img, { opacity: 0, x: kind === 'next' ? 40 : -40 }, { opacity: 1, x: 0, duration: 0.4, ease: 'power3.out' });
    }
  }
}

function toGallery(folders: ClientFolder[]): GalleryFolder[] {
  return folders.map((f) => ({ name: f.name, folder: driveFolderId(f.driveFolder), children: toGallery(f.children) }));
}
