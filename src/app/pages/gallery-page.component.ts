import { coverHole, holeCam, holeScreen, holeTransit, releaseHoleDriver, setHoleDriver, transitTarget } from '../shared/hole-camera';
import { GALLERY_DIST, POSE_HERO, galleryPose } from '../shared/space';
import { useOrbitMode } from '../shared/orbit';
import { hideChrome, lockFor, restoreFooter, showChrome } from '../shared/page-transition';
import { Component, DestroyRef, ElementRef, HostListener, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { ZoomDirective } from '../shared/zoom.directive';
import { Router } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { PortfolioService } from '../services/portfolio.service';
import { PlainPipe, RichPipe } from '../shared/rich-text';
import { RevealDirective } from '../animations/reveal.directive';
import { EDIT_PREVIEW } from '../shared/edit-mode';
import { EditedImgComponent } from '../shared/edited-img.component';
import { DriveImage, DriveListing, driveFileUrl, driveFolderId, driveImageUrl, listDrive } from '../shared/drive';
import { canShareFiles, fetchShareFile, isIos } from '../shared/ios-save';
import { queueZip } from '../shared/downloads';
import { stripRich } from '../shared/rich-text';
import { VideoPlayerComponent } from '../components/video-player.component';
import { GalleryHintComponent } from '../components/gallery-hint.component';
import { justify } from '../shared/justify';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';

import { Gallery, GalleryMemory } from '../shared/gallery-memory';
import { accessToken, dropAccess, saveAccess } from '../shared/gallery-access';
import { TabLineDirective } from '../shared/ui-motion';

type State = { status: 'idle' | 'loading' | 'locked' | 'notfound' | 'error' } | { status: 'ok'; gallery: Gallery };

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
 * - /anh-cua-ban/:slug (slug = chuỗi mã hoá, KHÔNG phải mã khách; máy chưa từng nhập đúng mã → hiện thẻ nhập mã): kho ảnh của khách (/api/gallery) = thư mục Google Drive của khách (/api/drive):
 *   thư mục con trên Drive tự hiện thành thẻ thư mục, ảnh + video hiện thành lưới xếp theo tên. ?p=ID1.ID2 = thư mục con đang mở.
 * - Chọn như File Explorer: bấm = chọn 1 (khung tím), Ctrl + bấm = thêm / bỏ 1 ảnh, Shift + bấm = thêm / bỏ cả dải, bấm đúp = xem.
 *   Ô tick góc dưới trái: tick 1 ảnh đang chọn thì tick cả nhóm đang chọn.
 * - Thanh công cụ dưới cùng (chỉ hiện khi đang chọn ảnh): chọn tất cả / huỷ chọn, tick / bỏ tick ảnh đang chọn, huỷ hết,
 *   tải về + gắn cờ các ảnh đã tick. Nút xem ảnh đã gắn cờ nằm cạnh tên khách.
 */
@Component({
  selector: 'app-gallery-page',
  host: { '[class.fx-wait]': 'fxWait()' },
  imports: [TabLineDirective, FormsModule, NgTemplateOutlet, RichPipe, PlainPipe, RevealDirective, EditedImgComponent, VideoPlayerComponent, ZoomDirective, GalleryHintComponent],
  template: `
    <section class="section page arc-top" [class.touch]="touchUi()" [class.pick]="pickMode()" (click)="backgroundClick($event)">
      <!-- có link mà máy chưa nhập đúng mã kho này (status locked) → vẫn phải nhập mã -->
      @if (slug() && state().status !== 'locked') {
        @let st = state();
        <!-- kho ảnh: rộng gần hết màn hình (lề 2 bên co theo màn hình); trang sai mã / đang tải giữ khung thường -->
        <div class="container" [class.wide]="st.status === 'ok'">
          @if (st.status === 'ok') {
            @let gal = st.gallery;
            <div class="title-row">
              <div class="title-text">
                <span class="eyebrow"><span [innerHTML]="g().title | rich"></span></span>
                <h1 class="section-title" appReveal><span [innerHTML]="gal.name | rich"></span></h1>
              </div>
              <span class="title-actions">
                @if (g().backLabel) {
                  <button type="button" class="btn btn-outline" (click)="otherCode()"><span [innerHTML]="g().backLabel | rich"></span></button>
                }
              </span>
            </div>

            <!-- 2 tab dưới tên khách: Ảnh / Gắn cờ (tab đang xem chữ trắng đậm + gạch chân, như menu) -->
            <nav class="vtabs" role="tablist" appTabLine #vtabs>
              <button type="button" role="tab" class="vtab" [class.active]="!flagView()" [attr.aria-selected]="!flagView()" (click)="closeFlagged()">
                <span [innerHTML]="g().photosTabLabel | rich"></span>
              </button>
              <button type="button" role="tab" class="vtab flagged-btn" [class.active]="flagView()" [attr.aria-selected]="flagView()" (click)="openFlagged()">
                <span [innerHTML]="g().flaggedLabel | rich"></span>
                @if (flags().size) {
                  <span class="flag-count">{{ flags().size }}</span>
                }
              </button>
            </nav>

            <!-- vùng đổi khi đổi thư mục / tab (máy tính: bị hút vào tâm hố đen, nội dung mới đi từ sau màn hình ra) -->
            <div class="swap">
            @if (flagView()) {
              <!-- Tab Gắn cờ: chỉ số ảnh (không chọn nhiều, không có "Gỡ toàn bộ cờ") -->
              @if (flags().size) {
                <div class="flag-head">
                  <span class="eyebrow">{{ flags().size }}&nbsp;<span [innerHTML]="g().photosLabel | rich"></span></span>
                </div>
              }
              @if (!flagList().length) {
                <div class="state glass">
                  <p class="message"><span [innerHTML]="g().flaggedEmpty | rich"></span></p>
                  <button type="button" class="tool" (click)="closeFlagged()"><span [innerHTML]="g().photosTabLabel | rich"></span> ›</button>
                </div>
              } @else {
                <div class="jgrid" #jgrid>
                  @for (row of flagRows(); track $index) {
                    <div class="jrow">
                      @for (c of row.cells; track c.item.id) {
                        @let f = c.item;
                        <!-- ảnh đủ tỉ lệ, tên file nằm DƯỚI, ngoài vùng ảnh; bấm = mở to ảnh + ghi chú + nút gỡ cờ.
                             Đám mây ghi chú góc trên trái chỉ hiện khi ảnh đã có ghi chú. -->
                        <button type="button" class="fcell" [style.width.px]="c.w" [attr.title]="f.name" (click)="openNote(f)">
                          <span class="fphoto" [style.height.px]="row.h - FLAG_CAP">
                            <img [src]="driveThumb(f.id, 800)" [alt]="f.name" loading="lazy" decoding="async" draggable="false" (load)="measure(f.id, $event)" />
                            @if (f.kind === 'video') {
                              <span class="play" aria-hidden="true"><span class="ico ico-play"></span></span>
                            }
                            @if (f.note) {
                              <span class="note-mark" [attr.title]="f.note">
                                @if (g().noteIconFilled) {
                                  <img [src]="g().noteIconFilled" alt="" width="18" height="18" />
                                } @else {
                                  <span class="bubble" aria-hidden="true"></span>
                                }
                              </span>
                            }
                          </span>
                          <span class="fname" [style.height.px]="FLAG_CAP" [style.line-height.px]="FLAG_CAP">{{ f.name }}</span>
                        </button>
                      }
                    </div>
                  }
                </div>
              }
            } @else {
            <!-- Thanh công cụ dưới tên khách, LUÔN hiện, dính SÁT dưới thanh menu khi cuộn (lớp nền che ảnh cuộn bên dưới).
                 Các cụm cách nhau bằng gạch dọc. Tick / Bỏ tick cần ảnh đang chọn; Gắn cờ / Bỏ cờ / Tải về áp dụng cho ảnh ĐÃ TICK. -->
            <!-- Tải về các ảnh ĐÃ TICK: icon (số tím = số ảnh sẽ tải); đang tải thì tiến độ + Huỷ -->
            <ng-template #dl>
              @if (progress(); as pr) {
                <span class="progress">{{ zipText(pr.done, pr.total) }}</span>
                <button type="button" class="tool" (click)="cancelDownload()"><span [innerHTML]="g().cancelLabel | rich"></span></button>
              } @else {
                <button type="button" class="tool icon-tool" [disabled]="!targets().length" (click)="download()" [attr.title]="g().downloadLabel | plain" [attr.aria-label]="g().downloadLabel | plain">
                  <span class="dl-icon" aria-hidden="true"></span>
                  @if (targets().length) {
                    <span class="n">{{ targets().length }}</span>
                  }
                </button>
              }
            </ng-template>
            <!-- Thanh công cụ ở ĐÁY màn hình, chỉ hiện khi đã chọn / tick ít nhất 1 ảnh (máy tính) hoặc đang chọn nhiều (cảm ứng) -->
            @if (!touchUi() && barShown()) {
              <div class="bar-wrap">
                <div class="bar glass" role="toolbar">
                  <!-- Cụm 1: tick tất cả ảnh trong thư mục / bỏ tick tất cả -->
                  <span class="group">
                    <button type="button" class="tool" [disabled]="!items().length || allTicked()" (click)="tickAll(true)"><span [innerHTML]="g().tickLabel | rich"></span></button>
                    <button type="button" class="tool" [disabled]="!ticked().size" (click)="tickAll(false)"><span [innerHTML]="g().untickLabel | rich"></span></button>
                  </span>
                  <span class="vsep" aria-hidden="true"></span>
                  <!-- Cụm 2: tải về. Gắn cờ làm riêng từng ảnh bằng icon cờ trên ảnh / trong ảnh phóng to. -->
                  <span class="group"><ng-container [ngTemplateOutlet]="dl" /></span>
                  <!-- Bên phải: tình trạng chọn / tick + Huỷ -->
                  <span class="status">
                    @if (selected().size || ticked().size) {
                      <span class="count">
                        <span><strong>{{ selected().size }}</strong>&nbsp;<span [innerHTML]="g().selectedLabel | rich"></span></span>
                        <span><strong>{{ ticked().size }}</strong>&nbsp;<span [innerHTML]="g().tickedLabel | rich"></span></span>
                      </span>
                    }
                    <button type="button" class="tool" [disabled]="!selected().size && !ticked().size" (click)="clearAll()"><span [innerHTML]="g().resetLabel | rich"></span></button>
                  </span>
                </div>
              </div>
            } @else if (touchUi() && pickMode()) {
              <!-- Cảm ứng (như ứng dụng xem ảnh trên điện thoại): thanh công cụ chỉ hiện khi đè lâu 1 ảnh để chọn nhiều -->
              <div class="bar-wrap">
                <div class="bar glass" role="toolbar">
                  <span class="group">
                    <button type="button" class="tool" [disabled]="allTicked()" (click)="tickAll(true)"><span [innerHTML]="g().selectAllLabel | rich"></span></button>
                    <ng-container [ngTemplateOutlet]="dl" />
                  </span>
                  <span class="status">
                    <span class="count"><span><strong>{{ ticked().size }}</strong>&nbsp;<span [innerHTML]="g().selectedLabel | rich"></span></span></span>
                    <button type="button" class="tool" (click)="clearAll()"><span [innerHTML]="g().resetLabel | rich"></span></button>
                  </span>
                </div>
              </div>
            }

            <!-- dưới thanh công cụ: tên thư mục đang vào + nút Quay lại kế bên (trái), hướng dẫn chọn ảnh (phải) -->
            <!-- dưới thanh công cụ: tên thư mục đang vào + Quay lại kế bên; số ảnh / video ngay dưới -->
            <div class="folder-block">
              @if (trail().length) {
                <div class="folder-line">
                  <span class="folder-now">{{ trail()[trail().length - 1].name }}</span>
                  <button type="button" class="tool" (click)="go(path().slice(0, -1))">‹ <span [innerHTML]="g().upLabel | rich"></span></button>
                </div>
              }
              @if (items().length) {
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
              }
            </div>

            @if (children().length) {
              <div class="folders">
                @for (f of children(); track f.id) {
                  <button type="button" class="folder glass" (click)="openChild(f.id)">
                    <span class="folder-name">{{ f.name }}</span>
                    <span class="folder-go" aria-hidden="true">›</span>
                  </button>
                }
              </div>
            }

            @if (listState() === 'loading') {
              <!-- khung ảnh mờ trong lúc tải danh sách ảnh -->
              <div class="skeleton" aria-busy="true">
                <span class="sr-only"><span [innerHTML]="g().loading | rich"></span></span>
                @for (w of skeletonRows; track $index) {
                  <div class="sk-row">
                    @for (x of w; track $index) {
                      <span class="sk" [style.flex-grow]="x"></span>
                    }
                  </div>
                }
              </div>
            } @else if (listState() === 'error') {
              <div class="state glass">
                <p class="message"><span [innerHTML]="g().driveError | rich"></span></p>
                <button type="button" class="tool" (click)="retry()"><span [innerHTML]="g().retryLabel | rich"></span></button>
              </div>
            } @else if (!items().length && !children().length) {
              <div class="state glass">
                <p class="message"><span [innerHTML]="g().emptyFolder | rich"></span></p>
              </div>
            } @else if (items().length) {
              <!-- Ảnh đủ tỉ lệ, xếp theo tên từ trái sang phải, mỗi hàng phủ kín chiều ngang (như ứng dụng xem ảnh) -->
              <div class="jgrid" #jgrid role="listbox" aria-multiselectable="true">
                @for (row of rows(); track $index) {
                  <div class="jrow" [style.height.px]="row.h">
                    @for (c of row.cells; track c.item.id) {
                      @let item = c.item;
                      @let sel = selected().has(item.id);
                      @let tick = ticked().has(item.id);
                      <div class="tile" [attr.data-i]="c.index" [style.width.px]="c.w" [class.selected]="sel" [class.ticked]="tick" [class.active]="active() === item.id" [class.video]="item.kind === 'video'">
                        <button
                          type="button"
                          class="hit"
                          role="option"
                          [attr.aria-selected]="sel"
                          [attr.title]="item.name"
                          (click)="tileClick(c.index, $event)"
                          (keydown.enter)="$event.preventDefault(); open(item)"
                        >
                          <img
                            [src]="thumb(item, row.h > 300 ? 1200 : 800)"
                            [alt]="item.name"
                            loading="lazy"
                            decoding="async"
                            draggable="false"
                            (load)="measure(item.id, $event)"
                          />
                          @if (item.kind === 'video') {
                            <span class="play" aria-hidden="true"><span class="ico ico-play"></span></span>
                          }
                          <span class="cap">{{ item.name }}</span>
                        </button>
                        @if (flags().has(item.id)) {
                          <!-- đã gắn cờ: bấm để gỡ; rê chuột lên cờ thì cờ sáng lên -->
                          <button type="button" class="flag-mark on" [attr.title]="g().removeFlagLabel | plain" [attr.aria-label]="g().removeFlagLabel | plain" [attr.data-flag]="item.id" (click)="$event.stopPropagation(); removeFlags([item.id])">
                            <span class="f">
                              @if (g().flagIcon) {
                                <img [src]="g().flagIcon" alt="" width="18" height="18" />
                              } @else {
                                ⚑
                              }
                            </span>
                          </button>
                        } @else if (!touchUi()) {
                          <!-- chưa gắn cờ (máy tính): rê chuột lên ảnh hiện cờ mờ, bấm để gắn cờ ngay ảnh này.
                               Cảm ứng: chỉ gắn cờ trong ảnh phóng to. -->
                          <button type="button" class="flag-mark ghost" [attr.title]="g().flagLabel | plain" [attr.aria-label]="g().flagLabel | plain" (click)="$event.stopPropagation(); flagOne(item)">
                            <span class="f">
                              @if (g().flagIcon) {
                                <img [src]="g().flagIcon" alt="" width="18" height="18" />
                              } @else {
                                ⚑
                              }
                            </span>
                          </button>
                        }
                        <label class="tick" (click)="$event.stopPropagation()">
                          <input type="checkbox" [checked]="tick" (change)="tickChange(item, $event)" [attr.aria-label]="item.name" />
                        </label>
                      </div>
                    }
                  </div>
                }
              </div>
            }
            }
            </div>

            @if (notice()) {
              <div class="toast glass" role="status">{{ notice() }}</div>
            }
          } @else {
            <div class="entry">
              <div class="entry-card glass">
                <h1 class="entry-title"><span [innerHTML]="g().title | rich"></span></h1>
                @if (st.status === 'notfound') {
                  <p class="message"><span [innerHTML]="g().notFound | rich"></span></p>
                } @else if (st.status === 'error') {
                  <p class="message"><span [innerHTML]="g().driveError | rich"></span></p>
                } @else {
                  <p class="message"><span [innerHTML]="g().loading | rich"></span></p>
                }
                @if (st.status === 'notfound' || st.status === 'error') {
                  <button type="button" class="btn btn-outline" (click)="otherCode()"><span [innerHTML]="g().backLabel | rich"></span></button>
                }
              </div>
            </div>
          }
        </div>
      } @else {
        <div class="container entry">
          <form class="entry-card glass" appReveal="scale" (ngSubmit)="submit()">
            <h1 class="entry-title"><span [innerHTML]="g().title | rich"></span></h1>
            @if (g().intro) {
              <p class="intro"><span [innerHTML]="g().intro | rich"></span></p>
            }
            <label class="entry-label" for="gallery-code"><span [innerHTML]="g().codeLabel | rich"></span></label>
            <div class="entry-row">
              <input
                id="gallery-code"
                name="code"
                [(ngModel)]="value"
                (ngModelChange)="error.set(false); entryError.set('')"
                [placeholder]="g().codePlaceholder | plain"
                autocomplete="off"
                autocapitalize="characters"
                enterkeyhint="go"
                spellcheck="false"
                maxlength="64"
              />
              <button class="btn btn-primary" type="submit" [disabled]="checking()"><span [innerHTML]="g().submitLabel | rich"></span></button>
            </div>
            <!-- kiểm tra mã ngay trong thẻ này (không có thẻ "đang tải" riêng): đúng mã → vào thẳng kho ảnh -->
            @if (checking()) {
              <p class="message" role="status"><span [innerHTML]="g().loading | rich"></span></p>
            } @else if (entryError() === 'notfound') {
              <p class="error" role="alert"><span [innerHTML]="g().notFound | rich"></span></p>
            } @else if (entryError() === 'error') {
              <p class="error" role="alert"><span [innerHTML]="g().driveError | rich"></span></p>
            } @else if (error() && g().emptyError) {
              <p class="error" role="alert"><span [innerHTML]="g().emptyError | rich"></span></p>
            }
          </form>
        </div>
      }
    </section>

    @if (ios(); as s) {
      <!-- iPhone / iPad: chuẩn bị file rồi mở bảng Chia sẻ của máy (nổi trên cả ảnh phóng to) -->
      <div class="ios-save glass dense" role="status" (click)="$event.stopPropagation()">
        @if (s.failed) {
          <p>{{ iosText(g().iosFailedLabel, s) }}</p>
          <button type="button" class="tool" (click)="iosRetry()"><span [innerHTML]="g().iosRetryLabel | rich"></span></button>
        } @else if (s.files) {
          <p>{{ iosText(g().iosReadyLabel, s) }}</p>
          <button type="button" class="tool" (click)="iosShare()"><span [innerHTML]="g().iosSaveLabel | rich"></span></button>
        } @else {
          <p>{{ iosText(g().iosPreparingLabel, s) }}</p>
        }
        <button type="button" class="tool" (click)="iosCancel()"><span [innerHTML]="g().cancelLabel | rich"></span></button>
      </div>
    }

    @if (viewer() !== null) {
      @let img = viewItems()[viewer() ?? 0];
      <!-- Ảnh phóng to: chuyển ảnh bằng nút ‹ › (cảm ứng: vuốt trái / phải nữa, ảnh đi theo tay như Dự án).
           Máy tính: kính lúp, bấm đúp 150%, lăn chuột phóng to / thu nhỏ (không cuộn trang).
           Cảm ứng: KHÔNG phóng to (giống ảnh phóng to ở Dự án); nút ‹ › giữa 2 mép như Dự án; thanh trên nền đặc, icon sáng rõ. -->
      <div class="lightbox" [class.touch]="touchUi()" appZoom zoomTarget=".lb-zoom" [zoomKey]="viewer()" [zoomTouch]="!touchUi()" (click)="closeViewer()"
        (touchstart)="swipeStart($event)" (touchmove)="swipeMove($event)" (touchend)="swipeEnd($event)" (touchcancel)="swipeEnd($event)">
        <div class="lb-top" (click)="$event.stopPropagation()">
          <span class="lb-title">
            <strong>{{ (viewer() ?? 0) + 1 }}/{{ viewItems().length }}</strong>
            @if (img) {
              <span class="lb-name">{{ img.name }}</span>
            }
          </span>
          @if (img) {
            <span class="lb-actions">
              <ng-container [ngTemplateOutlet]="flagBtn" [ngTemplateOutletContext]="{ $implicit: img }" />
              <button type="button" class="tool lb-icon" (click)="downloadOne(img)" [attr.title]="g().downloadLabel | plain" [attr.aria-label]="g().downloadLabel | plain">
                <span class="dl-icon" aria-hidden="true"></span>
              </button>
              <button type="button" class="round lb-close ico-btn" (click)="closeViewer()" [attr.aria-label]="g().closeLabel | plain"><span class="ico ico-close" aria-hidden="true"></span></button>
            </span>
          }
        </div>
        @if (viewItems().length > 1) {
          <button type="button" class="round lb-nav prev ico-btn" (click)="step(-1, $event)" aria-label="Ảnh trước"><span class="ico ico-prev" aria-hidden="true"></span></button>
          <button type="button" class="round lb-nav next ico-btn" (click)="step(1, $event)" aria-label="Ảnh sau"><span class="ico ico-next" aria-hidden="true"></span></button>
        }
        <!-- mỗi ảnh 1 khung MỚI (track theo mã ảnh): hiện ngay ảnh nhỏ đã có trong lưới, ảnh nét tải xong thì hiện đè lên.
             (Đổi src của cùng 1 thẻ ảnh thì trình duyệt giữ ảnh cũ tới khi ảnh mới tải xong → bấm nhanh trông như không đổi ảnh.) -->
        @for (cur of img ? [img] : []; track cur.id) {
          <div class="lb-frame" [style.--r]="ratioOf(cur.id, cur.w, cur.h)" (click)="$event.stopPropagation()">
            <div class="lb-zoom">
              <img class="lo" [src]="thumb(cur, 800)" alt="" draggable="false" />
              <img class="hi" [class.ready]="hiReady() === cur.id" [src]="big(cur)" [alt]="cur.name" draggable="false" (load)="hiReady.set(cur.id)" />
            </div>
            @if (cur.kind === 'video') {
              <!-- điện thoại: video chỉ xem ảnh bìa; bấm tam giác → chỉ hiện THÔNG BÁO "Tải về để xem" (không nút, tự ẩn sau 2.5 giây;
                   tải bằng icon tải về ở thanh trên) -->
              @if (videoAsk() === cur.id) {
                <div class="lb-video-ask" role="status"><span [innerHTML]="g().videoDownloadLabel | rich"></span></div>
              } @else {
                <button type="button" class="lb-play" (click)="askVideo(cur.id)" [attr.aria-label]="g().playLabel | plain"><span class="ico ico-play" aria-hidden="true"></span></button>
              }
            }
          </div>
        }
      </div>
    }

    <!-- nút cờ chỉ có icon: chưa gắn = cờ trắng mờ, đã gắn = cờ tím -->
    <ng-template #flagBtn let-f>
      <button
        type="button"
        class="tool lb-icon lb-flag"
        [class.on]="flags().has(f.id)"
        (click)="toggleFlag(f)"
        [attr.title]="(flags().has(f.id) ? g().removeFlagLabel : g().flagLabel) | plain"
        [attr.aria-label]="(flags().has(f.id) ? g().removeFlagLabel : g().flagLabel) | plain"
        [attr.aria-pressed]="flags().has(f.id)"
      >
        @if (g().flagIcon) {
          <img [src]="g().flagIcon" alt="" width="22" height="22" />
        } @else {
          ⚑
        }
      </button>
    </ng-template>

    @if (noteFor(); as nf) {
      <!-- tab Gắn cờ: bấm ảnh → ảnh to (phóng to được) + ghi chú + nút gỡ cờ -->
      <div class="note-wrap" (click)="closeNote()">
        <div class="note-dialog glass" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="note-photo" appZoom zoomTarget=".note-zoom" [zoomKey]="nf.id">
            <div class="note-zoom">
              <app-img [src]="driveThumb(nf.id, 1600)" [alt]="nf.name" fit="natural" />
            </div>
          </div>
          <div class="note-side">
            <span class="note-head">
              <strong class="note-name">{{ nf.name }}</strong>
              <button
                type="button"
                class="tool lb-icon lb-flag on"
                (click)="unflagFromNote(nf)"
                [attr.title]="g().removeFlagLabel | plain"
                [attr.aria-label]="g().removeFlagLabel | plain"
              >
                @if (g().flagIcon) {
                  <img [src]="g().flagIcon" alt="" width="22" height="22" />
                } @else {
                  ⚑
                }
              </button>
            </span>
            <label class="note-field">
              <textarea
                #noteBox
                [maxLength]="noteMax"
                [value]="noteDraft()"
                [placeholder]="g().notePlaceholder | plain"
                (input)="noteDraft.set(noteBox.value)"
              ></textarea>
              <span class="note-count">{{ pad2(noteDraft().length) }}/{{ noteMax }}</span>
            </label>
            <span class="note-actions">
              <button type="button" class="tool" (click)="closeNote()"><span [innerHTML]="g().cancelLabel | rich"></span></button>
              <button type="button" class="tool save" (click)="saveNote()"><span [innerHTML]="g().saveNoteLabel | rich"></span></button>
            </span>
          </div>
        </div>
      </div>
    }

    @if (playing(); as v) {
      <app-video-player [src]="fileUrl(v)" [fallback]="playingPreview()" [flagged]="flags().has(v.id)" (flag)="toggleFlag(v)" [title]="v.name" [labels]="g()" (close)="playing.set(null)" (download)="downloadOne(v)" />
    }

    <!-- Hướng dẫn lần đầu: màn hình tối lại, chỗ cần bấm sáng lên; bấm chỗ khác thì tắt -->
    @if (hintView(); as h) {
      <app-gallery-hint [selector]="h.sel" [all]="h.all" [lines]="h.lines" (closed)="hintDone(h.kind)" />
    }

    <!-- cuộn khuất tab Ảnh / Gắn cờ → nút » hướng lên để về đầu trang, giữa đáy màn hình (thanh công cụ đang hiện thì nằm ngay trên thanh).
         Máy tính: chỉ là dấu » phát sáng (không vòng tròn), cứ 3 giây nhún lên xuống nhẹ. -->
    @if (showTop() && viewer() === null && !noteFor() && !playing()) {
      <button #toTopBtn type="button" class="to-top" [class.pc]="!touchUi()" [class.raised]="barShown()" (click)="toTop()" [attr.aria-label]="g().toTopLabel | plain" [attr.title]="g().toTopLabel | plain">
        <span aria-hidden="true">»</span>
      </button>
    }

  `,
  styles: `
    /* chừa chỗ cho header cố định (72px) và đủ cao để chân trang không nhảy lên giữa màn hình */
    .page { padding-top: calc(72px + 40px); min-height: 80vh; min-height: 80svh; }
    /* trang là 1 lớp xếp chồng riêng (.arc-top isolation) → phải nằm TRÊN chân trang, không thì chân trang (đứng sau trong trang)
       che mất thanh công cụ cố định ở đáy khi cuộn tới cuối (bấm không được) */
    .page { z-index: 2; }
    /* máy tính: ẩn cho tới khi hiệu ứng xuất hiện đặt xong trạng thái ban đầu (lớp do JS gắn, có hẹn giờ gỡ phòng lỗi) */
    :host(.fx-wait) .page { opacity: 0; }
    .narrow { max-width: 620px; }
    /* kho ảnh rộng gần hết màn hình, lề co theo độ rộng cửa sổ */
    .container.wide { max-width: none; padding-inline: clamp(16px, 3vw, 56px); }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

    /* Trang nhập mã / sai mã: thẻ kính giữa màn hình */
    .entry { display: grid; place-items: center; min-height: calc(80svh - 112px); }
    .entry-card { width: min(520px, 100%); display: grid; gap: 16px; padding: 40px; }
    .entry-card .btn { justify-self: start; }
    .entry-title { margin: 0 0 4px; font-family: var(--font-display); font-size: clamp(1.3rem, 3vw, 1.75rem); font-weight: 400; letter-spacing: 0.06em; text-transform: uppercase; }
    .entry-card .intro { margin: -6px 0 6px; }
    .entry-label { font-size: 0.75rem; }
    .entry-row { display: flex; gap: 10px 18px; align-items: center; flex-wrap: wrap; }
    .entry-row input { flex: 1; min-width: 200px; }

    /* Khung thông báo (lỗi / trống) */
    .state { display: grid; justify-items: start; gap: 12px; padding: 24px 26px; margin: 8px 0 24px; }

    /* Khung ảnh mờ khi đang tải */
    .skeleton { display: grid; gap: 10px; }
    .sk-row { display: flex; gap: 10px; height: 200px; }
    .sk { flex-basis: 0; border-radius: 12px; background: var(--cell-ticked); }
    /* tên khách bên trái, nút "Nhập mã khác" bên phải cùng hàng */
    .title-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px 24px; flex-wrap: wrap; margin-bottom: 12px; }
    .title-row .section-title { margin: 0; min-width: 0; overflow-wrap: anywhere; }
    .title-actions { flex: none; display: flex; align-items: center; gap: 8px 24px; flex-wrap: wrap; margin-top: 0.6em; }
    .intro { color: var(--muted); margin-top: -16px; }
    .title-text { display: grid; gap: 4px; min-width: 0; }
    .box { display: grid; gap: 20px; margin-top: 32px; padding: 32px; }
    .message { margin: 0; color: var(--muted); font-size: 1.05rem; }
    .box .btn { justify-self: start; }
    label {
      display: grid;
      gap: 8px;
      font-size: 0.75rem;
      font-weight: 500;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--label);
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
    textarea:focus { outline: none; border-color: var(--primary); box-shadow: 0 0 0 4px var(--primary-soft); }
    .error { margin: -8px 0 0; color: var(--danger); font-size: 0.9rem; }

    /* tab Ảnh / Gắn cờ: nhóm viên giống thanh menu — tab đang xem là viên trắng, chữ tối */
    /* tab Ảnh / Gắn cờ: chỉ chữ (không viên nang); tab đang xem = chữ sáng nhấp nháy + gạch dưới */
    .vtabs { display: inline-flex; gap: 4px; margin: 4px 0 10px; }
    .vtab {
      --pad-x: 22px;
      position: relative;
      padding: 9px var(--pad-x);
      border: 0;
      border-radius: 8px;
      background: none;
      color: var(--muted);
      font: inherit;
      font-size: 0.9rem;
      font-weight: 500;
      cursor: pointer;
      transition: color var(--ease-ui), background-color var(--ease-ui);
    }
    .vtab:hover { color: var(--text); }
    .vtab.active { color: var(--text); text-shadow: var(--neon); }
    .vtab.active::after { content: ''; position: absolute; left: var(--pad-x); right: var(--pad-x); bottom: 2px; height: 1px; background: var(--toggle-line); box-shadow: var(--toggle-line-glow); }
    .folder-block { display: grid; gap: 6px; margin: 2px 0 20px; }
    .folder-line { display: flex; align-items: center; gap: 6px 20px; flex-wrap: wrap; }
    /* tên thư mục đang vào: chữ lớn, IN HOA */
    .folder-now { color: var(--text); font-family: var(--font-display); font-weight: 400; font-size: clamp(1.1rem, 2.2vw, 1.5rem); letter-spacing: 0.08em; text-transform: uppercase; overflow-wrap: anywhere; }
    .folders { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; margin: 4px 0 28px; }
    .folder {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 64px;
      padding: 16px 20px;
      text-align: left;
      color: var(--text);
      font: inherit;
      cursor: pointer;
      border-radius: 20px;
      transition: border-color var(--ease-ui), background-color var(--ease-ui);
    }
    .folder:hover { border-color: var(--border-ghost); background: rgba(255, 255, 255, 0.07); }
    .folder-go { color: var(--muted); font-size: 1.4rem; line-height: 1; transition: color 0.15s; }
    .folder:hover .folder-go { color: var(--text); }
    /* tên thư mục luôn IN HOA */
    .folder-name { font-weight: 500; font-size: 0.95rem; overflow-wrap: anywhere; text-transform: uppercase; letter-spacing: 0.04em; }



    /* Lưới ảnh đủ tỉ lệ: mỗi hàng là 1 dải ngang, chiều rộng từng ảnh tính sẵn (shared/justify.ts) */
    .jgrid { display: grid; gap: 10px; user-select: none; -webkit-user-select: none; }
    .jrow { display: flex; gap: 10px; overflow: hidden; }
    /* Ô ảnh kiểu Lightroom: ảnh nằm trong 1 ô nền, nền sáng dần theo trạng thái
       - chưa chọn, chưa tick: nền tối nhất
       - đã tick: nền sáng hơn + ô tick + viền tím quanh ảnh
       - đang chọn: nền sáng hơn nữa (không viền nếu chưa tick)
       - ảnh bấm cuối cùng: nền sáng nhất */
    .tile { position: relative; flex: none; height: 100%; border-radius: 10px; background: var(--cell); transition: background-color 0.12s; }
    .tile:hover { background: var(--cell-ticked); }
    .tile.ticked { background: var(--cell-ticked); }
    .tile.selected { background: var(--cell-selected); }
    .tile.active { background: var(--cell-active); }
    .hit {
      display: block;
      width: 100%;
      height: 100%;
      position: relative;
      display: flex;
      flex-direction: column;
      padding: 12px 12px 0;
      border: 0;
      border-radius: 10px;
      background: none;
      font: inherit;
      cursor: pointer;
      -webkit-touch-callout: none;
    }
    .hit img { display: block; width: 100%; flex: 1; min-height: 0; object-fit: cover; border-radius: 5px; background: var(--surface); }
    /* tên ảnh dưới ảnh, trong ô nền (cao 34px = 46 - 12 trong justify) */
    .cap {
      flex: none;
      height: 34px;
      line-height: 34px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      text-align: center;
      color: var(--muted);
      font-size: 0.78rem;
    }
    .tile.selected .cap,
    .tile.ticked .cap { color: var(--action); }
    .tile.active .cap { color: var(--text); font-weight: 600; }
    .tile.ticked .hit img { outline: 3px solid var(--primary); outline-offset: 0; box-shadow: var(--glow); }
    .hit:focus-visible { outline: 2px solid var(--primary-light); outline-offset: 2px; }
    .play {
      position: absolute;
      left: 50%;
      top: calc(50% - 11px);
      width: 52px;
      height: 52px;
      margin: -26px 0 0 -26px;
      display: grid;
      place-items: center;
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
      top: 18px;
      right: 18px;
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      padding: 0;
      border: 1px solid transparent;
      border-radius: 9px;
      background: var(--overlay);
      color: var(--primary-light);
      font: inherit;
      font-size: 1.2rem;
      text-shadow: var(--text-glow);
      cursor: pointer;
      transition: border-color 0.15s;
    }
    .flag-mark img { width: 18px; height: 18px; display: block; }
    /* đã gắn: rê chuột lên cờ chỉ sáng lên (bấm để gỡ) */
    .flag-mark.on { transition: border-color 0.15s, color 0.15s, text-shadow 0.15s, filter 0.15s; }
    .flag-mark.on:hover,
    .flag-mark.on:focus-visible { color: var(--text); filter: brightness(1.35); }
    .flag-mark:hover,
    .flag-mark:focus-visible { border-color: var(--border-strong); }
    /* chưa gắn: cờ mờ, chỉ hiện khi rê chuột lên ảnh; rê lên cờ thì rõ hơn */
    .flag-mark.ghost { opacity: 0; color: var(--text); text-shadow: none; transition: opacity 0.15s, border-color 0.15s; }
    .tile:hover .flag-mark.ghost,
    .flag-mark.ghost:focus-visible { opacity: 0.45; }
    .tile .flag-mark.ghost:hover { opacity: 1; color: var(--primary-light); text-shadow: var(--text-glow); }
    @media (hover: none) {
      .flag-mark.ghost { display: none; }
    }
    /* ô tick góc dưới trái: hiện khi rê chuột, luôn hiện khi đã tick (điện thoại: luôn hiện) */
    .tick {
      position: absolute;
      left: 18px;
      bottom: 40px;
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      border-radius: 9px;
      background: var(--overlay);
      opacity: 0;
      cursor: pointer;
      transition: opacity 0.15s;
    }
    .tick input { width: 20px; height: 20px; margin: 0; accent-color: var(--primary); cursor: pointer; }
    .tile:hover .tick,
    .tile.ticked .tick,
    .tick:focus-within { opacity: 1; }
    @media (hover: none) {
      .tick { opacity: 0.85; }
    }

    /* Thanh công cụ: dưới tên khách, luôn hiện, dính SÁT dưới thanh menu (72px) khi cuộn.
       Lớp bọc có nền để ảnh cuộn bên dưới không lộ ra giữa menu và thanh công cụ. */
    /* dính ngay dưới thanh menu nổi (12px + 56px + 12px) */
    /* Thanh công cụ: cố định ở ĐÁY màn hình (máy tính + điện thoại), chỉ hiện khi đã chọn ảnh */
    .bar-wrap {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 800;
      padding: 12px clamp(16px, 3vw, 56px) calc(14px + env(safe-area-inset-bottom));
      background: linear-gradient(to top, var(--bg) 55%, transparent);
    }
    .bar { max-width: 1100px; margin: 0 auto; }
    .page:has(.bar-wrap) { padding-bottom: 110px; }
    .bar {
      min-height: 64px;
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px 18px;
      padding: 10px 26px;
      border-radius: var(--radius);
      background: var(--nav-bg-solid);
    }
    /* nút công cụ: chữ cùng 1 màu, không gạch chân; chưa dùng được thì xám; rê chuột thì sáng lên */
    .tool {
      padding: 8px 2px;
      border: 0;
      background: none;
      color: var(--action);
      font: inherit;
      font-size: 0.95rem;
      font-weight: 500;
      cursor: pointer;
      transition: color var(--ease-ui);
    }
    .tool:hover:not(:disabled) { color: var(--text); }
    .tool:disabled { color: var(--faint); cursor: default; }
    .vsep { width: 1px; height: 18px; background: var(--border-ghost); }
    .count { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 16px; color: var(--muted); font-size: 0.98rem; }
    .toast {
      position: fixed;
      left: 50%;
      bottom: 24px;
      z-index: 1102;
      transform: translateX(-50%);
      max-width: calc(100vw - 32px);
      padding: 10px 20px;
      border-radius: 999px;
      color: var(--text);
      font-size: 0.9rem;
      background: var(--nav-bg-solid);
    }
    .count strong { color: var(--text); }
    .ios-save { position: fixed; left: 12px; right: 12px; bottom: calc(92px + env(safe-area-inset-bottom)); z-index: 1101; max-width: 440px; margin: 0 auto; border-radius: 20px; padding: 14px 18px; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 18px; color: var(--text); font-size: 0.95rem; }
    .ios-save p { flex: 1 1 100%; margin: 0; }
    .group { display: flex; align-items: center; gap: 4px 16px; flex-wrap: wrap; }
    .status { margin-left: auto; display: flex; align-items: center; gap: 6px 18px; flex-wrap: wrap; }
    .tool .n { margin-left: 5px; color: var(--primary-light); font-weight: 800; }
    .progress { color: var(--primary-light); font-size: 0.9rem; font-variant-numeric: tabular-nums; }
    /* số ảnh đã gắn cờ: chữ tím, không có vòng tròn */
    .flag-count { margin-left: 6px; color: var(--primary-light); font-weight: 800; }
    .flag-head { display: flex; align-items: center; justify-content: space-between; gap: 8px 20px; flex-wrap: wrap; min-height: 40px; margin: 6px 0 16px; }

    .lightbox {
      --lb-pad-y: 56px;
      --lb-pad-x: 72px;
      --lb-pad-b: 56px;
      position: fixed;
      inset: 0;
      z-index: 1100;
      display: grid;
      grid-template: minmax(0, 1fr) / minmax(0, 1fr);
      place-items: center;
      padding: var(--lb-pad-y) var(--lb-pad-x) var(--lb-pad-b);
      overflow: hidden;
      overscroll-behavior: contain;
      background: var(--overlay);
      backdrop-filter: blur(6px);
    }
    /* khung đúng tỉ lệ ảnh, vừa màn hình; ảnh nhỏ (đã có trong lưới) nằm dưới, ảnh nét hiện đè lên khi tải xong */
    .lb-frame {
      position: relative;
      width: min(100%, calc((100svh - var(--lb-pad-y) - var(--lb-pad-b)) * var(--r, 1.5)));
      aspect-ratio: var(--r, 1.5);
    }
    .lb-zoom { position: absolute; inset: 0; cursor: zoom-in; }
    .lb-zoom img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; border-radius: 8px; user-select: none; -webkit-user-drag: none; }
    .lb-zoom .hi { opacity: 0; transition: opacity 0.2s; }
    .lb-zoom .hi.ready { opacity: 1; }
    /* video trong ảnh phóng to (điện thoại): tam giác giữa ảnh bìa → bấm thì hiện "Tải về để xem" */
    .lb-play {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 64px;
      height: 64px;
      margin: -32px 0 0 -32px;
      display: grid;
      place-items: center;
      padding: 0;
      border: 1px solid var(--border-strong);
      border-radius: 50%;
      background: var(--overlay);
      color: var(--text);
      font: inherit;
      font-size: 1.5rem;
      cursor: pointer;
    }
    /* thông báo "Tải về để xem" (chỉ chữ, không nút) */
    .lb-video-ask {
      position: absolute;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
      padding: 12px 22px;
      border-radius: 999px;
      background: var(--nav-bg-solid);
      color: var(--text);
      font-size: 0.95rem;
      white-space: nowrap;
      pointer-events: none;
    }
    /* đã phóng to: ảnh tràn ra ngoài khung, thanh trên + nút chuyển ảnh vẫn nằm trên cùng */
    .lightbox .lb-top,
    .lightbox .lb-nav { z-index: 2; }
    .lb-top {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px 24px;
      padding: 10px 14px 10px 22px;
      background: linear-gradient(to bottom, var(--overlay), transparent);
    }
    .lb-title { display: flex; align-items: baseline; gap: 12px; min-width: 0; color: var(--muted); font-size: 1rem; }
    .lb-title strong { color: var(--text); font-variant-numeric: tabular-nums; }
    .lb-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .lb-actions { display: flex; align-items: center; gap: 28px; flex: none; }
    .lb-actions .tool { font-size: 1.1rem; }
    /* nút chỉ có icon (cờ, tải về) */
    .lb-icon { display: inline-grid; place-items: center; min-width: 40px; height: 40px; padding: 0; font-size: 1.35rem; line-height: 1; }
    .lb-icon img { width: 22px; height: 22px; display: block; }
    .lb-flag { color: var(--action); opacity: 0.75; }
    .lb-flag:hover { opacity: 1; }
    .lb-flag.on { color: var(--primary-light); text-shadow: var(--text-glow); opacity: 1; }
    /* ---- Cảm ứng: ảnh phóng to giống Dự án ----
       nút ‹ › tròn trong suốt giữa 2 mép (không còn ở đáy); thanh trên nền đặc + viền, chữ / icon trắng rõ (không chìm vào ảnh) */
    .lightbox.touch { --lb-pad-x: 8px; --lb-pad-b: var(--lb-pad-y); }
    .lightbox.touch .lb-nav {
      top: 50%;
      bottom: auto;
      margin: -25px 0 0;
      width: 50px;
      height: 50px;
      font-size: 1.8rem;
      line-height: 1;
      border-color: var(--border);
      background: var(--grid-line);
    }
    .lightbox.touch .lb-nav.prev { left: 8px; }
    .lightbox.touch .lb-nav.next { right: 8px; }
    .lightbox.touch .lb-top { background: var(--nav-bg-solid); border-bottom: 1px solid var(--border); }
    .lightbox.touch .lb-title { color: var(--text); }
    .lightbox.touch .lb-icon { color: var(--text); }
    .lightbox.touch .lb-flag { opacity: 1; }
    .lightbox.touch .lb-flag.on { color: var(--primary-light); }
    /* icon tải về: ảnh public/icons/download.png tô màu theo màu chữ (CSS mask) */
    .dl-icon {
      display: inline-block;
      width: 22px;
      height: 22px;
      vertical-align: middle;
      background: currentColor;
      -webkit-mask: url('/icons/download.png') center / contain no-repeat;
      mask: url('/icons/download.png') center / contain no-repeat;
    }
    .icon-tool { display: inline-flex; align-items: center; gap: 2px; }

    /* nút » hướng lên: về đầu trang */
    .to-top {
      position: fixed;
      left: 24px;
      bottom: 24px;
      z-index: 850;
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      padding: 0;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--nav-bg-solid);
      color: var(--text);
      font: inherit;
      font-size: 1.35rem;
      line-height: 1;
      cursor: pointer;
      transition: border-color var(--ease-ui), color var(--ease-ui);
    }
    /* dấu » xoay lên; glyph của font Inter nằm lệch phải ~0.05em sau khi xoay → kéo về đúng tâm (đã đo bằng Chrome) */
    .to-top span { display: block; line-height: 1; transform: rotate(-90deg) translateY(-0.045em); }
    .to-top:hover { border-color: var(--border-strong); }
    .to-top.raised { bottom: calc(96px + env(safe-area-inset-bottom)); }
    /* máy tính: giữa đáy, không vòng tròn, chỉ là dấu » to phát sáng tím (nổi hơn) */
    .to-top.pc {
      left: 50%;
      width: 56px;
      height: 48px;
      margin-left: -28px;
      border: 0;
      background: none;
      font-size: 2.1rem;
      text-shadow: var(--neon-strong);
    }
    .to-top.pc:hover { color: var(--halo-core); }
    .lb-actions .round { position: static; }
    .round {
      position: absolute;
      width: 52px;
      height: 52px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--nav-bg-solid);
      color: var(--text);
      font-size: 1.3rem;
      cursor: pointer;
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    .round:hover { border-color: var(--border-ghost); background: rgba(255, 255, 255, 0.1); }
    .lb-nav { top: 50%; margin-top: -26px; }
    .lb-nav.prev { left: 14px; }
    .lb-nav.next { right: 14px; }

    /* "Thư mục" ảnh đã gắn cờ: ô là 1 nút (bấm = mở to + ghi chú + gỡ cờ); tên ảnh DƯỚI ảnh, ngoài vùng ảnh */
    .fcell { flex: none; min-width: 0; display: flex; flex-direction: column; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; -webkit-touch-callout: none; }
    .fphoto { position: relative; display: block; flex: none; border-radius: 10px; overflow: hidden; background: var(--surface); transition: filter 0.15s; }
    .fphoto img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .fcell:hover .fphoto { filter: brightness(1.12); }
    .fcell:focus-visible { outline: 2px solid var(--primary-light); outline-offset: 3px; border-radius: 10px; }
    .fname { flex: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); font-size: 0.8rem; text-align: center; }
    .fcell:hover .fname { color: var(--text); }
    /* đám mây ghi chú: chỉ hiện khi ảnh đã có ghi chú */
    .note-mark { position: absolute; top: 8px; left: 8px; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 8px; background: var(--overlay); pointer-events: none; }
    .note-mark img { width: 18px; height: 18px; display: block; }
    .bubble {
      position: relative;
      width: 18px;
      height: 13px;
      margin-top: -3px;
      border: 2px solid var(--primary-light);
      border-radius: 6px;
      background: var(--primary-light);
    }
    .bubble::after {
      content: '';
      position: absolute;
      left: 3px;
      bottom: -6px;
      border-style: solid;
      border-width: 5px 5px 0 0;
      border-color: var(--primary-light) transparent transparent transparent;
    }

    /* cửa sổ ghi chú */
    .note-wrap {
      position: fixed;
      inset: 0;
      z-index: 1120;
      display: grid;
      place-items: center;
      padding: 24px;
      background: var(--overlay);
      backdrop-filter: blur(6px);
    }
    .note-dialog { width: min(1100px, 100%); max-height: calc(100vh - 48px); display: grid; grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr); gap: 20px; padding: 18px; background: var(--nav-bg-solid); }
    .note-photo { display: grid; place-items: center; min-height: 0; border-radius: 12px; overflow: hidden; background: var(--bg); }
    .note-photo app-img { max-width: 100%; --img-w: auto; --img-max-h: calc(100vh - 96px); }
    .note-side { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
    .note-name { overflow-wrap: anywhere; }
    .note-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .note-zoom { max-width: 100%; cursor: zoom-in; }
    .note-field { position: relative; display: flex; flex: 1; text-transform: none; letter-spacing: normal; font-weight: 400; }
    .note-field textarea { flex: 1; width: 100%; min-height: 200px; box-sizing: border-box; font-size: 0.95rem; padding: 12px 14px 30px; resize: none; }
    .note-actions { display: flex; justify-content: flex-end; gap: 22px; }
    .tool.save { color: var(--text); }
    .note-count { position: absolute; right: 12px; bottom: 9px; color: var(--muted); font-size: 0.75rem; font-variant-numeric: tabular-nums; }

    @media (max-width: 720px) {
      .box { padding: 24px 20px; }
      .entry-card { padding: 26px 20px; }
      .entry-row .btn { flex: 1 0 100%; text-align: center; }
      .sk-row { height: 120px; gap: 6px; }
      .skeleton { gap: 6px; }
      /* Thanh công cụ: cố định ở ĐÁY màn hình, 1 hàng vuốt ngang được (dễ bấm bằng ngón cái) */
      .page { padding-bottom: 96px; }
      .bar-wrap { padding: 10px 10px calc(10px + env(safe-area-inset-bottom)); }
      .bar { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; min-height: 52px; padding: 8px 16px; gap: 16px; }
      .bar::-webkit-scrollbar { display: none; }
      .group, .status, .count { flex-wrap: nowrap; white-space: nowrap; }
      .toast { bottom: 92px; }
      .lb-top { padding: 8px 8px 8px 14px; }
      .lb-name { display: none; }
      .lb-actions { gap: 14px; }
      .box .btn { justify-self: stretch; text-align: center; }
      .jgrid { gap: 6px; }
      .jrow { gap: 6px; }
      .folders { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
      .folder-name { font-size: 0.98rem; }
      .hit { padding: 7px 7px 0; }
      .cap { height: 25px; line-height: 25px; font-size: 0.75rem; }
      .tick { left: 10px; bottom: 35px; width: 28px; height: 28px; }
      .flag-mark { top: 10px; right: 10px; }
      .play { width: 40px; height: 40px; margin: -20px 0 0 -20px; font-size: 0.95rem; }
      .bar { padding: 8px 14px; gap: 4px 14px; }
      .actions { gap: 4px 16px; }
      .tool { font-size: 1rem; padding: 8px 0; }
      .vsep { display: none; }
      /* chừa đáy cho 2 nút ‹ › */
      .lightbox { --lb-pad-x: 8px; --lb-pad-b: 80px; }
      .note-wrap { padding: 8px; }
      .note-dialog { grid-template-columns: 1fr; overflow: auto; padding: 12px; }
      .note-photo app-img { --img-max-h: 45vh; }
      .note-field textarea { min-height: 120px; }
      .lb-nav { top: auto; bottom: 14px; margin: 0; }
      .fname { font-size: 0.75rem; }
      /* nút về đầu trang: giữa đáy; thanh công cụ đang hiện thì nằm ngay trên thanh */
      .to-top { left: 50%; bottom: calc(16px + env(safe-area-inset-bottom)); margin-left: -20px; width: 40px; height: 40px; font-size: 1.2rem; }
      .to-top.raised { bottom: calc(84px + env(safe-area-inset-bottom)); }
    }

    /* ---- Cảm ứng (điện thoại / máy tính bảng): chọn ảnh như ứng dụng xem ảnh ----
       bấm = xem ảnh; đè lâu = vào chế độ chọn nhiều (ô tick + thanh công cụ mới hiện); ảnh đã chọn sáng lên + tự tick */
    .touch .tick { display: none; }
    .touch.pick .tick { display: grid; opacity: 1; pointer-events: none; }
    .touch.pick .flag-mark { pointer-events: none; }
    .touch .tile:hover { background: var(--cell); }
    .touch .tile.ticked { background: var(--cell-selected); }
    .touch .bar { flex-wrap: nowrap; min-height: 52px; padding: 8px 18px; gap: 18px; }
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
  private readonly orbit = useOrbitMode();
  /**
   * Hiệu ứng hố đen của trang (hút vào tâm / đi từ sau màn hình ra / máy quay bay vào): ĐÃ TẮT theo yêu cầu —
   * trang dùng giao diện đơn giản, đổi nội dung là đổi ngay (như điện thoại). Code hiệu ứng còn giữ lại, bật lại bằng GALLERY_FX.
   */
  readonly fx = computed(() => GALLERY_FX && this.orbit() && !EDIT_PREVIEW && !prefersReducedMotion());
  private swapping = false;
  /** Máy tính: trang mới dựng thì ẨN từ khung hình đầu cho tới khi hiệu ứng xuất hiện đặt xong trạng thái ban đầu (không nháy). */
  readonly fxWait = signal(this.fx());
  private leaving: Promise<boolean> | null = null;
  /** Chuỗi thay cho mã khách trên địa chỉ /anh-cua-ban/:slug (withComponentInputBinding). Khung xem trước admin: = mã khách. */
  readonly slug = input<string>('');
  /** Thư mục đang mở: ?p=ID1.ID2 (mã thư mục con từng cấp). */
  readonly p = input<string>('');
  /** ?co=1 → đang xem "thư mục" ảnh đã gắn cờ (cùng trang, như vào 1 thư mục nhỏ). */
  readonly co = input<string>('');
  readonly flagView = computed(() => this.co() === '1');
  readonly error = signal(false);
  /** Đang kiểm tra mã ngay trong thẻ nhập mã. */
  readonly checking = signal(false);
  /** Mã sai / lỗi khi kiểm tra trong thẻ nhập mã. */
  readonly entryError = signal<'' | 'notfound' | 'error'>('');
  value = '';

  private readonly fetched = signal<State>({ status: 'idle' });
  /** Khung xem trước trong /admin: tên lấy từ bản nháp đang sửa (ảnh Drive vẫn đọc theo bản đã lưu). */
  readonly state = computed<State>(() => {
    if (!EDIT_PREVIEW) {
      // kho ảnh đã biết trong tab này (vừa kiểm tra mã ở thẻ nhập mã / quay lại từ Home) → hiện NGAY, không qua thẻ "đang tải"
      const f = this.fetched();
      const want = (this.slug() ?? '').trim();
      const known = this.memory.gallery;
      if (f.status !== 'ok' && want && known && known.slug === want) return { status: 'ok', gallery: known };
      return f;
    }
    const want = (this.slug() ?? '').trim().toUpperCase();
    const c = this.data().clients.items.find((x) => x.code.trim().toUpperCase() === want);
    return c ? { status: 'ok', gallery: { slug: c.code, token: '', name: c.name, folder: driveFolderId(c.driveFolder) } } : { status: 'notfound' };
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
  /** Danh sách trong ảnh phóng to: máy tính = chỉ ảnh (video mở trình phát riêng); cảm ứng = cả video (xem ảnh bìa, tải về để xem). */
  readonly viewItems = computed(() => (this.touchUi() ? this.items() : this.images()));
  /** Điện thoại: video đang hiện lời mời `Tải về để xem` (sau khi bấm tam giác). */
  readonly videoAsk = signal<string | null>(null);
  private askTimer: ReturnType<typeof setTimeout> | undefined;
  /** Bấm tam giác của video (điện thoại): hiện thông báo `Tải về để xem` 2.5 giây. */
  askVideo(id: string): void {
    this.videoAsk.set(id);
    clearTimeout(this.askTimer);
    this.askTimer = setTimeout(() => this.videoAsk.set(null), 2500);
  }
  readonly imageCount = computed(() => this.images().length);
  readonly videoCount = computed(() => this.items().length - this.images().length);
  readonly viewer = signal<number | null>(null);
  /** Đang xem ảnh phóng to → tạm dừng vẽ hố đen phía sau. */
  private readonly coverFx = effect((onCleanup) => {
    if (this.viewer() === null) return;
    coverHole(true);
    onCleanup(() => coverHole(false));
  });
  /** Khung ảnh mờ khi đang tải (độ rộng tương đối từng ô). */
  readonly skeletonRows = [[3, 2, 4, 2], [2, 4, 3], [4, 2, 2, 3]];
  readonly playing = signal<DriveImage | null>(null);
  /** Trình phát của Google Drive cho video đang mở (dự phòng khi trình duyệt không đọc được file gốc, vd: .MOV âm thanh PCM). */
  readonly playingPreview = computed<SafeResourceUrl | null>(() => {
    const id = this.playing()?.id ?? '';
    return /^[\w-]{10,}$/.test(id) ? this.sanitizer.bypassSecurityTrustResourceUrl(`https://drive.google.com/file/d/${id}/preview`) : null;
  });

  // ---- Chọn (khung tím) + tick ----
  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly ticked = signal<ReadonlySet<string>>(new Set());
  /** Ảnh bấm cuối cùng (nền sáng nhất). */
  readonly active = signal<string | null>(null);
  private anchor = -1;
  private lastClick = { id: '', at: 0 };
  /** File được tải về / gắn cờ: các file ĐÃ TICK. */
  readonly targets = computed(() => {
    const ids = this.ticked();
    return ids.size ? this.items().filter((f) => ids.has(f.id)) : [];
  });
  readonly allTicked = computed(() => this.items().length > 0 && this.items().every((f) => this.ticked().has(f.id)));

  // ---- Cảm ứng: chọn ảnh như ứng dụng xem ảnh trên điện thoại ----
  /** Màn cảm ứng (ngón tay là con trỏ chính): bấm = xem, đè lâu = chọn nhiều. Tập ảnh chọn = `ticked`. */
  readonly touchUi = signal(typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches);
  /** Đang ở chế độ chọn nhiều (sau khi đè lâu 1 ảnh): ô tick + thanh công cụ hiện. */
  readonly pickMode = signal(false);
  /** Đè lâu bao lâu thì vào chế độ chọn (ms). */
  private readonly HOLD_MS = 450;
  private press: { x: number; y: number; i: number; timer: ReturnType<typeof setTimeout> } | null = null;
  /** Đang đè + vuốt để chọn cả dải: từ ảnh `start` tới ảnh dưới ngón tay, cộng thêm các ảnh đã chọn trước đó (`base`). */
  private drag: { start: number; last: number; base: ReadonlySet<string>; x: number; y: number; raf: number } | null = null;
  /** Vừa đè lâu → bỏ qua cú "bấm" trình duyệt có thể gửi khi nhấc tay. */
  private swallowTap = false;

  // ---- Ảnh phóng to ----
  /** Ảnh nét đã tải xong (hiện đè lên ảnh nhỏ). */
  readonly hiReady = signal('');
  /** Bề ngang ảnh nét theo màn hình (điện thoại không phải tải ảnh 2400px). */
  private readonly bigW = typeof window === 'undefined' ? 2400 : Math.min(2400, Math.ceil((Math.max(innerWidth, innerHeight) * Math.min(devicePixelRatio || 1, 2)) / 200) * 200);

  /** Thanh công cụ đang hiện (ở đáy màn hình). */
  readonly barShown = computed(() => (this.touchUi() ? this.pickMode() : this.selected().size > 0 || this.ticked().size > 0));

  // ---- Hướng dẫn lần đầu (mỗi bước chỉ hiện 1 lần trên mỗi máy, nhớ ở localStorage) ----
  /** Các bước đã xem / đã tắt. */
  private readonly seenHints = signal<ReadonlySet<HintKind>>(readSeenHints());
  /** Bước đang hiện. */
  readonly hint = signal<HintKind | null>(null);
  /** Bước nên hiện lúc này (theo màn hình khách đang xem). */
  private readonly wantHint = computed<HintKind | null>(() => {
    if (EDIT_PREVIEW || this.state().status !== 'ok' || this.noteFor() || this.playing()) return null;
    const seen = this.seenHints();
    if (this.viewer() !== null) return seen.has('viewer') ? null : 'viewer';
    if (this.flagView()) return this.flagList().length && !seen.has('note') ? 'note' : null;
    if (this.listState() !== 'idle') return null;
    if (this.items().length && !seen.has('grid')) return 'grid';
    // tab Gắn cờ đang thấy trên màn hình (chưa cuộn khuất)
    if (this.flags().size && !seen.has('flagTab') && !this.showTop() && !this.barShown()) return 'flagTab';
    return null;
  });
  readonly hintView = computed(() => {
    const k = this.hint();
    const g = this.g();
    switch (k) {
      case 'grid':
        return { kind: k, sel: '.jgrid .tile', all: false, lines: this.touchUi() ? [g.hintZoomTouch, g.hintPick] : [g.hintZoomPc] };
      case 'viewer':
        return { kind: k, sel: '.lightbox .lb-actions .lb-icon', all: true, lines: [g.hintActions] };
      case 'flagTab':
        return { kind: k, sel: '.vtab.flagged-btn', all: false, lines: [g.hintFlagTab] };
      case 'note':
        return { kind: k, sel: '.jgrid .fcell', all: false, lines: [g.hintNote] };
      default:
        return null;
    }
  });

  /** Bước hướng dẫn tắt (bấm đúng chỗ hoặc bấm ra ngoài) → không hiện lại nữa. */
  hintDone(kind: HintKind): void {
    const next = new Set(this.seenHints());
    next.add(kind);
    this.seenHints.set(next);
    try {
      localStorage.setItem(HINTS_KEY, JSON.stringify([...next]));
    } catch {
      /* trình duyệt chặn lưu: chỉ nhớ trong tab */
    }
    if (this.hint() === kind) this.hint.set(null);
  }

  // ---- Nút về đầu trang ----
  private readonly toTopBtn = viewChild<ElementRef<HTMLElement>>('toTopBtn');
  private readonly vtabs = viewChild<ElementRef<HTMLElement>>('vtabs');
  /** Đã cuộn khuất tab Ảnh / Gắn cờ. */
  readonly showTop = signal(false);
  /** Chiều cao dòng tên ảnh dưới ảnh ở tab Gắn cờ (khớp CSS .fname). */
  get FLAG_CAP(): number {
    return this.width() < 600 ? 26 : 30;
  }

  // ---- Gắn cờ ----
  readonly flags = signal<ReadonlyMap<string, Flag>>(new Map());
  /** Ảnh đã gắn cờ, xếp theo tên như Drive. */
  readonly flagList = computed(() =>
    [...this.flags().values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })),
  );
  readonly allFlagged = computed(() => {
    const t = this.targets();
    return t.length > 0 && t.every((f) => this.flags().has(f.id));
  });

  // ---- Xếp ảnh đủ tỉ lệ ----
  private readonly jgrid = viewChild<ElementRef<HTMLElement>>('jgrid');
  private readonly gridWidth = signal(0);
  /** Tỉ lệ ảnh đo được khi ảnh tải xong (cho ảnh server chưa biết kích thước, và ảnh trong trang gắn cờ). */
  private readonly measured = signal<ReadonlyMap<string, number>>(new Map());
  ratioOf(id: string, w = 0, h = 0): number {
    const m = this.measured().get(id);
    if (m) return m;
    return w > 0 && h > 0 ? w / h : 1.5;
  }
  /** Hàng ảnh theo độ rộng khung: màn hình càng rộng thì hàng cao hơn và nhiều ảnh hơn 1 hàng. */
  private layoutOptions(width: number) {
    if (width < 600) return { target: 130, gap: 6, max: 3 };
    if (width < 1000) return { target: 210, gap: 10, max: 4 };
    if (width < 1500) return { target: 250, gap: 10, max: 5 };
    return { target: 280, gap: 12, max: Math.min(8, Math.floor(width / 280)) };
  }
  private width(): number {
    return this.gridWidth() || (typeof window === 'undefined' ? 1072 : window.innerWidth - 2 * Math.min(56, Math.max(16, window.innerWidth * 0.03)));
  }
  readonly rows = computed(() => {
    const list = this.items();
    const w = this.width();
    // ô ảnh có khoảng đệm quanh ảnh + dòng tên ảnh bên dưới (khớp CSS .hit / .cap)
    const pad = w < 600 ? { padX: 14, padY: 32 } : { padX: 24, padY: 46 };
    return justify(list, list.map((f) => this.ratioOf(f.id, f.w, f.h)), w, { ...this.layoutOptions(w), ...pad });
  });
  readonly flagRows = computed(() => {
    const list = this.flagList();
    const w = this.width();
    return justify(list, list.map((f) => this.ratioOf(f.id)), w, { ...this.layoutOptions(w), padY: w < 600 ? 26 : 30 });
  });

  // ---- Tải về ----
  readonly progress = signal<{ done: number; total: number } | null>(null);
  private abort: AbortController | null = null;
  readonly notice = signal('');
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Máy tính: máy quay lao sát vào tâm hố đen (phần đen bên trong phủ gần kín màn hình), từ góc đang có (vd lúc rời Home).
    effect((onCleanup) => {
      if (!this.orbit() || EDIT_PREVIEW) return;
      // giao diện đơn giản: trang dùng nền sao riêng (app-star-field, site-layout), hố đen ẩn → không điều khiển máy quay
      if (!GALLERY_FX) return;
      // đang bay tới đây (vd từ Home, chuyến bay bắt đầu lúc rời Home) → giữ đích đó; chưa bay → tự bay thẳng vào từ góc đang có
      let pose = transitTarget();
      if (!pose) {
        pose = galleryPose(holeCam());
        if (Math.abs(holeCam().dist - pose.dist) > 0.5) holeTransit(pose, CAM_IN_S); // mở thẳng trang này: tự bay vào
      }
      const fixed = pose;
      const drive = () => fixed;
      setHoleDriver(drive);
      onCleanup(() => releaseHoleDriver(drive));
    });
    restoreFooter();
    if (this.fxWait()) {
      const t = setTimeout(() => this.fxWait.set(false), 4000); // hiệu ứng lỗi: không để trang ẩn mãi
      inject(DestroyRef).onDestroy(() => clearTimeout(t));
    }
    // Máy tính: thẻ nhập mã / kho ảnh đi từ sau màn hình ra (lần đầu chờ máy quay lao vào tâm hố đen)
    let first = true;
    effect(() => {
      const hasCode = !!(this.slug() ?? '').trim();
      const status = this.state().status;
      if (!untracked(this.fx)) return;
      // lần đầu: máy quay còn đang bay vào (mở thẳng trang này) thì chờ; đã tới nơi (đổi trang từ Home) thì hiện ngay
      const flying = Math.abs(holeCam().dist - GALLERY_DIST) > 0.5;
      const delay = first && flying ? CAM_IN_S * 0.6 : status === 'loading' ? 0.35 : 0.05;
      first = false;
      untracked(() => requestAnimationFrame(() => this.emerge(hasCode && status === 'ok' ? `.title-row, .vtabs, ${SWAP_ALL}` : '.entry', delay)));
    });
    // Mở kho ảnh thành công → nhớ mã + thư mục đang mở; sai mã thì quên.
    effect(() => {
      const st = this.state();
      const p = this.path().join('.');
      if (EDIT_PREVIEW) return;
      if (st.status === 'ok') {
        this.memory.slug = st.gallery.slug;
        this.memory.p = p;
        this.memory.gallery = st.gallery;
      } else if (st.status === 'notfound') {
        this.memory.forget();
      }
    });
    // Đổi kho ảnh (slug) → tải thông tin kho ảnh bằng token đã lưu trên máy (không có → thẻ nhập mã).
    effect(() => {
      const slug = (this.slug() ?? '').trim();
      if (EDIT_PREVIEW || !slug) return;
      untracked(() => this.loadGallery(slug));
    });
    // Đổi thư mục → đọc thư mục con + ảnh của thư mục đó trên Drive.
    effect(() => {
      const g = this.gallery();
      const path = this.path();
      untracked(() => this.loadListing(g, path));
    });
    // Vào kho ảnh → tải danh sách ảnh đã gắn cờ.
    effect(() => {
      const auth = this.flagAuth(this.gallery());
      untracked(() => this.loadFlags(auth));
    });
    // Đo chiều ngang lưới ảnh để xếp hàng cho vừa.
    effect((onCleanup) => {
      const el = this.jgrid()?.nativeElement;
      if (!el || typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(([e]) => this.gridWidth.set(Math.floor(e.contentRect.width)));
      ro.observe(el);
      onCleanup(() => ro.disconnect());
    });
    // Quay lại tab kho ảnh (vd: vừa gỡ cờ ở tab "Đã gắn cờ") → tải lại danh sách cờ.
    const refresh = () => {
      const auth = this.flagAuth(this.gallery());
      if (auth && document.visibilityState === 'visible') this.loadFlags(auth, true);
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', refresh);
      inject(DestroyRef).onDestroy(() => document.removeEventListener('visibilitychange', refresh));
      inject(DestroyRef).onDestroy(() => this.iosCancel());
    }
    // Màn cảm ứng hay chuột (máy lai có thể đổi khi gắn / tháo chuột)
    if (typeof matchMedia !== 'undefined') {
      const mq = matchMedia('(pointer: coarse)');
      const onMq = () => {
        this.touchUi.set(mq.matches);
        this.clearAll();
      };
      mq.addEventListener('change', onMq);
      inject(DestroyRef).onDestroy(() => mq.removeEventListener('change', onMq));
    }
    // Cảm ứng: đè lâu 1 ảnh = chọn ảnh đó + vào chế độ chọn nhiều; đè rồi vuốt = chọn cả dải (sát mép trên / dưới thì tự cuộn)
    effect((onCleanup) => {
      const el = this.jgrid()?.nativeElement;
      if (!el || !this.touchUi() || this.flagView()) return;
      const start = (e: TouchEvent) => this.touchStart(e);
      const move = (e: TouchEvent) => this.touchMove(e);
      const end = () => this.touchEnd();
      const menu = (e: Event) => e.preventDefault(); // không hiện menu "lưu ảnh" của trình duyệt khi đè lâu
      el.addEventListener('touchstart', start, { passive: true });
      el.addEventListener('touchmove', move, { passive: false });
      el.addEventListener('touchend', end);
      el.addEventListener('touchcancel', end);
      el.addEventListener('contextmenu', menu);
      onCleanup(() => {
        el.removeEventListener('touchstart', start);
        el.removeEventListener('touchmove', move);
        el.removeEventListener('touchend', end);
        el.removeEventListener('touchcancel', end);
        el.removeEventListener('contextmenu', menu);
        this.touchEnd();
      });
    });
    // Nút về đầu trang: hiện khi tab Ảnh / Gắn cờ đã cuộn khuất phía trên
    effect((onCleanup) => {
      const el = this.vtabs()?.nativeElement;
      if (!el || typeof IntersectionObserver === 'undefined') return this.showTop.set(false);
      const io = new IntersectionObserver(([e]) => this.showTop.set(!e.isIntersecting && e.boundingClientRect.top < 0));
      io.observe(el);
      onCleanup(() => io.disconnect());
    });
    // Hướng dẫn: màn hình đổi → (sau 1 nhịp cho giao diện ổn định) hiện bước hợp với màn hình đó; bước đang hiện không còn hợp thì tắt
    effect((onCleanup) => {
      const want = this.wantHint();
      const cur = untracked(this.hint);
      if (cur && cur !== want) this.hintDone(cur);
      if (!want || want === cur) return;
      const t = setTimeout(() => this.hint.set(want), want === 'viewer' ? 700 : 800);
      onCleanup(() => clearTimeout(t));
    });
    // Máy tính: nút » cứ 3 giây nhún lên xuống nhẹ 1 lần (GSAP) để khách để ý
    effect((onCleanup) => {
      const el = this.toTopBtn()?.nativeElement;
      if (!el || this.touchUi() || prefersReducedMotion()) return;
      let tl: { kill(): unknown } | undefined;
      let dead = false;
      loadGsap().then(({ gsap }) => {
        if (dead) return;
        const t = gsap.timeline({ delay: 1.2, repeat: -1, repeatDelay: 3 });
        t.to(el, { y: -7, duration: 0.4, ease: 'sine.inOut', yoyo: true, repeat: 1 });
        tl = t;
      });
      onCleanup(() => {
        dead = true;
        tl?.kill();
      });
    });
    // Ảnh phóng to: tải sẵn ảnh nét của ảnh trước / sau (bấm ‹ › là có ngay)
    effect(() => {
      const i = this.viewer();
      const list = this.viewItems();
      if (i === null || list.length < 2) return;
      for (const d of [1, -1]) {
        const f = list[(i + d + list.length) % list.length];
        if (f) new Image().src = this.big(f);
      }
    });
  }

  // ---------------- Cảm ứng: đè lâu / vuốt để chọn ----------------

  private touchStart(e: TouchEvent): void {
    this.swallowTap = false;
    this.cancelPress();
    if (e.touches.length !== 1) return;
    const target = e.target as Element;
    const tile = target.closest?.<HTMLElement>('.tile[data-i]');
    if (!tile) return;
    if (!this.pickMode() && target.closest('.flag-mark')) return; // bấm cờ để gỡ cờ
    const t = e.touches[0];
    const i = Number(tile.dataset['i']);
    this.press = { x: t.clientX, y: t.clientY, i, timer: setTimeout(() => this.longPress(), this.HOLD_MS) };
  }

  private touchMove(e: TouchEvent): void {
    const t = e.touches[0];
    if (!t) return;
    if (this.drag) {
      e.preventDefault(); // đang vuốt chọn: không cuộn trang (trang tự cuộn khi ngón tay sát mép)
      this.drag.x = t.clientX;
      this.drag.y = t.clientY;
      this.dragPick();
      return;
    }
    // ngón tay di chuyển trước khi đủ lâu = đang cuộn trang, không phải đè
    if (this.press && Math.hypot(t.clientX - this.press.x, t.clientY - this.press.y) > 10) this.cancelPress();
  }

  private touchEnd(): void {
    this.cancelPress();
    if (this.drag) {
      cancelAnimationFrame(this.drag.raf);
      this.drag = null;
    }
  }

  private cancelPress(): void {
    if (this.press) clearTimeout(this.press.timer);
    this.press = null;
  }

  private longPress(): void {
    const p = this.press;
    this.press = null;
    if (!p || !this.items()[p.i]) return;
    this.swallowTap = true;
    navigator.vibrate?.(12);
    this.pickMode.set(true);
    this.drag = { start: p.i, last: -1, base: new Set(this.ticked()), x: p.x, y: p.y, raf: 0 };
    this.pickRange(p.i);
    this.drag.raf = requestAnimationFrame(this.edgeScroll);
  }

  /** Ảnh dưới ngón tay đổi → chọn dải từ ảnh đè đầu tiên tới ảnh đó (vuốt chỉ CHỌN THÊM, bỏ chọn thì bấm từng ảnh). */
  private dragPick(): void {
    const d = this.drag;
    if (!d) return;
    const tile = document.elementFromPoint(d.x, d.y)?.closest<HTMLElement>('.tile[data-i]');
    if (tile && this.jgrid()?.nativeElement.contains(tile)) this.pickRange(Number(tile.dataset['i']));
  }

  private pickRange(i: number): void {
    const d = this.drag;
    if (!d || i === d.last || !Number.isFinite(i)) return;
    d.last = i;
    const list = this.items();
    const [a, b] = d.start < i ? [d.start, i] : [i, d.start];
    const next = new Set(d.base);
    for (let k = a; k <= b; k++) if (list[k]) next.add(list[k].id);
    this.ticked.set(next);
  }

  /** Đang vuốt chọn mà ngón tay sát mép trên / dưới → trang tự cuộn (càng sát mép càng nhanh, 3 → tối đa 20px/khung ≈ 1200px/giây). */
  private readonly edgeScroll = () => {
    const d = this.drag;
    if (!d) return;
    const ZONE = 90;
    const top = 70; // dưới thanh menu
    const bottom = innerHeight - (this.pickMode() ? 80 : 0); // trên thanh công cụ
    let v = 0;
    if (d.y < top + ZONE) v = -Math.min(1, (top + ZONE - d.y) / ZONE);
    else if (d.y > bottom - ZONE) v = Math.min(1, (d.y - (bottom - ZONE)) / ZONE);
    if (v) {
      // behavior 'instant': trang đặt scroll-behavior: smooth → nếu không, mỗi khung hình lại bắt đầu 1 lần cuộn mượt mới,
      // lần trước bị huỷ giữa chừng → cuộn rất chậm, nhấc tay mới trôi nốt 1 đoạn
      scrollBy({ top: Math.sign(v) * (3 + 17 * Math.abs(v)), behavior: 'instant' });
      this.dragPick();
    }
    d.raf = requestAnimationFrame(this.edgeScroll);
  };

  /** Chế độ chọn (cảm ứng): bấm ảnh chưa chọn = chọn thêm, bấm ảnh đã chọn = bỏ chọn; bỏ hết thì thoát chế độ chọn. */
  private togglePick(id: string): void {
    const next = new Set(this.ticked());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.ticked.set(next);
    if (!next.size) this.pickMode.set(false);
  }

  /** Nút » : cuộn mượt về đầu trang. */
  toTop(): void {
    scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }

  private async loadGallery(slug: string): Promise<void> {
    // quay lại kho ảnh đã mở trong tab này → hiện ngay, không chờ tải lại
    const known = this.memory.gallery;
    if (known && known.slug === slug) {
      this.fetched.set({ status: 'ok', gallery: known });
      return;
    }
    // tab này chưa nhập đúng mã kho này → thẻ nhập mã (có link thôi chưa đủ)
    const token = accessToken(slug);
    if (!token) {
      this.fetched.set({ status: 'locked' });
      return;
    }
    this.fetched.set({ status: 'loading' });
    let st = await fetchGallery({ token });
    if (st.status === 'ok' && st.gallery.slug !== slug) st = { status: 'notfound' };
    if (st.status === 'ok') saveAccess(slug, st.gallery.token); // gia hạn token
    else if (st.status === 'notfound') {
      dropAccess(slug); // token hết hạn / mã đã đổi → nhập lại mã
      st = { status: 'locked' };
    }
    if (slug === (this.slug() ?? '').trim()) this.fetched.set(st);
  }

  private async loadListing(g: Gallery | null, path: string[]): Promise<void> {
    this.viewer.set(null);
    this.playing.set(null);
    this.listing.set(null);
    this.selected.set(new Set());
    this.ticked.set(new Set());
    this.pickMode.set(false);
    this.active.set(null);
    this.anchor = -1;
    if (!g?.folder) return this.listState.set('idle');
    const key = path.join('.');
    this.listState.set('loading');
    this.pulseSkeleton();
    try {
      const listing = await listDrive(EDIT_PREVIEW ? { code: g.slug, path } : { token: g.token, path });
      if (this.path().join('.') !== key) return;
      this.listing.set(listing);
      this.listState.set('idle');
      this.animateTiles();
    } catch {
      if (this.path().join('.') === key) this.listState.set('error');
    }
  }

  /**
   * "Xem ảnh": kiểm tra mã NGAY TRONG thẻ nhập mã (hiện chữ đang tải trong thẻ) → đúng mã thì nhớ kho ảnh rồi
   * (máy tính) thẻ nhỏ dần đi thẳng vào tâm hố đen → vào thẳng kho ảnh (không có thẻ "đang tải" riêng); sai mã báo ngay trong thẻ.
   */
  async submit(): Promise<void> {
    const code = this.value.trim();
    if (this.checking()) return;
    if (!code) {
      this.error.set(true);
      return;
    }
    this.entryError.set('');
    this.checking.set(true);
    const st = await fetchGallery({ code });
    this.checking.set(false);
    if (st.status !== 'ok') {
      this.entryError.set(st.status === 'notfound' ? 'notfound' : 'error');
      return;
    }
    const gal = st.gallery;
    if (!EDIT_PREVIEW) saveAccess(gal.slug, gal.token); // tab này đã nhập đúng mã → F5 / quay lại từ Home vào thẳng (đóng tab là mất)
    // đang mở đúng link của kho này (link được gửi) → mở luôn tại chỗ, giữ thư mục trong link
    const here = !EDIT_PREVIEW && (this.slug() ?? '').trim() === gal.slug;
    this.memory.slug = gal.slug;
    this.memory.gallery = gal;
    this.memory.p = here ? this.path().join('.') : '';
    if (this.fx()) {
      lockFor(SUCK_S + 0.25 + EMERGE_S + 0.8);
      await this.suckIn('.entry-card');
    }
    if (here) this.fetched.set(st);
    else this.router.navigate(['/anh-cua-ban', EDIT_PREVIEW ? code : gal.slug]); // không bao giờ đưa mã khách lên đường dẫn (trừ khung xem trước admin)
  }

  /** "Nhập mã khác": (máy tính) giao diện kho ảnh / thẻ báo lỗi bị hút vào tâm hố đen rồi mới hiện lại thẻ nhập mã. */
  async otherCode(): Promise<void> {
    if (this.swapping) return;
    this.iosCancel(); // không để khung "Lưu vào máy" của kho ảnh cũ còn lại
    const slug = this.memory.slug || (this.slug() ?? '').trim();
    if (slug) dropAccess(slug); // bỏ quyền vào kho này khỏi tab → muốn vào lại phải nhập mã
    this.memory.forget();
    this.value = '';
    this.entryError.set('');
    if (this.fx()) {
      this.swapping = true;
      lockFor(SUCK_S + 0.25 + EMERGE_S + 0.5);
      try {
        await this.suckIn(LEAVE_ALL);
      } finally {
        this.swapping = false;
      }
    }
    this.router.navigate(['/anh-cua-ban']);
  }

  /** Mở thư mục theo đường dẫn (rỗng = thư mục gốc của khách). */
  go(path: string[]): void {
    this.swapTo(() => this.router.navigate([], { queryParams: { p: path.length ? path.join('.') : null } }));
  }

  /** Vào / ra "thư mục" ảnh đã gắn cờ (giữ nguyên thư mục đang xem để Quay lại về đúng chỗ). */
  openFlagged(): void {
    if (this.flagView()) return;
    this.swapTo(() => this.router.navigate([], { queryParams: { co: 1 }, queryParamsHandling: 'merge' }));
  }

  closeFlagged(): void {
    if (!this.flagView()) return;
    this.swapTo(() => this.router.navigate([], { queryParams: { co: null }, queryParamsHandling: 'merge' }));
  }

  /**
   * Rời trang Ảnh của bạn (canDeactivate; đổi mã / thư mục trong trang thì bỏ qua): máy tính → mọi thứ đang thấy bị hút thẳng
   * vào tâm hố đen, máy quay đồng thời bay thẳng ra về góc của phần Mở đầu; hút xong mới chuyển trang (Home hiện ra tiếp).
   */
  leave(next: string): Promise<boolean> {
    if (!this.fx() || next.startsWith('/anh-cua-ban')) return Promise.resolve(true);
    if (this.leaving) return this.leaving;
    this.viewer.set(null);
    const flight = SUCK_S + 0.25 + HOME_OUT_S;
    lockFor(flight + 0.35 + 1.4); // khoá bấm tới khi chữ hero hiện xong
    holeTransit(POSE_HERO, flight);
    hideChrome(SUCK_S + 0.25); // menu + chân trang cũng mờ dần rồi biến mất (Home hiện ra trang trọng như lúc mới mở web)
    // chỉ đổi trang khi đã hút xong VÀ máy quay đã tới đúng chỗ của phần Mở đầu
    this.leaving = Promise.all([this.suckIn(LEAVE_ALL), sleep((flight + 0.35) * 1000)]).then(() => {
      // chuyển trang bị huỷ (hiếm) → trả lại nội dung
      setTimeout(() => {
        if (this.motion.destroyed) return;
        this.leaving = null;
        showChrome();
        this.emerge(LEAVE_ALL);
      }, 1500);
      return true;
    });
    return this.leaving;
  }

  /** Đổi thư mục / tab: máy tính → những gì sắp đổi bị hút thẳng vào tâm hố đen, rồi nội dung mới đi từ sau màn hình ra. */
  private slideIn(): void {
    if (prefersReducedMotion()) return;
    for (const el of Array.from(this.host.nativeElement.querySelectorAll(SWAP_ALL)) as HTMLElement[]) {
      el.animate?.([{ opacity: 0, translate: '28px 0' }, { opacity: 1, translate: '0 0' }], { duration: 260, easing: 'ease-out' });
    }
  }

  private async swapTo(nav: () => Promise<boolean>): Promise<void> {
    if (!this.fx()) {
      // nội dung mới trượt nhẹ vào (giống chuyển tab trên app)
      nav().then((ok) => ok && requestAnimationFrame(() => this.slideIn()));
      return;
    }
    if (this.swapping) return;
    this.swapping = true;
    lockFor(SUCK_S + 0.25 + EMERGE_S + 0.5);
    try {
      await this.suckIn(SWAP_ALL);
      await nav();
      await new Promise(requestAnimationFrame);
      this.emerge(SWAP_ALL);
    } finally {
      this.swapping = false;
    }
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
    return driveImageUrl(img.id, this.bigW);
  }

  fileUrl(f: DriveImage): string {
    return driveFileUrl(f.id);
  }


  zipText(done: number, total: number): string {
    return this.g().zippingLabel.replaceAll('{done}', String(done)).replaceAll('{total}', String(total));
  }

  // ---------------- Chọn như File Explorer ----------------

  /**
   * Chọn kiểu Lightroom:
   * - bấm ảnh chưa chọn → chỉ chọn ảnh đó; bấm ảnh ĐANG chọn → giữ nguyên nhóm, ảnh đó thành ảnh bấm cuối (sáng nhất)
   * - Ctrl + bấm: thêm / bỏ 1 ảnh; Shift + bấm: thêm / bỏ cả dải; bấm đúp: xem ảnh / phát video
   */
  tileClick(i: number, e: MouseEvent): void {
    const list = this.items();
    const item = list[i];
    if (!item) return;
    // cảm ứng: bấm = xem ảnh / phát video; đang chọn nhiều thì bấm = chọn thêm / bỏ chọn ảnh đó
    if (this.touchUi()) {
      if (this.swallowTap) {
        this.swallowTap = false;
        return;
      }
      if (this.pickMode()) this.togglePick(item.id);
      else this.open(item);
      return;
    }
    const multi = e.ctrlKey || e.metaKey;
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
      this.active.set(remove ? null : item.id);
      this.anchor = i; // lần Shift sau tính từ ảnh vừa bấm
      return;
    }
    if (multi) {
      const next = new Set(this.selected());
      if (next.has(item.id)) {
        next.delete(item.id);
        if (this.active() === item.id) this.active.set(null);
      } else {
        next.add(item.id);
        this.active.set(item.id);
      }
      this.selected.set(next);
      this.anchor = i;
      return;
    }
    // bấm đúp (chuột hoặc chạm 2 lần) → xem ảnh / phát video, giữ nguyên các ảnh đang chọn
    const now = performance.now();
    if (this.lastClick.id === item.id && now - this.lastClick.at < 450) {
      this.lastClick = { id: '', at: 0 };
      this.open(item);
      return;
    }
    this.lastClick = { id: item.id, at: now };
    this.anchor = i;
    this.active.set(item.id);
    if (!this.selected().has(item.id)) this.selected.set(new Set([item.id]));
  }

  /**
   * Ô tick trên ảnh: ảnh đang chọn → tick / bỏ tick CẢ NHÓM đang chọn; ảnh chưa chọn → chỉ ảnh đó.
   */
  tickChange(item: DriveImage, e: Event): void {
    const on = (e.target as HTMLInputElement).checked;
    const next = new Set(this.ticked());
    for (const id of this.selected().has(item.id) ? this.selected() : [item.id]) {
      if (on) next.add(id);
      else next.delete(id);
    }
    this.ticked.set(next);
  }

  selectAll(): void {
    this.selected.set(new Set(this.items().map((f) => f.id)));
  }

  /** Tick tất cả ảnh trong thư mục đang xem / bỏ tick tất cả. */
  tickAll(on: boolean): void {
    this.ticked.set(on ? new Set(this.items().map((f) => f.id)) : new Set());
  }

  clearAll(): void {
    this.pickMode.set(false);
    this.selected.set(new Set());
    this.active.set(null);
    this.ticked.set(new Set());
    this.anchor = -1;
  }

  /** Bấm vào chỗ trống → bỏ chọn (giống File Explorer; không bỏ tick). */
  backgroundClick(e: MouseEvent): void {
    if (!this.selected().size || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const t = e.target as HTMLElement;
    if (t.closest('.tile, .bar, button, a, input, textarea, label')) return;
    this.selected.set(new Set());
    this.active.set(null);
  }

  open(item: DriveImage): void {
    // máy tính: video mở trình phát; cảm ứng: video mở như ảnh phóng to (không phát trên điện thoại)
    if (item.kind === 'video' && !this.touchUi()) {
      this.playing.set(item);
      return;
    }
    const i = this.viewItems().findIndex((f) => f.id === item.id);
    if (i >= 0) this.openViewer(i);
  }

  openViewer(i: number): void {
    this.videoAsk.set(null);
    this.viewer.set(i);
    this.animate('open');
  }

  async closeViewer(): Promise<void> {
    if (this.viewer() === null) return;
    await this.animate('close');
    this.viewer.set(null);
  }

  /** Cảm ứng: vuốt ngang trên ảnh phóng to → ảnh đi theo tay; vuốt quá 50px = sang ảnh kế / trước (như Dự án). */
  private swipe: { x: number; y: number; dx: number; on: boolean } | null = null;
  swipeStart(e: TouchEvent): void {
    const t = e.touches[0];
    this.swipe = this.touchUi() && e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY, dx: 0, on: false } : null;
  }
  swipeMove(e: TouchEvent): void {
    const t = e.touches[0];
    const sw = this.swipe;
    if (!sw || !t || this.viewItems().length < 2) return;
    const dx = t.clientX - sw.x;
    if (!sw.on && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(t.clientY - sw.y)) sw.on = true;
    if (!sw.on) return;
    sw.dx = dx;
    const frame = this.host.nativeElement.querySelector<HTMLElement>('.lightbox .lb-frame');
    if (frame) frame.style.transform = `translate3d(${dx.toFixed(0)}px, 0, 0)`;
  }
  swipeEnd(e: Event): void {
    const sw = this.swipe;
    this.swipe = null;
    if (!sw?.on) return;
    e.preventDefault(); // không để cú chạm thành cú bấm đóng ảnh
    const frame = this.host.nativeElement.querySelector<HTMLElement>('.lightbox .lb-frame');
    if (frame) frame.style.transform = '';
    if (Math.abs(sw.dx) > 50) this.step(sw.dx < 0 ? 1 : -1);
  }

  step(delta: number, event?: Event): void {
    event?.stopPropagation();
    const n = this.viewItems().length;
    const i = this.viewer();
    if (!n || i === null) return;
    this.videoAsk.set(null);
    this.viewer.set((i + delta + n) % n);
    this.animate(delta > 0 ? 'next' : 'prev');
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (this.noteFor()) {
      if (e.key === 'Escape') this.closeNote();
      return;
    }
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

  /**
   * Tải file gốc của Drive qua 1 khung ẩn (iframe): Drive trả "Content-Disposition: attachment" nên trình duyệt tự tải về,
   * đúng tên file gốc. KHÔNG dùng mở link (<a>.click) vì mở link mới sẽ huỷ lượt tải trước → nhiều file chỉ tải được 1.
   */
  downloadOne(f: DriveImage): void {
    if (isIos()) return void this.iosPrepare([f]);
    const frame = document.createElement('iframe');
    frame.style.display = 'none';
    frame.src = driveFileUrl(f.id);
    document.body.appendChild(frame);
    setTimeout(() => frame.remove(), 120_000); // dọn khung sau khi đã bắt đầu tải
  }

  /**
   * Tải các file đã tick. Máy tính + từ 2 file: nén thành 1 file ZIP (hàng đợi chung shared/downloads.ts, khung tiến trình
   * góc dưới phải; bấm tải thêm thì xếp hàng, sang Home vẫn chạy tiếp; lấy thẳng từ link tải gốc của Drive).
   * Cảm ứng: tải lần lượt từng file gốc như cũ.
   */
  async download(): Promise<void> {
    const list = this.targets();
    const gal = this.gallery();
    if (!list.length || this.progress() || !gal) return;
    if (isIos()) return this.iosPrepare(list);
    if (list.length === 1) return this.downloadOne(list[0]);
    if (!this.touchUi()) {
      const folder = this.trail().length ? this.trail()[this.trail().length - 1].name : '';
      const name = [stripRich(gal.name) || 'Draco', folder].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|]+/g, '_');
      queueZip({ name, files: list.map((f) => ({ id: f.id, name: f.name, kind: f.kind })) });
      return;
    }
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

  // iPhone / iPad: lấy file về (mỗi đợt tối đa IOS_BATCH để không hết bộ nhớ) → khách bấm "Lưu vào máy" → đợt kế
  private readonly IOS_BATCH = 10;
  readonly ios = signal<{ done: number; total: number; files: File[] | null; failed?: number } | null>(null);
  private iosQueue: DriveImage[] = [];
  private iosFailed: DriveImage[] = []; // file lấy không được: bỏ qua, cuối cùng mời thử lại
  private iosAbort: AbortController | null = null;

  async iosPrepare(list: DriveImage[]): Promise<void> {
    this.iosCancel();
    if (!canShareFiles()) return this.say(this.g().iosUnsupported);
    this.iosQueue = [...list];
    await this.iosBatch();
  }

  private async iosBatch(): Promise<void> {
    const ctrl = (this.iosAbort = new AbortController());
    const batch = this.iosQueue.splice(0, this.IOS_BATCH);
    const files: File[] = [];
    let done = 0;
    this.ios.set({ done, total: batch.length, files: null });
    for (const f of batch) {
      const file = await fetchShareFile(f, ctrl.signal).catch(() => null); // 1 file lỗi không làm hỏng cả đợt
      if (ctrl.signal.aborted) return;
      if (file) files.push(file);
      else this.iosFailed.push(f);
      this.ios.set({ done: ++done, total: batch.length, files: null });
    }
    if (files.length) this.ios.set({ done: files.length, total: files.length, files });
    else this.iosNext();
  }

  /** Đợt kế; hết hàng đợi thì đóng khung, hoặc báo số file lỗi + nút Thử lại. */
  private iosNext(): void {
    if (this.iosQueue.length) return void this.iosBatch();
    const failed = this.iosFailed.length;
    if (!failed) return this.iosCancel();
    this.ios.set({ done: 0, total: failed, files: null, failed });
  }

  iosRetry(): void {
    void this.iosPrepare(this.iosFailed);
  }

  async iosShare(): Promise<void> {
    const files = this.ios()?.files;
    if (!files) return;
    try {
      await navigator.share({ files });
    } catch (e) {
      // khách đóng bảng Chia sẻ: giữ nguyên để bấm lại
      if ((e as Error).name !== 'AbortError') this.say(this.g().iosUnsupported);
      return;
    }
    this.iosNext();
  }

  iosCancel(): void {
    this.iosAbort?.abort();
    this.iosAbort = null;
    this.iosQueue = [];
    this.iosFailed = [];
    this.ios.set(null);
  }

  iosText(label: string, s: { done: number; total: number }): string {
    return label.replaceAll('{done}', String(s.done)).replaceAll('{total}', String(s.total)).replaceAll('{n}', String(s.total));
  }

  cancelDownload(): void {
    this.abort?.abort();
    this.abort = null;
    this.progress.set(null);
  }

  // ---------------- Gắn cờ ----------------

  /** Quyền gọi /api/flags: token (khách) — khung xem trước admin dùng mã khách. */
  private flagAuth(g: Gallery | null): string {
    if (!g) return '';
    return EDIT_PREVIEW ? (g.slug ? `code=${encodeURIComponent(g.slug)}` : '') : g.token ? `token=${encodeURIComponent(g.token)}` : '';
  }

  private async loadFlags(auth: string, keep = false): Promise<void> {
    if (!keep) this.flags.set(new Map());
    if (!auth) return;
    try {
      const res = await fetch(`/api/flags?${auth}`, { signal: AbortSignal.timeout(20000) });
      if (!res.ok || auth !== this.flagAuth(this.gallery())) return;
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

  /** Số thao tác cờ đang chờ server; chỉ lấy danh sách server trả về khi không còn thao tác nào mới hơn. */
  private flagOps = 0;

  /**
   * Gửi thao tác cờ lên server (chạy ngầm). Giao diện đã đổi trước rồi (xem applyFlags);
   * lỗi thì báo và tải lại danh sách thật từ server.
   */
  private async postFlags(body: Record<string, unknown>): Promise<boolean> {
    const g = this.gallery();
    const auth = this.flagAuth(g);
    if (!g || !auth) return false;
    const who = EDIT_PREVIEW ? { code: g.slug } : { token: g.token };
    const op = ++this.flagOps;
    try {
      const res = await fetch('/api/flags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...who, ...body }),
        signal: AbortSignal.timeout(20000),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        // lỗi có hướng dẫn cụ thể (thao tác quá nhanh, chưa tạo bảng...) thì hiện luôn
        const msg = typeof json?.error === 'string' && (res.status < 500 || /setup\.sql/.test(json.error)) ? json.error : this.g().flagError;
        this.say(msg);
        this.loadFlags(auth, true);
        return false;
      }
      if (op === this.flagOps) this.setFlags(json?.flags);
      return true;
    } catch {
      this.say(this.g().flagError);
      this.loadFlags(auth, true);
      return false;
    }
  }

  /** Đổi danh sách cờ trên giao diện ngay lập tức; cờ mới hiện ra bằng hiệu ứng bật nhanh. */
  private applyFlags(add: Flag[], removeIds: string[]): void {
    const next = new Map(this.flags());
    for (const id of removeIds) next.delete(id);
    for (const f of add) next.set(f.id, f);
    this.flags.set(next);
    if (add.length) this.popFlags(add.map((f) => f.id));
  }

  /** Bật / tắt cờ 1 ảnh (nút cờ trong ảnh phóng to). */
  toggleFlag(f: DriveImage): void {
    if (this.flags().has(f.id)) this.removeFlags([f.id]);
    else this.flagOne(f);
  }

  /** Tải lại danh sách ảnh của thư mục đang xem (nút Thử lại khi lỗi). */
  retry(): void {
    this.loadListing(this.gallery(), this.path());
  }

  /** Gắn cờ đúng 1 ảnh (bấm cờ mờ trên ảnh) — không ảnh hưởng các ảnh đang chọn / đã tick. */
  async flagOne(f: DriveImage): Promise<void> {
    if (this.flags().has(f.id)) return;
    const folder = [this.gallery()?.name ?? '', ...this.trail().map((t) => t.name)].filter(Boolean).join(' / ');
    const item = { id: f.id, name: f.name, kind: (f.kind ?? 'image') as Flag['kind'], folder };
    this.applyFlags([{ ...item, note: '' }], []);
    await this.postFlags({ action: 'add', items: [item] });
  }

  /** Ảnh tải xong → ghi lại tỉ lệ thật (chỉ khi khác tỉ lệ đang dùng) để xếp lại cho đúng. */
  measure(id: string, e: Event): void {
    const img = e.target as HTMLImageElement;
    if (!img.naturalWidth || !img.naturalHeight) return;
    const r = img.naturalWidth / img.naturalHeight;
    const item = this.items().find((f) => f.id === id);
    if (item && item.w > 0 && item.h > 0) return; // server đã cho kích thước
    const cur = this.measured().get(id);
    if (cur && Math.abs(cur - r) < 0.01) return;
    const next = new Map(this.measured());
    next.set(id, r);
    this.measured.set(next);
  }

  async removeFlags(ids: string[]): Promise<void> {
    if (!ids.length) return;
    this.applyFlags([], ids); // cờ mất ngay trên giao diện
    // server nhận tối đa 500 mã mỗi lần
    for (let i = 0; i < ids.length; i += 500) {
      if (!(await this.postFlags({ action: 'remove', ids: ids.slice(i, i + 500) }))) return;
    }
  }

  /** Cửa sổ ghi chú: gỡ cờ ảnh đang xem rồi đóng cửa sổ. */
  unflagFromNote(f: Flag): void {
    this.noteFor.set(null);
    this.removeFlags([f.id]);
  }

  // ---- Cửa sổ ghi chú (tab Gắn cờ) ----
  readonly noteFor = signal<Flag | null>(null);
  readonly noteDraft = signal('');

  openNote(f: Flag): void {
    this.noteDraft.set(f.note);
    this.noteFor.set(f);
    this.animateNote();
  }

  closeNote(): void {
    this.noteFor.set(null);
  }

  /** Lưu ghi chú: biểu tượng trên ảnh tô đặc ngay, lưu lên server chạy ngầm. */
  async saveNote(): Promise<void> {
    const f = this.noteFor();
    if (!f) return;
    const note = this.noteDraft().trim().slice(0, this.noteMax);
    this.noteFor.set(null);
    if (note === f.note) return;
    this.applyFlags([{ ...f, note }], []);
    await this.postFlags({ action: 'note', id: f.id, note });
  }

  /** Ghi chú tối đa 1000 ký tự. */
  readonly noteMax = 1000;

  pad2(n: number): string {
    return String(n).padStart(2, '0');
  }

  private say(text: string): void {
    this.notice.set(text);
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => this.notice.set(''), 5000);
  }

  // ---------------- Hiệu ứng (GSAP, chỉ transform + opacity) ----------------

  /** Các phần tử đang thấy trên màn hình trong số sel + khoảng cách tới tâm hố đen (tâm màn hình). */
  private around(sel: string) {
    const all = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>(sel));
    const { x: cx, y: cy } = holeScreen();
    const H = innerHeight;
    const shown: { el: HTMLElement; dx: number; dy: number; d: number }[] = [];
    const hidden: HTMLElement[] = [];
    for (const el of all) {
      const r = el.getBoundingClientRect();
      if (!r.width || r.bottom < 0 || r.top > H) {
        hidden.push(el);
        continue;
      }
      const dx = cx - (r.left + r.width / 2);
      const dy = cy - (r.top + r.height / 2);
      shown.push({ el, dx, dy, d: Math.hypot(dx, dy) });
    }
    const far = Math.max(1, ...shown.map((s) => s.d));
    return { shown, hidden, far };
  }

  /** Bị hút THẲNG vào tâm hố đen: thu nhỏ dần + trôi về tâm + mờ đi (gần tâm bị hút trước). */
  private async suckIn(sel: string): Promise<void> {
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;
    const { shown, hidden, far } = this.around(sel);
    gsap.killTweensOf(shown.map((s) => s.el));
    gsap.set(hidden, { opacity: 0 });
    for (const { el, dx, dy, d } of shown) {
      this.motion.add(gsap.to(el, { x: dx, y: dy, scale: 0.03, opacity: 0, duration: SUCK_S, delay: (d / far) * 0.25, ease: 'power3.in' }));
    }
    // chờ theo thời gian (tween bị huỷ giữa chừng cũng không treo)
    if (shown.length) await sleep((SUCK_S + 0.25) * 1000);
  }

  /**
   * Đi từ SAU màn hình ra trước (như phần Bảng giá ở Home: máy quay lùi ra xuyên qua tấm phẳng): bắt đầu ở SÁT / SAU máy quay
   * = phóng rất to quanh giữa màn hình (thứ ở xa giữa thì văng ra ngoài mép) + trong suốt → lùi ra xa, thu về đúng chỗ, rõ dần.
   */
  private async emerge(sel: string, delay = 0): Promise<void> {
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;
    const { shown, hidden, far } = this.around(sel);
    gsap.killTweensOf([...hidden, ...shown.map((s) => s.el)]);
    gsap.set(hidden, { clearProps: 'transform,opacity' });
    for (const { el, dx, dy, d } of shown) {
      const at = delay + (d / far) * 0.15;
      // phóng quanh tâm màn hình: điểm cách tâm v → cách tâm v·NEAR (dx, dy = tâm màn hình − tâm phần tử)
      gsap.set(el, { x: -dx * (NEAR - 1), y: -dy * (NEAR - 1), scale: NEAR, opacity: 0 });
      this.motion.add(gsap.to(el, { x: 0, y: 0, scale: 1, duration: EMERGE_S, delay: at, ease: 'power3.out', clearProps: 'transform' }));
      // sát máy quay thì mờ, lùi ra xa mới rõ
      this.motion.add(gsap.to(el, { opacity: 1, duration: EMERGE_S * 0.75, delay: at + EMERGE_S * 0.1, ease: 'power1.inOut', clearProps: 'opacity' }));
    }
    this.fxWait.set(false);
  }

  /** Ảnh trong lưới hiện lần lượt. */
  private async animateTiles(): Promise<void> {
    if (prefersReducedMotion()) return;
    if (this.fx()) {
      await new Promise(requestAnimationFrame);
      return this.emerge(TILES);
    }
    const { gsap } = await loadGsap();
    await new Promise(requestAnimationFrame);
    if (this.motion.destroyed) return;
    const tiles = this.host.nativeElement.querySelectorAll('.tile, .folder');
    if (tiles.length) this.motion.add(gsap.fromTo(tiles, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.45, stagger: { each: 0.03, amount: 0.8 }, ease: 'power2.out', clearProps: 'transform,opacity' }));
  }

  /** Khung ảnh mờ "thở" nhẹ trong lúc tải (GSAP, chỉ opacity). */
  private async pulseSkeleton(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    await new Promise(requestAnimationFrame);
    if (this.motion.destroyed) return;
    const els = this.host.nativeElement.querySelectorAll('.sk');
    if (els.length) this.motion.add(gsap.fromTo(els, { opacity: 0.45 }, { opacity: 1, duration: 0.8, ease: 'sine.inOut', repeat: -1, yoyo: true, stagger: 0.08 }));
  }

  /** Cửa sổ ghi chú hiện ra (GSAP). */
  private async animateNote(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    await new Promise(requestAnimationFrame);
    const wrap = this.host.nativeElement.querySelector('.note-wrap');
    const box = this.host.nativeElement.querySelector('.note-dialog');
    if (!wrap || !box) return;
    gsap.fromTo(wrap, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'power2.out' });
    gsap.fromTo(box, { opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1, duration: 0.35, ease: 'power3.out', clearProps: 'transform' });
  }

  /** Cờ vừa gắn bật lên nhanh (GSAP, chỉ transform + opacity). */
  private async popFlags(ids: string[]): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    await new Promise(requestAnimationFrame);
    const els = ids
      .map((id) => this.host.nativeElement.querySelector(`.flag-mark[data-flag="${CSS.escape(id)}"]`))
      .filter((x): x is Element => !!x);
    if (els.length) gsap.fromTo(els, { scale: 0.3, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.22, ease: 'back.out(2.5)', clearProps: 'transform,opacity' });
  }

  /** Ảnh phóng to mở / đóng / chuyển ảnh. */
  private async animate(kind: 'open' | 'close' | 'next' | 'prev'): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    await new Promise(requestAnimationFrame);
    const box = this.host.nativeElement.querySelector<HTMLElement>('.lightbox');
    const img = this.host.nativeElement.querySelector<HTMLElement>('.lb-frame');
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

/** Các bước hướng dẫn lần đầu. */
type HintKind = 'grid' | 'viewer' | 'flagTab' | 'note';
const HINTS_KEY = 'gallery-hints';
function readSeenHints(): Set<HintKind> {
  try {
    const v = JSON.parse(localStorage.getItem(HINTS_KEY) ?? '[]');
    return new Set(Array.isArray(v) ? v : []);
  } catch {
    return new Set();
  }
}

/** Bật lại hiệu ứng hố đen của trang Ảnh của bạn (máy tính). Hiện TẮT: giao diện đơn giản. */
const GALLERY_FX = false;

/** Hỏi /api/gallery thông tin kho ảnh: kiểm tra mã khách vừa nhập ({ code }) hoặc token đã lưu trên máy ({ token }). */
async function fetchGallery(by: { code: string } | { token: string }): Promise<State> {
  try {
    const res = await fetch(`/api/gallery?${new URLSearchParams(by)}`, { signal: AbortSignal.timeout(20000) });
    if (res.status === 404) return { status: 'notfound' };
    if (!res.ok) return { status: 'error' };
    return { status: 'ok', gallery: (await res.json()) as Gallery };
  } catch {
    return { status: 'error' };
  }
}

/** Máy tính: thời gian máy quay lao vào tâm hố đen khi vào trang (giây). */
const CAM_IN_S = 1.8;
/** Thời gian 1 mảnh bị hút vào tâm / đi từ sau màn hình ra (giây). */
const SUCK_S = 0.6;
const EMERGE_S = 1.1;
/** Rời Ảnh của bạn về Home: máy quay bay ra tiếp sau khi hút xong (giây). */
const HOME_OUT_S = 1.4;
/** Lúc bắt đầu xuất hiện: to gấp NEAR lần (đang ở sát máy quay). */
const NEAR = 3;
/** Những gì đổi khi đổi thư mục / tab (bên trong .swap). */
const SWAP_ALL = '.swap .flag-head, .swap .state, .swap .fcell, .swap .bar-wrap, .swap .folder-line, .swap .folder-block > .eyebrow, .swap .folder, .swap .sk-row, .swap .tile';
/** Mọi thứ đang thấy khi rời trang. */
const LEAVE_ALL = `.title-row, .vtabs, .entry-card, ${SWAP_ALL}`;
/** Hiện khi danh sách ảnh của thư mục tải xong. */
const TILES = '.swap .folder-line, .swap .folder-block > .eyebrow, .swap .folder, .swap .state, .swap .tile';
