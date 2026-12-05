import { Component, ElementRef, HostListener, Injectable, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { PortfolioService } from '../services/portfolio.service';
import { PlainPipe, RichPipe } from '../shared/rich-text';
import { RevealDirective } from '../animations/reveal.directive';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { EDIT_PREVIEW } from '../shared/edit-mode';
import { EditedImgComponent } from '../shared/edited-img.component';
import { DriveImage, DriveListing, driveFileUrl, driveFolderId, driveImageUrl, listDrive } from '../shared/drive';
import { VideoPlayerComponent } from '../components/video-player.component';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';

/**
 * Nhớ mã khách + thư mục đang mở trong bộ nhớ của tab (không lưu vào trình duyệt): sang Home / Bảng giá rồi quay lại
 * "Ảnh của bạn" thì vào thẳng kho ảnh, không phải nhập lại mã. Tải lại trang (F5) thì quên, phải nhập lại.
 */
@Injectable({ providedIn: 'root' })
export class GalleryMemory {
  code = '';
  p = '';
  forget(): void {
    this.code = '';
    this.p = '';
  }
}

/** Kho ảnh như /api/gallery trả về (folder = mã thư mục Drive gốc của khách). */
interface Gallery {
  code: string;
  name: string;
  folder: string;
}
type State = { status: 'idle' | 'loading' | 'notfound' | 'error' } | { status: 'ok'; gallery: Gallery };

/** 1 ảnh / video khách đã gắn cờ (/api/flags). */
interface Flag {
  id: string;
  name: string;
  kind: 'image' | 'video';
  folder: string;
  note: string;
}


/**
 * Trang "Ảnh của bạn":
 * - /anh-cua-ban: khách nhập mã khách hàng.
 * - /anh-cua-ban/:code: kho ảnh của khách (/api/gallery) = thư mục Google Drive của khách (/api/drive):
 *   thư mục con trên Drive tự hiện thành thẻ thư mục, ảnh + video hiện thành lưới xếp theo tên. ?p=ID1.ID2 = thư mục con đang mở.
 * - Chọn như File Explorer: bấm = chọn 1 (khung tím), Ctrl + bấm = thêm / bỏ 1 ảnh, Shift + bấm = thêm / bỏ cả dải, bấm đúp = xem.
 *   Ô tick góc dưới trái: tick 1 ảnh đang chọn thì tick cả nhóm đang chọn.
 * - Thanh công cụ dưới cùng (chỉ hiện khi đang chọn ảnh): chọn tất cả / huỷ chọn, tick / bỏ tick ảnh đang chọn, huỷ hết,
 *   tải về + gắn cờ các ảnh đã tick. Nút xem ảnh đã gắn cờ nằm cạnh tên khách.
 */
@Component({
  selector: 'app-gallery-page',
  imports: [EditTargetDirective, FormsModule, RouterLink, RichPipe, PlainPipe, RevealDirective, EditedImgComponent, VideoPlayerComponent],
  template: `
    <section class="section page" appEdit="gallery" appEditLabel="trang Ảnh của bạn" (click)="backgroundClick($event)">
      @if (code()) {
        @let st = state();
        <div class="container">
          @if (st.status === 'ok') {
            @let gal = st.gallery;
            <div class="title-row">
              <h1 class="section-title" appReveal><span [innerHTML]="gal.name | rich"></span></h1>
              <span class="title-actions">
                <button type="button" class="btn btn-outline flagged-btn" (click)="openPanel()">
                  <span [innerHTML]="g().flaggedLabel | rich"></span> <span class="chip">{{ flags().size }}</span>
                </button>
                @if (g().backLabel) {
                  <a routerLink="/anh-cua-ban" class="btn btn-outline" (click)="memory.forget()"><span [innerHTML]="g().backLabel | rich"></span></a>
                }
              </span>
            </div>

            <!-- Thanh công cụ dưới tên khách, LUÔN hiện và dính theo khi cuộn. Nút Quay lại (thư mục trên) nằm đầu thanh.
                 Tick / Bỏ tick cần ảnh đang chọn; Tải về / Gắn cờ áp dụng cho các ảnh ĐÃ TICK (chưa có thì mờ). -->
            <div class="bar glass" role="toolbar">
              <!-- cụm công cụ bên trái, luôn hiện đủ (nút chưa dùng được thì mờ) -->
              <span class="actions">
                @if (allSelected()) {
                  <button type="button" class="btn btn-outline" (click)="deselectAll()"><span [innerHTML]="g().clearLabel | rich"></span></button>
                } @else {
                  <button type="button" class="btn btn-outline" [disabled]="!items().length" (click)="selectAll()"><span [innerHTML]="g().selectAllLabel | rich"></span></button>
                }
                <button type="button" class="btn btn-outline" [disabled]="!selected().size" (click)="tickSelected(true)"><span [innerHTML]="g().tickLabel | rich"></span></button>
                <button type="button" class="btn btn-outline" [disabled]="!selected().size" (click)="tickSelected(false)"><span [innerHTML]="g().untickLabel | rich"></span></button>
                @if (progress(); as pr) {
                  <span class="progress">{{ zipText(pr.done, pr.total) }}</span>
                  <button type="button" class="btn btn-outline" (click)="cancelDownload()"><span [innerHTML]="g().cancelLabel | rich"></span></button>
                } @else {
                  <button type="button" class="btn btn-light" [disabled]="!targets().length" (click)="download()"><span [innerHTML]="g().downloadLabel | rich"></span></button>
                }
                <button type="button" class="btn btn-primary" [disabled]="!targets().length || flagBusy()" (click)="toggleFlags()">
                  <span [innerHTML]="(allFlagged() ? g().unflagLabel : g().flagLabel) | rich"></span>
                </button>
                <!-- Huỷ (bỏ chọn + bỏ tick) luôn ở cuối cụm -->
                <button type="button" class="btn btn-outline" [disabled]="!selected().size && !ticked().size" (click)="clearAll()"><span [innerHTML]="g().resetLabel | rich"></span></button>
              </span>
              <!-- bên phải: số ảnh đã chọn / đã tick + nút Quay lại (chỉ khi đang ở thư mục con) -->
              <span class="count">
                @if (selected().size || ticked().size) {
                  <span><strong>{{ selected().size }}</strong>&nbsp;<span [innerHTML]="g().selectedLabel | rich"></span></span>
                  @if (ticked().size) {
                    <span>· <strong>{{ ticked().size }}</strong>&nbsp;<span [innerHTML]="g().tickedLabel | rich"></span></span>
                  }
                }
                @if (path().length) {
                  <button type="button" class="btn btn-outline up" (click)="go(path().slice(0, -1))">‹ <span [innerHTML]="g().upLabel | rich"></span></button>
                }
              </span>
            </div>

            <!-- dưới thanh: đường dẫn thư mục bên trái, hướng dẫn chọn ảnh bên phải -->
            @if (path().length || g().selectHint) {
              <div class="crumbs">
                @if (path().length) {
                  <nav class="trail" aria-label="breadcrumb">
                    <a class="crumb" [routerLink]="[]" [queryParams]="{ p: null }"><span [innerHTML]="gal.name | rich"></span></a>
                    @for (c of trail(); track c.id) {
                      <span class="sep">/</span>
                      @if ($last) {
                        <span class="crumb current">{{ c.name }}</span>
                      } @else {
                        <a class="crumb" [routerLink]="[]" [queryParams]="{ p: path().slice(0, $index + 1).join('.') }">{{ c.name }}</a>
                      }
                    }
                  </nav>
                }
                @if (g().selectHint) {
                  <span class="hint"><span [innerHTML]="g().selectHint | rich"></span></span>
                }
              </div>
            }

            @if (children().length) {
              <div class="folders" appReveal="stagger">
                @for (f of children(); track f.id) {
                  <button type="button" class="folder glass" (click)="openChild(f.id)">
                    <!-- ảnh đầu tiên trong thư mục làm ảnh bìa -->
                    <span class="folder-cover">
                      @if (f.cover) {
                        <img
                          [src]="driveThumb(f.cover, 600)"
                          [attr.srcset]="driveThumb(f.cover, 400) + ' 400w, ' + driveThumb(f.cover, 800) + ' 800w'"
                          sizes="(max-width: 720px) 92vw, 300px"
                          alt=""
                          width="600"
                          height="400"
                          loading="lazy"
                          decoding="async"
                        />
                      }
                    </span>
                    <span class="folder-name">{{ f.name }}</span>
                  </button>
                }
              </div>
            }

            @if (listState() === 'loading') {
              <p class="message"><span [innerHTML]="g().loading | rich"></span></p>
            } @else if (listState() === 'error') {
              <p class="message"><span [innerHTML]="g().driveError | rich"></span></p>
            } @else if (!items().length && !children().length) {
              <p class="message"><span [innerHTML]="g().emptyFolder | rich"></span></p>
            } @else if (items().length) {
              <div class="photos-head">
                <span class="eyebrow">
                  @if (imageCount()) {
                    {{ imageCount() }}&nbsp;<span [innerHTML]="g().photosLabel | rich"></span>
                  }
                  @if (imageCount() && videoCount()) {
                    ·
                  }
                  @if (videoCount()) {
                    {{ videoCount() }}&nbsp;<span [innerHTML]="g().videosLabel | rich"></span>
                  }
                </span>
              </div>
              <div class="grid" role="listbox" aria-multiselectable="true">
                @for (item of items(); track item.id; let i = $index) {
                  @let sel = selected().has(item.id);
                  @let tick = ticked().has(item.id);
                  <div class="tile" [class.selected]="sel" [class.ticked]="tick" [class.video]="item.kind === 'video'">
                    <button
                      type="button"
                      class="hit"
                      role="option"
                      [attr.aria-selected]="sel"
                      [attr.title]="item.name"
                      (click)="tileClick(i, $event)"
                      (keydown.enter)="$event.preventDefault(); open(item)"
                    >
                      <img
                        [src]="thumb(item, 400)"
                        [attr.srcset]="thumb(item, 400) + ' 400w, ' + thumb(item, 800) + ' 800w'"
                        sizes="(max-width: 720px) 50vw, 280px"
                        [alt]="item.name"
                        width="400"
                        height="400"
                        loading="lazy"
                        decoding="async"
                        draggable="false"
                      />
                      @if (item.kind === 'video') {
                        <span class="play" aria-hidden="true">▶︎</span>
                      }
                    </button>
                    @if (flags().has(item.id)) {
                      <!-- bấm cờ để gỡ cờ nhanh; rê chuột lên hiện dấu X -->
                      <button type="button" class="flag-mark" [attr.title]="g().removeFlagLabel | plain" [attr.aria-label]="g().removeFlagLabel | plain" [disabled]="flagBusy()" (click)="$event.stopPropagation(); removeFlags([item.id])">
                        <span class="f">
                          @if (g().flagIcon) {
                            <img [src]="g().flagIcon" alt="" width="18" height="18" />
                          } @else {
                            ⚑
                          }
                        </span>
                        <span class="x" aria-hidden="true">✕</span>
                      </button>
                    }
                    <label class="tick" (click)="$event.stopPropagation()">
                      <input type="checkbox" [checked]="tick" (change)="tickChange(item, $event)" [attr.aria-label]="item.name" />
                    </label>
                  </div>
                }
              </div>
            }

            @if (notice()) {
              <div class="toast glass" role="status">{{ notice() }}</div>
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
                  <a routerLink="/anh-cua-ban" class="btn btn-outline" (click)="memory.forget()"><span [innerHTML]="g().backLabel | rich"></span></a>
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
        <div class="lb-title">{{ (viewer() ?? 0) + 1 }}/{{ images().length }}@if (img) { · {{ img.name }} }</div>
        @if (images().length > 1) {
          <button type="button" class="round lb-nav prev" (click)="step(-1, $event)" aria-label="‹">‹</button>
          <button type="button" class="round lb-nav next" (click)="step(1, $event)" aria-label="›">›</button>
        }
        @if (img) {
          <app-img class="lb-img" [src]="big(img)" [alt]="img.name" fit="natural" (click)="$event.stopPropagation()" />
        }
      </div>
    }

    @if (playing(); as v) {
      <app-video-player [src]="fileUrl(v)" [fallback]="playingPreview()" [title]="v.name" [labels]="g()" (close)="playing.set(null)" (download)="downloadOne(v)" />
    }

    @if (panelOpen()) {
      <div class="panel-wrap" (click)="panelOpen.set(false)">
        <div class="panel glass" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="panel-head">
            <h2><span [innerHTML]="g().flaggedTitle | rich"></span> <span class="chip">{{ flags().size }}</span></h2>
            <span class="panel-tools">
              @if (flags().size && !confirmAll()) {
                <button type="button" class="btn btn-outline keep-pill small-pill" [disabled]="flagBusy()" (click)="confirmAll.set(true)"><span [innerHTML]="g().removeAllLabel | rich"></span></button>
              }
              <button type="button" class="round panel-close" (click)="panelOpen.set(false)" [attr.aria-label]="g().closeLabel | plain">✕</button>
            </span>
          </div>
          @if (confirmAll()) {
            <!-- hỏi xác nhận trước khi gỡ toàn bộ cờ -->
            <div class="confirm-all" role="alertdialog">
              <span [innerHTML]="removeAllText() | rich"></span>
              <span class="confirm-actions">
                <button type="button" class="btn btn-outline keep-pill small-pill" (click)="confirmAll.set(false)"><span [innerHTML]="g().cancelLabel | rich"></span></button>
                <button type="button" class="btn btn-primary keep-pill small-pill" [disabled]="flagBusy()" (click)="removeAllFlags()"><span [innerHTML]="g().removeAllConfirmLabel | rich"></span></button>
              </span>
            </div>
          }
          @if (!flagList().length) {
            <p class="message"><span [innerHTML]="g().flaggedEmpty | rich"></span></p>
          } @else {
            <ul class="flag-list">
              @for (f of flagList(); track f.id) {
                <li class="flag-item">
                  <!-- ảnh lớn (2/3), tên file ở 1/3 dưới ảnh, nút gỡ cờ góc trên phải -->
                  <div class="flag-photo">
                    <img
                      [src]="driveThumb(f.id, 800)"
                      [attr.srcset]="driveThumb(f.id, 600) + ' 600w, ' + driveThumb(f.id, 1200) + ' 1200w'"
                      sizes="(max-width: 720px) 92vw, 600px"
                      [alt]="f.name"
                      width="600"
                      height="400"
                      loading="lazy"
                      decoding="async"
                    />
                    @if (f.kind === 'video') {
                      <span class="play" aria-hidden="true">▶︎</span>
                    }
                    <button type="button" class="btn btn-outline keep-pill unflag" [disabled]="flagBusy()" (click)="removeFlags([f.id])"><span [innerHTML]="g().removeFlagLabel | rich"></span></button>
                    <div class="flag-caption">
                      <strong>{{ f.name }}</strong>
                    </div>
                  </div>
                  <!-- ghi chú (1/3), tối đa 100 ký tự -->
                  <label class="flag-note">
                    <textarea
                      #note
                      [maxLength]="noteMax"
                      [value]="f.note"
                      [placeholder]="g().notePlaceholder | plain"
                      (input)="noteTyping()"
                      (change)="saveNote(f, $event)"
                    ></textarea>
                    <span class="note-count">{{ pad2(note.value.length) }}/{{ noteMax }}</span>
                  </label>
                </li>
              }
            </ul>
          }
        </div>
      </div>
    }
  `,
  styles: `
    /* chừa chỗ cho header cố định (72px) và đủ cao để chân trang không nhảy lên giữa màn hình */
    .page { padding-top: calc(72px + 40px); min-height: 80vh; min-height: 80svh; }
    .narrow { max-width: 620px; }
    /* tên khách bên trái, nút "Nhập mã khác" bên phải cùng hàng */
    .title-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px 24px; flex-wrap: wrap; margin-bottom: 20px; }
    .title-row .section-title { margin: 0; min-width: 0; overflow-wrap: anywhere; }
    .title-actions { flex: none; display: flex; align-items: center; gap: 8px 24px; flex-wrap: wrap; margin-top: 0.6em; }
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
    input:not([type='checkbox']),
    textarea {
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
    input:focus,
    textarea:focus { outline: none; border-color: var(--border-strong); box-shadow: 0 0 0 3px var(--primary-soft), var(--hover-glow); }
    .error { margin: -8px 0 0; color: var(--danger); font-size: 0.9rem; }

    .crumbs { display: flex; align-items: center; justify-content: space-between; gap: 8px 24px; flex-wrap: wrap; margin: -6px 0 24px; }
    .crumbs .hint { margin-left: auto; color: var(--muted); font-size: 0.85rem; text-align: right; }
    .small { font-size: 0.9rem; }
    .trail { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; color: var(--muted); font-size: 0.92rem; }
    .crumb { color: var(--muted); text-decoration: none; transition: color 0.2s; }
    a.crumb:hover { color: var(--primary-light); }
    .crumb.current { color: var(--text); font-weight: 600; }
    .sep { opacity: 0.5; }

    .folders { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; margin: 8px 0 32px; }
    .folder {
      display: grid;
      gap: 12px;
      padding: 10px 10px 16px;
      text-align: left;
      color: var(--text);
      font: inherit;
      cursor: pointer;
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    .folder:hover { border-color: var(--border-strong); box-shadow: var(--glass-shadow), var(--glow); }
    .folder-name { padding: 0 8px; font-weight: 700; font-size: 1.08rem; overflow-wrap: anywhere; }
    .folder-cover { display: block; aspect-ratio: 3 / 2; border-radius: 12px; overflow: hidden; background: var(--surface); }
    .folder-cover img { display: block; width: 100%; height: 100%; object-fit: cover; transition: opacity 0.2s; }
    .folder:hover .folder-cover img { opacity: 0.9; }

    .photos-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }

    /* Lưới ô vuông đều nhau: xếp theo tên từ trái sang phải, từ trên xuống (như Drive / File Explorer). */
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
      gap: 10px;
      user-select: none;
      -webkit-user-select: none;
    }
    .tile { position: relative; aspect-ratio: 1; border-radius: 12px; }
    .hit {
      display: block;
      width: 100%;
      height: 100%;
      padding: 0;
      border: 0;
      border-radius: 12px;
      overflow: hidden;
      background: var(--surface);
      cursor: pointer;
      -webkit-touch-callout: none;
    }
    .hit img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .hit:focus-visible { outline: 2px solid var(--primary-light); outline-offset: 2px; }
    /* đang chọn: khung tím */
    .tile.selected .hit { box-shadow: 0 0 0 3px var(--primary), var(--glow); }
    .tile.selected .hit img { opacity: 0.88; }
    .play {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 52px;
      height: 52px;
      margin: -26px 0 0 -26px;
      display: grid;
      place-items: center;
      padding-left: 4px;
      border-radius: 50%;
      border: 1px solid var(--border-strong);
      background: var(--overlay);
      color: var(--text);
      font-size: 1.2rem;
      pointer-events: none;
    }
    /* ảnh đã gắn cờ: cờ tím góc trên phải */
    .flag-mark {
      position: absolute;
      top: 8px;
      right: 8px;
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      padding: 0;
      border: 1px solid transparent;
      border-radius: 8px;
      background: var(--overlay);
      color: var(--primary-light);
      font: inherit;
      font-size: 1.05rem;
      text-shadow: var(--text-glow);
      cursor: pointer;
      transition: border-color 0.15s;
    }
    .flag-mark img { width: 18px; height: 18px; display: block; }
    .flag-mark .x { display: none; color: var(--text); font-size: 0.95rem; text-shadow: none; }
    .flag-mark:hover,
    .flag-mark:focus-visible { border-color: var(--border-strong); }
    .flag-mark:hover .f,
    .flag-mark:focus-visible .f { display: none; }
    .flag-mark:hover .x,
    .flag-mark:focus-visible .x { display: block; }
    /* ô tick góc dưới trái: hiện khi rê chuột, luôn hiện khi đã tick (điện thoại: luôn hiện) */
    .tick {
      position: absolute;
      left: 8px;
      bottom: 8px;
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: 8px;
      background: var(--overlay);
      opacity: 0;
      cursor: pointer;
      transition: opacity 0.15s;
    }
    .tick input { width: 18px; height: 18px; margin: 0; accent-color: var(--primary); cursor: pointer; }
    .tile:hover .tick,
    .tile.ticked .tick,
    .tick:focus-within { opacity: 1; }
    @media (hover: none) {
      .tick { opacity: 0.85; }
    }

    /* Thanh công cụ: dưới tên khách, luôn hiện, dính dưới thanh menu (72px) khi cuộn. */
    .bar {
      position: sticky;
      top: 80px;
      z-index: 800;
      min-height: 56px;
      margin-bottom: 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px 20px;
      padding: 10px 22px;
      border-color: var(--border-strong);
      background: var(--nav-bg-solid);
    }
    .up { font-size: 0.95rem; }
    .count { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 14px; color: var(--muted); font-size: 0.92rem; }
    .toast {
      position: fixed;
      left: 50%;
      bottom: 16px;
      z-index: 901;
      transform: translateX(-50%);
      max-width: calc(100vw - 32px);
      padding: 10px 18px;
      color: var(--primary-light);
      font-size: 0.9rem;
      background: var(--nav-bg-solid);
    }
    .count strong { color: var(--text); }
    .actions { display: flex; align-items: center; gap: 4px 22px; flex-wrap: wrap; }
    .actions .btn { font-size: 0.95rem; }
    .actions .btn:disabled { opacity: 0.4; cursor: default; }
    .progress { color: var(--primary-light); font-size: 0.9rem; font-variant-numeric: tabular-nums; }
    .flagged-btn .chip,
    .panel-head .chip { margin-left: 6px; }
    .panel-tools { display: flex; align-items: center; gap: 12px; flex: none; }
    .small-pill { padding: 7px 16px; font-size: 0.88rem; }
    .confirm-all {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px 16px;
      padding: 12px 16px;
      border: 1px solid var(--border-strong);
      border-radius: 14px;
      background: var(--primary-soft);
      color: var(--text);
    }
    .confirm-actions { display: flex; gap: 10px; }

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
    .lb-title { position: absolute; top: 18px; left: 72px; right: 72px; text-align: center; color: var(--muted); font-size: 0.9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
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

    .panel-wrap {
      position: fixed;
      inset: 0;
      z-index: 1120;
      display: grid;
      place-items: center;
      padding: 24px;
      background: var(--overlay);
      backdrop-filter: blur(6px);
    }
    .panel { width: min(1080px, 100%); max-height: min(90vh, 1100px); display: grid; grid-template-rows: auto auto 1fr; gap: 16px; padding: 24px; background: var(--nav-bg-solid); }
    .panel-head { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .panel-head h2 { margin: 0; font-size: 1.35rem; font-weight: 800; letter-spacing: -0.02em; }
    .panel-close { position: static; flex: none; }
    .flag-list { list-style: none; margin: 0; padding: 0 4px 0 0; display: grid; gap: 16px; overflow: auto; }
    .flag-item { display: grid; grid-template-columns: 2fr 1fr; gap: 16px; align-items: stretch; }
    .flag-photo { position: relative; aspect-ratio: 3 / 2; border-radius: 14px; overflow: hidden; background: var(--bg); }
    .flag-photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .flag-caption {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 33.34%;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      gap: 2px;
      padding: 14px 16px;
      background: linear-gradient(to top, var(--overlay), transparent);
    }
    .flag-caption strong { overflow-wrap: anywhere; color: var(--text); }
    .unflag { position: absolute; top: 10px; right: 10px; padding: 6px 14px; font-size: 0.85rem; background: var(--nav-bg-solid); }
    .flag-note { position: relative; display: flex; text-transform: none; letter-spacing: normal; font-weight: 400; }
    .flag-note textarea { flex: 1; min-height: 120px; font-size: 0.95rem; padding: 12px 14px 30px; resize: none; }
    .note-count { position: absolute; right: 12px; bottom: 9px; color: var(--muted); font-size: 0.78rem; font-variant-numeric: tabular-nums; }

    @media (max-width: 720px) {
      .box { padding: 24px 20px; }
      .box .btn { justify-self: stretch; text-align: center; }
      .grid { grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 6px; }
      .folders { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
      .folder-name { font-size: 0.98rem; padding: 0 4px; }
      .tick { left: 4px; bottom: 4px; width: 28px; height: 28px; }
      .play { width: 40px; height: 40px; margin: -20px 0 0 -20px; font-size: 0.95rem; }
      .bar { padding: 8px 14px; gap: 4px 14px; }
      .crumbs .hint { display: none; }
      .actions { gap: 4px 16px; }
      .actions .btn { font-size: 0.9rem; }
      .lightbox { padding: 56px 8px; }
      .lb-nav { top: auto; bottom: 14px; margin: 0; }
      .panel-wrap { padding: 8px; }
      .panel { padding: 18px 14px; max-height: 88vh; }
      .flag-item { grid-template-columns: 1fr; gap: 8px; }
      .flag-note textarea { min-height: 80px; }
    }
  `,
})
export class GalleryPageComponent {
  private readonly router = inject(Router);
  readonly memory = inject(GalleryMemory);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = useMotion();
  private readonly data = inject(PortfolioService).data;
  readonly g = computed(() => this.data().gallery);
  /** Mã khách hàng lấy từ địa chỉ /anh-cua-ban/:code (withComponentInputBinding). */
  readonly code = input<string>('');
  /** Thư mục đang mở: ?p=ID1.ID2 (mã thư mục con từng cấp). */
  readonly p = input<string>('');
  readonly error = signal(false);
  value = '';

  private readonly fetched = signal<State>({ status: 'idle' });
  /** Khung xem trước trong /admin: tên lấy từ bản nháp đang sửa (ảnh Drive vẫn đọc theo bản đã lưu). */
  readonly state = computed<State>(() => {
    if (!EDIT_PREVIEW) return this.fetched();
    const want = (this.code() ?? '').trim().toUpperCase();
    const c = this.data().clients.items.find((x) => x.code.trim().toUpperCase() === want);
    return c ? { status: 'ok', gallery: { code: c.code, name: c.name, folder: driveFolderId(c.driveFolder) } } : { status: 'notfound' };
  });
  readonly gallery = computed(() => {
    const s = this.state();
    return s.status === 'ok' ? s.gallery : null;
  });

  /** Mã các thư mục con đang mở, tính từ thư mục gốc của khách (?p=ID1.ID2). */
  readonly path = computed(() =>
    (this.p() || '')
      .split('.')
      .filter((x) => /^[\w-]{10,}$/.test(x))
      .slice(0, 12),
  );

  private readonly listing = signal<DriveListing | null>(null);
  readonly listState = signal<'idle' | 'loading' | 'error'>('idle');
  readonly trail = computed(() => this.listing()?.trail ?? []);
  readonly children = computed(() => this.listing()?.folders ?? []);
  /** Ảnh + video, xếp theo tên như Drive (số so như số: 2 trước 10). */
  readonly items = computed(() =>
    [...(this.listing()?.files ?? [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })),
  );
  readonly images = computed(() => this.items().filter((f) => f.kind !== 'video'));
  readonly imageCount = computed(() => this.images().length);
  readonly videoCount = computed(() => this.items().length - this.images().length);
  readonly viewer = signal<number | null>(null);
  readonly playing = signal<DriveImage | null>(null);
  /** Trình phát của Google Drive cho video đang mở (dự phòng khi trình duyệt không đọc được file gốc, vd: .MOV âm thanh PCM). */
  readonly playingPreview = computed<SafeResourceUrl | null>(() => {
    const id = this.playing()?.id ?? '';
    return /^[\w-]{10,}$/.test(id) ? this.sanitizer.bypassSecurityTrustResourceUrl(`https://drive.google.com/file/d/${id}/preview`) : null;
  });

  // ---- Chọn (khung tím) + tick ----
  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly ticked = signal<ReadonlySet<string>>(new Set());
  private anchor = -1;
  private lastClick = { id: '', at: 0 };
  /** File được tải về / gắn cờ: các file ĐÃ TICK. */
  readonly targets = computed(() => {
    const ids = this.ticked();
    return ids.size ? this.items().filter((f) => ids.has(f.id)) : [];
  });
  readonly allSelected = computed(() => this.items().length > 0 && this.selected().size >= this.items().length);

  // ---- Gắn cờ ----
  readonly flags = signal<ReadonlyMap<string, Flag>>(new Map());
  readonly flagList = computed(() => [...this.flags().values()]);
  readonly allFlagged = computed(() => {
    const t = this.targets();
    return t.length > 0 && t.every((f) => this.flags().has(f.id));
  });
  readonly flagBusy = signal(false);
  readonly panelOpen = signal(false);

  // ---- Tải về ----
  readonly progress = signal<{ done: number; total: number } | null>(null);
  private abort: AbortController | null = null;
  readonly notice = signal('');
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Vào /anh-cua-ban (chưa có mã) mà trong tab này đã nhập mã rồi → vào thẳng kho ảnh đó.
    effect(() => {
      const code = (this.code() ?? '').trim();
      if (code || EDIT_PREVIEW || !this.memory.code) return;
      untracked(() =>
        this.router.navigate(['/anh-cua-ban', this.memory.code], { queryParams: { p: this.memory.p || null }, replaceUrl: true }),
      );
    });
    // Mở kho ảnh thành công → nhớ mã + thư mục đang mở; sai mã thì quên.
    effect(() => {
      const st = this.state();
      const p = this.path().join('.');
      if (EDIT_PREVIEW) return;
      if (st.status === 'ok') {
        this.memory.code = st.gallery.code;
        this.memory.p = p;
      } else if (st.status === 'notfound') {
        this.memory.forget();
      }
    });
    // Đổi mã → tải thông tin kho ảnh.
    effect(() => {
      const code = (this.code() ?? '').trim();
      if (EDIT_PREVIEW || !code) return;
      untracked(() => this.loadGallery(code));
    });
    // Đổi thư mục → đọc thư mục con + ảnh của thư mục đó trên Drive.
    effect(() => {
      const g = this.gallery();
      const path = this.path();
      untracked(() => this.loadListing(g, path));
    });
    // Vào kho ảnh → tải danh sách ảnh đã gắn cờ.
    effect(() => {
      const code = this.gallery()?.code ?? '';
      untracked(() => this.loadFlags(code));
    });

  }

  private async loadGallery(code: string): Promise<void> {
    this.fetched.set({ status: 'loading' });
    try {
      const res = await fetch(`/api/gallery?code=${encodeURIComponent(code)}`, { signal: AbortSignal.timeout(20000) });
      if (code !== (this.code() ?? '').trim()) return;
      if (res.status === 404) return this.fetched.set({ status: 'notfound' });
      if (!res.ok) return this.fetched.set({ status: 'error' });
      this.fetched.set({ status: 'ok', gallery: (await res.json()) as Gallery });
    } catch {
      if (code === (this.code() ?? '').trim()) this.fetched.set({ status: 'error' });
    }
  }

  private async loadListing(g: Gallery | null, path: string[]): Promise<void> {
    this.viewer.set(null);
    this.playing.set(null);
    this.listing.set(null);
    this.selected.set(new Set());
    this.ticked.set(new Set());
    this.anchor = -1;
    if (!g?.folder) return this.listState.set('idle');
    const key = path.join('.');
    this.listState.set('loading');
    try {
      const listing = await listDrive({ code: g.code, path });
      if (this.path().join('.') !== key) return;
      this.listing.set(listing);
      this.listState.set('idle');
      this.animateTiles();
    } catch {
      if (this.path().join('.') === key) this.listState.set('error');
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

  /** Mở thư mục theo đường dẫn (rỗng = thư mục gốc của khách). */
  go(path: string[]): void {
    this.router.navigate([], { queryParams: { p: path.length ? path.join('.') : null } });
  }

  openChild(id: string): void {
    this.go([...this.path(), id]);
  }

  thumb(img: DriveImage, w: number): string {
    return driveImageUrl(img.id, w);
  }

  driveThumb(id: string, w: number): string {
    return driveImageUrl(id, w);
  }

  big(img: DriveImage): string {
    return driveImageUrl(img.id, 2400);
  }

  fileUrl(f: DriveImage): string {
    return driveFileUrl(f.id);
  }


  zipText(done: number, total: number): string {
    return this.g().zippingLabel.replaceAll('{done}', String(done)).replaceAll('{total}', String(total));
  }

  // ---------------- Chọn như File Explorer ----------------

  tileClick(i: number, e: MouseEvent): void {
    const list = this.items();
    const item = list[i];
    if (!item) return;
    const multi = e.ctrlKey || e.metaKey;
    if (multi || e.shiftKey) clearTimeout(this.collapseTimer);
    if (e.shiftKey && this.anchor >= 0) {
      const [a, b] = this.anchor < i ? [this.anchor, i] : [i, this.anchor];
      const range = list.slice(a, b + 1).map((f) => f.id);
      const next = new Set(this.selected());
      // Shift + bấm ảnh CHƯA chọn → chọn thêm cả dải; ảnh ĐÃ chọn → bỏ chọn cả dải (từ ảnh bấm trước tới ảnh này).
      const remove = this.selected().has(item.id);
      for (const id of range) {
        if (remove) next.delete(id);
        else next.add(id);
      }
      this.selected.set(next);
      this.anchor = i; // lần Shift sau tính từ ảnh vừa bấm
      return;
    }
    if (multi) {
      const next = new Set(this.selected());
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      this.selected.set(next);
      this.anchor = i;
      return;
    }
    // bấm đúp (chuột hoặc chạm 2 lần) → xem ảnh / phát video
    const now = performance.now();
    clearTimeout(this.collapseTimer);
    if (this.lastClick.id === item.id && now - this.lastClick.at < 450) {
      this.lastClick = { id: '', at: 0 };
      this.open(item); // giữ nguyên các ảnh đang chọn
      return;
    }
    this.lastClick = { id: item.id, at: now };
    this.anchor = i;
    // Bấm vào ảnh nằm trong nhóm đang chọn: đợi xem có bấm đúp không rồi mới thu về chỉ chọn ảnh đó
    // (bấm đúp để xem thì nhóm đang chọn không bị huỷ, giống File Explorer).
    if (this.selected().has(item.id) && this.selected().size > 1) {
      this.collapseTimer = setTimeout(() => this.selected.set(new Set([item.id])), 450);
      return;
    }
    this.selected.set(new Set([item.id]));
  }
  private collapseTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * Tick: file đang chọn → tick cả nhóm đang chọn; file chưa chọn → chỉ file đó.
   * Bỏ tick: chỉ bỏ đúng file đó (bỏ hết thì bấm "Bỏ chọn").
   */
  tickChange(item: DriveImage, e: Event): void {
    const on = (e.target as HTMLInputElement).checked;
    const next = new Set(this.ticked());
    if (on) for (const id of this.selected().has(item.id) ? this.selected() : [item.id]) next.add(id);
    else next.delete(item.id);
    this.ticked.set(next);
  }

  selectAll(): void {
    this.selected.set(new Set(this.items().map((f) => f.id)));
  }

  /** Bỏ chọn mọi ảnh (giữ tick). */
  deselectAll(): void {
    this.selected.set(new Set());
    this.anchor = -1;
  }

  /** Tick / bỏ tick các ảnh đang chọn. */
  tickSelected(on: boolean): void {
    const next = new Set(this.ticked());
    for (const id of this.selected()) {
      if (on) next.add(id);
      else next.delete(id);
    }
    this.ticked.set(next);
  }

  clearAll(): void {
    this.selected.set(new Set());
    this.ticked.set(new Set());
    this.anchor = -1;
  }

  /** Bấm vào chỗ trống → bỏ chọn (giống File Explorer; không bỏ tick). */
  backgroundClick(e: MouseEvent): void {
    if (!this.selected().size || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const t = e.target as HTMLElement;
    if (t.closest('.tile, .bar, button, a, input, textarea, label')) return;
    this.selected.set(new Set());
  }

  open(item: DriveImage): void {
    if (item.kind === 'video') {
      this.playing.set(item);
      return;
    }
    const i = this.images().findIndex((f) => f.id === item.id);
    if (i >= 0) this.openViewer(i);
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
    if (this.playing()) {
      if (e.key === 'Escape') this.playing.set(null);
      return;
    }
    if (this.viewer() !== null) {
      if (e.key === 'Escape') this.closeViewer();
      if (e.key === 'ArrowLeft') this.step(-1);
      if (e.key === 'ArrowRight') this.step(1);
      return;
    }
    if (this.panelOpen()) {
      if (e.key === 'Escape') this.panelOpen.set(false);
      return;
    }
    if (!this.gallery() || !this.items().length) return;
    const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]');
    if (typing) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      this.selectAll();
    } else if (e.key === 'Escape') {
      this.clearAll();
    }
  }

  // ---------------- Tải về ----------------

  /** Mở link tải file gốc của Drive (Drive tự tải về thư mục Tải xuống, không cần CORS). */
  downloadOne(f: DriveImage): void {
    const a = document.createElement('a');
    a.href = driveFileUrl(f.id);
    a.download = f.name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  /** Tải lần lượt từng file gốc (Drive tự lưu vào thư mục Tải xuống của khách). */
  async download(): Promise<void> {
    const list = this.targets();
    if (!list.length || this.progress()) return;
    if (list.length === 1) return this.downloadOne(list[0]);
    const ctrl = new AbortController();
    this.abort = ctrl;
    let done = 0;
    this.progress.set({ done, total: list.length });
    try {
      for (const f of list) {
        if (ctrl.signal.aborted) break;
        this.downloadOne(f);
        this.progress.set({ done: ++done, total: list.length });
        await sleep(700); // giãn cách để trình duyệt không chặn tải nhiều file
      }
    } finally {
      if (this.abort === ctrl) this.abort = null;
      this.progress.set(null);
    }
  }

  cancelDownload(): void {
    this.abort?.abort();
    this.abort = null;
    this.progress.set(null);
  }

  // ---------------- Gắn cờ ----------------

  private async loadFlags(code: string): Promise<void> {
    this.flags.set(new Map());
    if (!code) return;
    try {
      const res = await fetch(`/api/flags?code=${encodeURIComponent(code)}`, { signal: AbortSignal.timeout(20000) });
      if (!res.ok || code !== this.gallery()?.code) return;
      this.setFlags((await res.json())?.flags);
    } catch {
      /* chưa tải được thì coi như chưa có cờ */
    }
  }

  private setFlags(rows: unknown): void {
    const map = new Map<string, Flag>();
    for (const r of Array.isArray(rows) ? rows : []) {
      if (r && typeof r.id === 'string') map.set(r.id, { id: r.id, name: String(r.name ?? ''), kind: r.kind === 'video' ? 'video' : 'image', folder: String(r.folder ?? ''), note: String(r.note ?? '') });
    }
    this.flags.set(map);
  }

  private async postFlags(body: Record<string, unknown>): Promise<boolean> {
    const code = this.gallery()?.code;
    if (!code) return false;
    this.flagBusy.set(true);
    try {
      const res = await fetch('/api/flags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, ...body }),
        signal: AbortSignal.timeout(20000),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        // lỗi có hướng dẫn cụ thể (thao tác quá nhanh, chưa tạo bảng...) thì hiện luôn
        const msg = typeof json?.error === 'string' && (res.status < 500 || /setup\.sql/.test(json.error)) ? json.error : this.g().flagError;
        this.say(msg);
        return false;
      }
      this.setFlags(json?.flags);
      return true;
    } catch {
      this.say(this.g().flagError);
      return false;
    } finally {
      this.flagBusy.set(false);
    }
  }

  /** Gắn cờ các file đã tick; nếu tất cả đã gắn cờ thì bỏ cờ. */
  async toggleFlags(): Promise<void> {
    const list = this.targets();
    if (!list.length) return;
    if (this.allFlagged()) {
      await this.removeFlags(list.map((f) => f.id));
      return;
    }
    const folder = [this.gallery()?.name ?? '', ...this.trail().map((t) => t.name)].filter(Boolean).join(' / ');
    const items = list.filter((f) => !this.flags().has(f.id)).map((f) => ({ id: f.id, name: f.name, kind: f.kind ?? 'image', folder }));
    await this.postFlags({ action: 'add', items });
  }

  async removeFlags(ids: string[]): Promise<void> {
    // server nhận tối đa 500 mã mỗi lần
    for (let i = 0; i < ids.length; i += 500) {
      if (!(await this.postFlags({ action: 'remove', ids: ids.slice(i, i + 500) }))) return;
    }
  }

  /** Hỏi xác nhận gỡ toàn bộ cờ (trong khung ảnh đã gắn cờ). */
  readonly confirmAll = signal(false);
  readonly removeAllText = computed(() => this.g().removeAllQuestion.replaceAll('{count}', String(this.flags().size)));

  async removeAllFlags(): Promise<void> {
    await this.removeFlags([...this.flags().keys()]);
    this.confirmAll.set(false);
  }

  async saveNote(f: Flag, e: Event): Promise<void> {
    const note = (e.target as HTMLTextAreaElement).value.trim().slice(0, this.noteMax);
    if (note === f.note) return;
    await this.postFlags({ action: 'note', id: f.id, note });
  }

  /** Ghi chú tối đa 100 ký tự. */
  readonly noteMax = 100;

  /** Đang gõ ghi chú → cập nhật bộ đếm ký tự (sự kiện tự chạy lại giao diện). */
  noteTyping(): void {}

  pad2(n: number): string {
    return String(n).padStart(2, '0');
  }

  openPanel(): void {
    this.confirmAll.set(false);
    this.panelOpen.set(true);
    this.animatePanel();
  }

  private say(text: string): void {
    this.notice.set(text);
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => this.notice.set(''), 5000);
  }

  // ---------------- Hiệu ứng (GSAP, chỉ transform + opacity) ----------------

  /** Ảnh trong lưới hiện lần lượt. */
  private async animateTiles(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    await new Promise(requestAnimationFrame);
    if (this.motion.destroyed) return;
    const tiles = this.host.nativeElement.querySelectorAll('.tile');
    if (tiles.length) this.motion.add(gsap.fromTo(tiles, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.45, stagger: { each: 0.03, amount: 0.8 }, ease: 'power2.out', clearProps: 'transform,opacity' }));
  }

  private async animatePanel(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    await new Promise(requestAnimationFrame);
    const wrap = this.host.nativeElement.querySelector('.panel-wrap');
    const panel = this.host.nativeElement.querySelector('.panel');
    if (!wrap || !panel) return;
    gsap.fromTo(wrap, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: 'power2.out' });
    gsap.fromTo(panel, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.45, ease: 'power3.out', clearProps: 'transform' });
  }

  /** Ảnh phóng to mở / đóng / chuyển ảnh. */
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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
