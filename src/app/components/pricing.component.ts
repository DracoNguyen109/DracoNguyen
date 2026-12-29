import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, untracked } from '@angular/core';
import { projectCategory, sameCategory } from '../shared/category-link';
import { NgTemplateOutlet } from '@angular/common';
import { PortfolioService } from '../services/portfolio.service';
import { vnd } from '../shared/money';
import { PlainPipe, RichPipe } from '../shared/rich-text';
import { RevealDirective } from '../animations/reveal.directive';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { PricingCategory } from '../data/portfolio.data';
import { loadAnime, loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';
import { BookingFormComponent, BookingState, extraPrice, serviceName } from './booking-form.component';
import { useMobileUi, useOrbitMode } from '../shared/orbit';
import { FitTextDirective } from '../shared/fit-text.directive';
import { TabLineDirective } from '../shared/ui-motion';


/** Thẻ gói hẹp nhất còn dễ đọc + khoảng cách giữa các thẻ (khớp CSS .row gap). */
const CARD_MIN = 250;
const GAP = 28;

@Component({
  selector: 'app-pricing',
  imports: [TabLineDirective, EditTargetDirective, RichPipe, PlainPipe, RevealDirective, NgTemplateOutlet, BookingFormComponent, FitTextDirective],
  template: `
    <section id="pricing" class="section" appEdit="pricing:intro,note,noteInfo" appEditLabel="mục Bảng giá" appEditAdd="pricing/categories" appEditAddLabel="Thêm loại gói">
      <div class="container">
        <!-- đầu mục: tiêu đề bên TRÁI; nút loại gói bên PHẢI, lời dẫn nằm ngay DƯỚI hàng nút (cả máy tính lẫn điện thoại) -->
        <div class="top">
        <header class="section-head">
          <h2 class="section-title" appReveal><span [innerHTML]="pr().title | rich"></span></h2>
        </header>
        <div class="side">
        @if (cats().length > 1) {
          <!-- điện thoại: luôn 1 hàng vừa trang, tên dài thì cả hàng cùng co chữ (giống Dự án) -->
          <div class="pills" role="tablist" appTabLine appReveal appFit="row" [fitOn]="mobile()">
            @for (c of cats(); track $index) {
              <button type="button" class="pill" role="tab" [class.active]="$index === active()" [attr.aria-selected]="$index === active()"
                [appEdit]="'pricing/categories/' + $index" appEditLabel="loại gói" [appEditAdd]="'pricing/categories/' + $index + '/plans'" appEditAddLabel="Thêm gói chụp"
                (click)="pick($index)"><span [innerHTML]="(c.name || '—') | rich"></span></button>
            }
          </div>
        } @else if (current()?.name) {
          <h3 class="cat" appReveal [appEdit]="'pricing/categories/0'" appEditLabel="loại gói" appEditAdd="pricing/categories/0/plans" appEditAddLabel="Thêm gói chụp"><span [innerHTML]="current()!.name | rich"></span></h3>
        }
        <!-- máy tính: lời dẫn ngay dưới hàng nút loại gói, canh phải -->
        @if (pr().intro && !mobile()) {
          <p class="side-intro" appReveal [revealDelay]="0.1"><span [innerHTML]="pr().intro | rich"></span></p>
        }
        </div>
        <!-- điện thoại: lời dẫn nằm DƯỚI hàng nút loại gói, nhỏ, 1 dòng, canh giữa -->
        @if (mobile() && pr().intro) {
          <div class="m-intro" appFit><p data-fit><span [innerHTML]="pr().intro | rich"></span></p></div>
        }
        </div>
        <!-- Đặt lịch là 1 phần của Bảng giá: bấm "Chọn gói" → các gói khác bị hút vào hố đen, gói đang chọn dời sang PHẢI,
             thẻ đặt lịch bay vào từ TRÁI. "Chọn gói khác" → thẻ đặt lịch bị hút, các gói bay vào lại. -->
        <div class="plans" appReveal appFit [fitOn]="mobile()">
          @if (bookIdx() === null) {
            @for (row of rows(); track $index) {
              <!-- điện thoại: 1 dãy VUỐT NGANG (lộ 1 phần gói kế bên phải, không thanh cuộn, không lặp vòng) -->
              <div class="row" [class.dense]="row.length > 3 && !mobile()" [class.strip]="mobile()" (scroll)="onStripScroll($event)">
                @for (i of row; track i) {
                  <ng-container *ngTemplateOutlet="planTpl; context: { $implicit: current()!.plans[i], i: i }" />
                }
              </div>
              @if (mobile() && mouse && row.length > 1) {
                <!-- màn dọc trên máy tính (chuột, không vuốt được): mũi tên ‹ › 2 bên dãy để sang gói trước / kế -->
                <button type="button" class="strip-nav prev ico-btn" [disabled]="stripAt() === 'start'" (click)="stepStrip(-1)" aria-label="Gói trước"><span class="ico ico-prev" aria-hidden="true"></span></button>
                <button type="button" class="strip-nav next ico-btn" [disabled]="stripAt() === 'end'" (click)="stepStrip(1)" aria-label="Gói kế"><span class="ico ico-next" aria-hidden="true"></span></button>
              }
            }
          } @else {
            <div class="book">
              @if (mobile()) {
                <!-- điện thoại: không hiện lại gói đang chọn, chỉ có thẻ đặt lịch + chữ "Chọn gói khác" phía trên -->
                <button type="button" class="back" (click)="backToPlans()"><span class="chev" aria-hidden="true">‹</span> <span [innerHTML]="d().booking.chosenLabel | rich"></span></button>
              }
              <app-booking-form class="book-form" [plan]="current()!.plans[bookIdx()!]" />
              @if (!mobile()) {
                <div class="book-plan" [class.dense]="bookDense()">
                  <ng-container *ngTemplateOutlet="planTpl; context: { $implicit: current()!.plans[bookIdx()!], i: bookIdx()! }" />
                </div>
              }
            </div>
          }
        </div>
        <ng-template #planTpl let-plan let-i="i">
          <article class="plan glass dense" [attr.data-plan]="i" [class.highlighted]="plan.highlighted" [appEdit]="'pricing/categories/' + active() + '/plans/' + i" appEditLabel="gói chụp">
            @if (plan.badge) {
              <span class="badge"><span [innerHTML]="plan.badge | rich"></span></span>
            }
            <h3 class="name" data-fit><span [innerHTML]="plan.name | rich"></span></h3>
            <!-- các phần LUÔN có mặt (trống thì cao 0) → mỗi phần chung 1 hàng lưới với các gói cùng dãy (subgrid):
                 gói thiếu / ngắn hơn vẫn chừa chỗ y như gói dài, mọi phần thẳng hàng -->
            @if (plan.oldPrice) {
              <p class="old-price"><s [innerHTML]="vnd(plan.oldPrice) | rich"></s></p>
            } @else {
              <p class="old-price none" aria-hidden="true"></p>
            }
            <div class="price">
              <span class="amount"><span [innerHTML]="vnd(plan.price) | rich"></span></span>
              <span class="unit"><span [innerHTML]="plan.unit | rich"></span></span>
            </div>
            <p class="desc" [class.none]="!plan.description"><span [innerHTML]="plan.description | rich"></span></p>
            <ul class="feats">
              @for (f of plan.features; track $index) {
                <li [class.bright]="f.bright"><span [innerHTML]="f.text | rich"></span></li>
              }
            </ul>
            <!-- thêm giờ chụp: hàng riêng (các gói cùng dãy bắt đầu cùng độ cao); mỗi tuỳ chọn 1 dòng -->
            <ul class="extras" [class.none]="!plan.extraTimes.length">
              @if (plan.extraTimes.length === 1 && !plan.extraTimes[0].note) {
                <!-- chỉ 1 tuỳ chọn, không ghi chú: cùng hàng "Thêm giờ chụp:", giá canh phải -->
                <li class="extra extra-head x-line"><span class="hourglass" aria-hidden="true"></span><span><span [innerHTML]="d().booking.extraTitle | rich"></span>:</span><span class="x-price">{{ priceOf(plan.extraTimes[0].price) }}{{ d().booking.extraUnit }}</span></li>
              } @else if (plan.extraTimes.length) {
                <li class="extra extra-head"><span class="hourglass" aria-hidden="true"></span><span [innerHTML]="d().booking.extraTitle | rich"></span></li>
                @for (x of plan.extraTimes; track $index) {
                  <li class="extra x-line"><span class="x-note" [innerHTML]="x.note | rich"></span><span class="x-price">{{ priceOf(x.price) }}{{ d().booking.extraUnit }}</span></li>
                }
              }
            </ul>
            @if (bookIdx() === i) {
              <!-- gói đang chọn: bấm để quay lại chọn gói khác -->
              <button type="button" class="btn keep-pill" (click)="backToPlans()"><span [innerHTML]="d().booking.chosenLabel | rich"></span></button>
            } @else {
              <button type="button" class="btn keep-pill" (click)="choose(i)">
                <span [innerHTML]="plan.buttonLabel | rich"></span>
              </button>
            }
          </article>
        </ng-template>
        @if (pr().note) {
          <div class="note-wrap">
            <p class="note"><span [innerHTML]="pr().note | rich"></span>
              @if (infoLines().length) {
                <!-- chữ i trong vòng tròn cuối câu: bấm → cửa sổ nhỏ (nội dung sửa ở admin: Chi tiết ghi chú) -->
                <button type="button" class="info-btn" [class.on]="infoOpen()" [attr.aria-label]="pr().noteInfoLabel | plain" [attr.aria-expanded]="infoOpen()" (click)="toggleInfo($event)"><span aria-hidden="true">i</span></button>
              }
            </p>
            @if (infoOpen()) {
              <div class="info-pop glass dense" role="dialog" [attr.aria-label]="pr().noteInfoLabel | plain" (click)="$event.stopPropagation()">
                @for (line of infoLines(); track $index) {
                  @if (line) {
                    <p><span [innerHTML]="line | rich"></span></p>
                  } @else {
                    <span class="gap" aria-hidden="true"></span>
                  }
                }
              </div>
            }
          </div>
        }
      </div>
    </section>
  `,
  styles: `
    /* Nút loại gói (giống nút thể loại ở Dự án): 1 lần chỉ hiện các gói của 1 loại */
    .top { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px 40px; flex-wrap: wrap; margin-bottom: 48px; }
    .top .section-head { text-align: left; margin: 0; max-width: 640px; }
    .pills { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; margin: 6px 0 0; }
    .top .cat { margin: 6px 0 0; }
    /* cột phải: hàng nút loại gói, lời dẫn ngay dưới (cách 16px, như dòng "Chọn thể loại" ở Dự án) */
    .side { display: flex; flex-direction: column; align-items: flex-end; gap: 16px; min-width: 0; }
    .side-intro { margin: 0; max-width: 560px; color: var(--muted); font-size: 0.95rem; text-align: right; }
    /* giao diện điện thoại: giữ bố cục cũ (nút rồi lời dẫn nhỏ 1 dòng) */
    :host-context(html.m-ui) .side { display: contents; }
    @media (max-width: 720px) {
      .top { flex-direction: column; margin-bottom: 32px; }
      .side { align-items: flex-start; }
      .side-intro { text-align: left; }
      /* nhiều loại gói: 1 hàng vuốt ngang, canh trái (không rớt dòng lộn xộn) */
      .pills { justify-content: flex-start; flex-wrap: nowrap; overflow-x: auto; max-width: 100%; scrollbar-width: none; margin-top: 0; padding-bottom: 2px; }
      .pills::-webkit-scrollbar { display: none; }
      .pill { flex: none; }
      /* thẻ hẹp: "Thêm giờ chụp:" + giá không đủ 1 hàng → giá xuống hàng dưới, vẫn canh phải (không gãy chữ) */
      li.x-line { flex-wrap: wrap; row-gap: 4px; }
      li.extra-head.x-line > span:not(.x-price):not(.hourglass) { white-space: nowrap; }
    }
    /* nút loại gói: chỉ chữ (không viên nang); đang chọn = chữ sáng nhấp nháy + gạch dưới */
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
      transition: border-color var(--ease-ui), color var(--ease-ui), box-shadow var(--ease-ui);
    }
    .pill:hover { color: var(--text); border-color: var(--border-ghost); }
    .pill.active { color: var(--text); text-shadow: var(--neon); }
    .pill.active::after { content: ''; position: absolute; left: var(--pad-x); right: var(--pad-x); bottom: 2px; height: 1px; background: var(--toggle-line); box-shadow: var(--toggle-line-glow); }
    .cat {
      margin: 8px 0 40px;
      text-align: center;
      font-family: var(--font-display);
      font-size: clamp(1rem, 1.8vw, 1.25rem);
      font-weight: 400;
      letter-spacing: 0.08em;
      color: var(--text);
      text-transform: uppercase;
    }
    /* Bố cục theo số gói: 1 · 2 · 3 · 2-2 · 3-2 · 3-3 (mỗi hàng tối đa 3, hàng sau xuống dòng, canh giữa) */
    /* khung rộng hơn nội dung thường để 4–5 gói vừa 1 hàng khi màn đủ rộng */
    .container { max-width: 1560px; }
    .plans { display: grid; gap: 28px; }
    /* 1 dãy gói = lưới 7 hàng; mỗi thẻ chiếm cả 7 hàng và dùng chung các hàng đó (subgrid)
       → tên, giá gốc, giá, mô tả, quyền lợi, thêm giờ, nút của mọi gói cùng dãy luôn thẳng hàng */
    .row {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 360px);
      grid-template-rows: repeat(7, auto);
      justify-content: center;
      column-gap: 28px;
    }
    .plan {
      min-width: 0;
      position: relative;
      display: grid;
      grid-row: span 7;
      grid-template-rows: subgrid;
      row-gap: 0;
      padding: 40px 32px 32px;
    }
    /* thẻ gói đang đặt lịch (không nằm trong dãy): tự chia hàng, phần quyền lợi giãn ra để nút ở đáy */
    .book-plan .plan { grid-template-rows: auto auto auto auto 1fr auto auto; }
    .none { margin: 0 !important; padding: 0 !important; border: 0 !important; }
    /* Gói nổi bật: nền gradient tím (tối trên → sáng dưới) + viền tím + quầng tím rõ */
    .plan.highlighted {
      background: var(--plan-hot-bg), var(--glass-lite);
      border-color: var(--plan-hot-border);
      box-shadow: var(--glass-shadow), var(--glow-strong), inset 0 0 0 1px var(--primary-soft);
    }
    .badge {
      position: absolute;
      top: -13px;
      left: 28px;
      padding: 4px 14px;
      border-radius: 999px;
      font-size: 0.75rem;
      font-weight: 600;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      background: var(--text);
      color: #000;
    }
    /* hàng 4–5 gói: thẻ gọn hơn */
    .row.dense .plan, .book-plan.dense .plan { padding: 36px 22px 26px; }
    .row.dense .name, .book-plan.dense .name { font-size: clamp(1.1rem, 1.4vw, 1.4rem); }
    .row.dense .amount, .book-plan.dense .amount { font-size: clamp(1.3rem, 1.8vw, 1.7rem); }
    .plan.highlighted .badge { background: var(--primary); color: var(--text); box-shadow: var(--glow); }
    /* Tên gói: to, nổi */
    .name {
      margin: 0 0 18px;
      font-family: var(--font-display);
      font-size: clamp(1.3rem, 2vw, 1.65rem);
      font-weight: 400;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--text);
      line-height: 1.2;
    }
    .plan.highlighted .name { color: var(--primary-light); }
    /* giá gốc (giảm giá): nhỏ, xám, gạch ngang mảnh 1px nhưng sáng hơn số (không che số), nằm giữa tên gói và giá */
    .old-price { margin: -8px 0 4px; font-family: var(--font-display); font-size: 1.05rem; font-weight: 400; letter-spacing: 0.02em; line-height: 1.3; color: var(--muted); }
    .old-price s { white-space: nowrap; font-variant-numeric: tabular-nums; text-decoration: line-through; text-decoration-color: var(--price-strike); text-decoration-thickness: 1px; }
    .price { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
    .amount { font-family: var(--font-display); font-size: clamp(1.5rem, 2.6vw, 2rem); font-weight: 300; letter-spacing: 0.02em; white-space: nowrap; font-variant-numeric: tabular-nums; } /* số tiền không bao giờ tách "500.000" / "đ" */
    .unit { color: var(--muted); }
    .desc { color: var(--muted); margin: 12px 0 0; }
    ul { list-style: none; display: flex; flex-direction: column; gap: 10px; }
    /* quyền lợi: đường ngang phía trên */
    .feats { margin: 20px 0 0; padding: 20px 0 0; border-top: 1px solid var(--border); }
    /* thêm giờ chụp: cách quyền lợi cuối 1 dòng; đường ngang phía dưới (giữa thêm giờ và nút chọn gói) */
    .extras { margin: 0 0 24px; padding: 1.5em 0 24px; border-bottom: 1px solid var(--border); }
    .extras.none { margin: 0 0 24px !important; padding: 24px 0 0 !important; border-bottom: 1px solid var(--border) !important; } /* không có thêm giờ: vẫn giữ đường ngang trên nút */
    li { padding-left: 26px; position: relative; }
    li::before {
      content: '✓';
      position: absolute;
      left: 0;
      color: var(--label);
      font-weight: 600;
    }
    /* dòng được tick: cả câu + dấu ✓ sáng tím */
    .plan li.bright { color: var(--primary-light); text-shadow: var(--line-bright-glow); }
    .plan li.bright::before { color: var(--tick-bright); text-shadow: var(--tick-bright-glow); }
    /* thêm giờ chụp: không dấu ✓, không tô sáng; dòng đầu có icon đồng hồ cát ở cột dấu ✓, cách quyền lợi cuối 1 dòng */
    li.extra::before { content: none; }
    /* dòng thêm giờ: ghi chú canh trái, giá canh phải */
    li.x-line { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 12px; }
    /* cụm giá "75.000đ/30 phút" luôn liền nhau; thiếu chỗ thì xuống dòng và canh TRÁI thẳng chữ nhãn ở trên
       (space-between: còn 1 mục trên dòng thì nằm ở đầu dòng) */
    /* "Thêm giờ chụp:" không bao giờ gãy chữ; thiếu chỗ thì giá xuống hàng dưới, vẫn canh phải */
    li.extra-head.x-line > span:not(.x-price):not(.hourglass) { white-space: nowrap; }
    .x-price { white-space: nowrap; font-variant-numeric: tabular-nums; }
    .hourglass {
      position: absolute;
      left: 0;
      top: 0.2em;
      width: 1em;
      height: 1em;
      background: var(--label);
      -webkit-mask: url('/icons/hourglass.png') center / contain no-repeat;
      mask: url('/icons/hourglass.png') center / contain no-repeat;
    }
    .btn { text-align: center; }
    /* Máy tính, trang dạng slide, màn THẤP (< 900px): thẻ gói co khoảng cách + chữ theo chiều cao màn hình để thấy được
       nhiều thẻ hơn (tới nút "Chọn gói"); chữ thân thẻ không dưới 0.8125rem. Màn cao giữ nguyên. */
    @media (max-height: 899px) {
      :host-context(html.deck-mode) .top { margin-bottom: clamp(20px, 4.5vh, 48px); }
      :host-context(html.deck-mode) .plan { font-size: clamp(0.8125rem, 0.2rem + 1.65vh, 1rem); line-height: 1.4; }
      :host-context(html.deck-mode) .row .plan,
      :host-context(html.deck-mode) .book-plan .plan { padding: clamp(22px, 4.6vh, 40px) clamp(18px, 1.8vw, 32px) clamp(16px, 3.6vh, 32px); }
      :host-context(html.deck-mode) .name { margin-bottom: clamp(6px, 1.8vh, 18px); font-size: clamp(1.05rem, 0.4rem + 1.9vh, 1.65rem); }
      :host-context(html.deck-mode) .amount { font-size: clamp(1.25rem, 0.5rem + 2.3vh, 2rem); }
      :host-context(html.deck-mode) .old-price { font-size: clamp(0.9rem, 0.3rem + 1.4vh, 1.05rem); margin-top: -4px; }
      :host-context(html.deck-mode) .desc { margin-top: clamp(4px, 1.2vh, 12px); }
      :host-context(html.deck-mode) .feats { margin-top: clamp(10px, 2.2vh, 20px); padding-top: clamp(10px, 2.2vh, 20px); }
      :host-context(html.deck-mode) ul { gap: clamp(4px, 1vh, 10px); }
      :host-context(html.deck-mode) .extras { margin-bottom: clamp(10px, 2.6vh, 24px); padding-top: clamp(10px, 2.4vh, 1.5em); padding-bottom: clamp(10px, 2.6vh, 24px); }
      :host-context(html.deck-mode) .extras.none { margin-bottom: clamp(10px, 2.6vh, 24px) !important; padding-top: clamp(10px, 2.6vh, 24px) !important; }
      :host-context(html.deck-mode) .btn.keep-pill { min-height: 38px; }
    }
    /* Đang đặt lịch: thẻ đặt lịch bên trái, gói đang chọn bên phải */
    .book { display: grid; grid-template-columns: minmax(0, 560px) auto; justify-content: center; align-items: stretch; gap: 28px; } /* thẻ đặt lịch cao bằng thẻ gói */
    .book-form { display: block; min-width: 0; }
    .book-plan { display: flex; min-width: 0; }
    .book-plan .plan { flex: none; } /* rộng / cao đặt bằng JS = đúng cỡ thẻ lúc còn trong danh sách gói */
    .note { color: var(--muted); font-size: 0.9rem; margin: 32px 0 0; text-align: center; }
    /* ⓘ cuối dòng ghi chú: chữ i nhỏ trong vòng tròn mảnh; bấm → cửa sổ nhỏ phía trên */
    .note-wrap { position: relative; }
    .info-btn {
      position: relative;
      /* căn theo TÂM vòng tròn (middle = giữa chữ thường của câu), nhích lên 0.09em → tâm ngang giữa chiều cao chữ
         (không dùng đường chân: nút <button> lấy đường chân theo chữ i bên trong → vòng tròn bị tụt xuống) */
      display: inline-block;
      box-sizing: border-box;
      width: 1.1em;
      height: 1.1em;
      margin-left: 0.35em;
      padding: 0;
      vertical-align: middle;
      top: -0.09em;
      border: 1px solid currentColor;
      border-radius: 50%;
      background: none;
      color: var(--muted);
      font: inherit;
      line-height: 1;
      cursor: pointer;
      transition: color var(--ease-ui), box-shadow var(--ease-ui);
    }
    /* vùng bấm rộng hơn hình tròn (dễ chạm trên điện thoại) */
    /* chữ i đơn giản (font thân bài, đứng, không chân); line-height 1 → tâm chữ trùng tâm vòng tròn */
    .info-btn span { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; font-family: var(--font-body); font-size: 0.72em; font-weight: 600; font-style: normal; line-height: 1; }
    .info-btn::before { content: ''; position: absolute; left: 50%; top: 50%; width: 44px; height: 44px; transform: translate(-50%, -50%); } /* vùng bấm 44 × 44 (nút nhìn thấy vẫn nhỏ) */
    .info-btn:hover, .info-btn.on { color: var(--text); box-shadow: var(--glow); }
    .info-btn:focus-visible { outline: 2px solid var(--text); outline-offset: 3px; }
    .info-pop {
      position: absolute;
      --pop-w: min(360px, calc(100vw - 32px));
      left: 50%;
      bottom: calc(100% + 12px);
      z-index: 5;
      width: var(--pop-w); /* hộp nhỏ gọn; nội dung dài thì cuộn trong hộp */
      margin-left: calc(var(--pop-w) / -2); /* canh giữa dòng ghi chú (không dùng translate: anime.js đặt transform) */
      max-height: min(220px, 45vh);
      overflow-y: auto;
      overscroll-behavior: contain;
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
      padding: 16px 18px;
      border-radius: 16px;
      text-align: left;
      color: var(--text);
      font-size: 0.88rem;
      line-height: 1.55;
    }
    .info-pop p { margin: 0; }
    .info-pop .gap { display: block; height: 0.6em; }
    :host-context(html.m-ui) .info-pop { background: var(--nav-bg-solid); }

    /* ===== Điện thoại: dãy gói VUỐT NGANG (mỗi gói ~82% bề ngang → lộ 1 phần gói kế), dừng đúng mép gói, không thanh cuộn ===== */
    :host-context(html.m-ui) .row.strip {
      grid-auto-columns: min(82%, 340px);
      justify-content: start;
      column-gap: 14px;
      margin-inline: -24px; /* tràn ra 2 mép màn hình (bù padding .container) */
      /* cuộn ngang thì trên / dưới cũng bị cắt → chừa đủ chỗ cho quầng sáng gói nổi bật (--glow-strong 48px),
         margin âm bù lại để bố cục không đổi (fitStrip() trừ cả padding lẫn margin) */
      padding: 52px 24px 52px;
      margin-block: -36px -40px;
      overflow-x: auto;
      overflow-y: hidden;
      scroll-snap-type: x mandatory;
      scroll-padding-inline: 24px;
      overscroll-behavior-x: contain;
      scrollbar-width: none;
    }
    :host-context(html.m-ui) .row.strip::-webkit-scrollbar { display: none; }
    /* vùng chừa cho quầng sáng tràn lên / xuống phần bên cạnh: trong suốt với cú bấm, chỉ thẻ gói nhận bấm / vuốt */
    :host-context(html.m-ui) .row.strip { pointer-events: none; }
    :host-context(html.m-ui) .row.strip > * { pointer-events: auto; }
    /* mũi tên ‹ › (màn dọc trên máy tính): tròn trong suốt, nằm giữa chiều cao dãy, đè lên 2 mép (giống ảnh phóng to Dự án) */
    .plans { position: relative; }
    .strip-nav {
      position: absolute;
      top: 50%;
      z-index: 3;
      width: 48px;
      height: 48px;
      margin-top: -24px;
      padding: 0;
      border: 1px solid var(--border);
      border-radius: 50%;
      background: var(--nav-bg-solid);
      color: var(--text);
      font: inherit;
      font-size: 1.7rem;
      line-height: 1;
      cursor: pointer;
      transition: border-color var(--ease-ui), opacity var(--ease-ui);
    }
    .strip-nav:hover { border-color: var(--border-strong); }
    .strip-nav:disabled { opacity: 0; pointer-events: none; }
    .strip-nav.prev { left: -12px; }
    .strip-nav.next { right: -12px; }
    :host-context(html.m-ui) .row.strip .plan { scroll-snap-align: start; }
    /* gói luôn nằm GỌN trong vùng thấy được (dưới thanh menu): --k (≤ 1, fitStrip()) co chữ + khoảng cách của thẻ;
       --k = 1 giữ nguyên cỡ cũ */
    :host-context(html.m-ui) .row.strip .plan { font-size: calc(1rem * var(--k, 1)); padding: calc(40px * var(--k, 1)) calc(32px * var(--k, 1)) calc(32px * var(--k, 1)); }
    :host-context(html.m-ui) .row.strip .name { font-size: calc(1.3rem * var(--k, 1)); margin-bottom: calc(18px * var(--k, 1)); }
    :host-context(html.m-ui) .row.strip .old-price { font-size: calc(1.05rem * var(--k, 1)); }
    :host-context(html.m-ui) .row.strip .amount { font-size: calc(1.5rem * var(--k, 1)); }
    :host-context(html.m-ui) .row.strip .desc { margin-top: calc(12px * var(--k, 1)); }
    :host-context(html.m-ui) .row.strip ul { gap: calc(10px * var(--k, 1)); }
    :host-context(html.m-ui) .row.strip .feats { margin-top: calc(20px * var(--k, 1)); padding-top: calc(20px * var(--k, 1)); }
    :host-context(html.m-ui) .row.strip .extras { margin-bottom: calc(24px * var(--k, 1)); padding-bottom: calc(24px * var(--k, 1)); }
    :host-context(html.m-ui) .row.strip .btn { padding-block: calc(12px * var(--k, 1)); }

    /* ===== Giao diện điện thoại (html.m-ui) =====
       Tiêu đề canh giữa · nút loại gói 1 hàng (co chữ chung) · lời dẫn nhỏ 1 dòng dưới hàng nút · gói xếp 2-2, chữ nhỏ
       để 1 hàng 2 gói vừa 1 màn hình · chọn gói → chỉ còn thẻ đặt lịch + "Chọn gói khác" phía trên. */
    :host-context(html.m-ui) .top { flex-direction: column; align-items: stretch; gap: 14px; margin-bottom: 22px; }
    :host-context(html.m-ui) .top .section-head { text-align: center; max-width: none; }
    :host-context(html.m-ui) .pills { width: 100%; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; justify-content: safe center; /* chữ ≥ 0.75rem không vừa → vuốt ngang, không cắt mép trái */ gap: calc(6px * var(--fit, 1)); margin: 0; padding: 0; }
    @media (pointer: coarse) { .pill { min-height: 44px; } } /* cảm ứng: nút thể loại cao ≥ 44px */
    :host-context(html.m-ui) .pill { --pad-x: calc(14px * var(--fit, 1)); flex: none; white-space: nowrap; padding: calc(8px * var(--fit, 1)) var(--pad-x); font-size: max(0.75rem, calc(0.85rem * var(--fit, 1))); }
    .m-intro { width: 100%; }
    .m-intro p { margin: 0; text-align: center; color: var(--muted); font-size: max(0.75rem, calc(0.8rem * var(--fit, 1))); } /* ≥ 0.75rem; màn quá hẹp thì xuống dòng thay vì nhỏ hơn */
    :host-context(html.m-ui) .plans { gap: 20px; }
    :host-context(html.m-ui) .book { grid-template-columns: minmax(0, 1fr); gap: 10px; }
    .back {
      justify-self: start;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 2px;
      border: 0;
      background: none;
      color: var(--text);
      font: inherit;
      font-size: 1.05rem;
      font-weight: 500;
      cursor: pointer;
      transition: color var(--ease-ui);
    }
    .chev { display: inline-block; font-size: 1.4em; line-height: 1; }
    @media (max-width: 760px) {
      .book { grid-template-columns: minmax(0, 1fr); }
      .book-plan { order: -1; }
    }
    /* cảm ứng: "‹ Chọn gói khác" cao ≥ 44px */
    @media (pointer: coarse) { .back { min-height: 44px; } }
  `,
})
export class PricingComponent {
  readonly d = inject(PortfolioService).data;
  private readonly injector = inject(Injector);
  private readonly orbit = useOrbitMode();
  readonly mobile = useMobileUi();
  /** Gói đang đặt lịch (vị trí trong loại đang xem); null = đang xem danh sách gói. */
  readonly bookIdx = signal<number | null>(null);
  /** Gói đang chọn nằm trong hàng 4–5 gói (kiểu gọn) → bên phải vẫn giữ kiểu gọn, y hệt lúc trong danh sách. */
  readonly bookDense = computed(() => {
    const i = this.bookIdx();
    return i !== null && this.rows().some((r) => r.includes(i) && r.length > 3);
  });
  /** Đang chạy hiệu ứng đổi trạng thái → bỏ qua cú bấm mới. */
  private busy = false;
  private readonly state = inject(BookingState);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = useMotion();
  readonly pr = computed(() => this.d().pricing);
  /** Nội dung cửa sổ ⓘ: mỗi dòng gõ ở admin = 1 dòng (dòng trống = khoảng cách); trống hẳn = không có ⓘ. */
  readonly infoLines = computed(() => {
    const t = (this.pr().noteInfo ?? '').trim();
    return t ? t.split(/\r?\n/).map((l) => l.trim()) : [];
  });
  readonly infoOpen = signal(false);
  /** Đang mở cửa sổ ⓘ: bấm ra ngoài / Esc = đóng. */
  private closeInfo?: () => void;
  async toggleInfo(e: Event): Promise<void> {
    e.stopPropagation();
    if (this.infoOpen()) return this.closeInfo?.();
    this.infoOpen.set(true);
    const off = () => {
      this.infoOpen.set(false);
      document.removeEventListener('click', off);
      document.removeEventListener('keydown', key);
      this.closeInfo = undefined;
    };
    const key = (k: KeyboardEvent) => k.key === 'Escape' && off();
    this.closeInfo = off;
    document.addEventListener('click', off);
    document.addEventListener('keydown', key);
    // hiện ra nhẹ (anime.js: hiệu ứng tương tác nhỏ)
    await this.rendered();
    const pop = this.host.nativeElement.querySelector<HTMLElement>('.info-pop');
    if (!pop || !this.fx) return;
    const { animate } = await loadAnime();
    if (this.motion.destroyed || !pop.isConnected) return;
    this.motion.add(animate(pop, { opacity: [0, 1], translateY: [8, 0], scale: [0.96, 1], duration: 220, ease: 'outQuad' }));
  }
  readonly priceOf = extraPrice;
  readonly vnd = vnd;
  readonly cats = computed(() => this.pr().categories);
  /** Loại gói đang xem (mặc định loại đầu tiên). */
  private readonly picked = signal(0);
  readonly active = computed(() => Math.min(this.picked(), Math.max(0, this.cats().length - 1)));
  readonly current = computed<PricingCategory | undefined>(() => this.cats()[this.active()]);
  /** Khách bấm 1 thể loại ở Dự án → loại gói trùng tên được mở sẵn (không trùng / đang đặt lịch thì giữ nguyên). */
  private readonly followProjects = effect(() => {
    const name = projectCategory();
    if (!name) return;
    untracked(() => {
      const i = this.cats().findIndex((c) => sameCategory(c.name, name));
      if (i < 0 || i === this.active() || this.busy || this.bookIdx() !== null) return;
      this.picked.set(i);
    });
  });
  /** Bề rộng khung chứa các gói (đo bằng ResizeObserver) → số thẻ tối đa vừa 1 hàng. */
  private readonly width = signal(0);
  /**
   * Chia hàng theo số gói: còn đủ chỗ thì 4 / 5 gói nằm 1 hàng; không đủ thì 1 · 2 · 3 · 2-2 · 3-2 · 3-3
   * (nhiều hơn: mỗi hàng ≤ 3, chia đều, hàng trên nhiều hơn).
   */
  readonly rows = computed(() => {
    const n = this.current()?.plans.length ?? 0;
    // điện thoại: mọi gói chung 1 dãy vuốt ngang (.row.strip)
    if (this.mobile()) return [Array.from({ length: n }, (_, k) => k)];
    const fit = Math.max(1, Math.floor((this.width() + GAP) / (CARD_MIN + GAP)));
    if (n <= 5 && n <= fit) return [Array.from({ length: n }, (_, k) => k)];
    const per = Math.min(3, fit);
    const count = Math.ceil(n / per);
    const out: number[][] = [];
    let i = 0;
    for (let r = 0; r < count; r++) {
      const size = Math.ceil((n - i) / (count - r));
      out.push(Array.from({ length: size }, (_, k) => i + k));
      i += size;
    }
    return out;
  });


  constructor() {
    afterNextRender(() => {
      const el = this.host.nativeElement.querySelector('.plans');
      if (!el) return;
      const ro = new ResizeObserver((e) => this.width.set(Math.round(e[0].contentRect.width)));
      ro.observe(el);
      // font tải xong → đo lại 1 lần (chữ đổi font thì cao khác); KHÔNG đo lại khi lướt / resize
      document.fonts?.ready.then(() => this.mobile() && !this.motion.destroyed && ((this.stripK = 0), this.fitStrip()));
      this.destroyRef.onDestroy(() => ro.disconnect());
    });
  }
  private readonly destroyRef = inject(DestroyRef);

  /** Điện thoại: đo lại cỡ chữ dãy gói mỗi khi nội dung / loại gói / bề ngang đổi (sau khi Angular vẽ xong). */
  private readonly refit = effect(() => {
    this.current();
    this.bookIdx();
    if (!this.mobile()) return;
    afterNextRender(() => this.fitStrip(), { injector: this.injector });
  });
  /** Chiều cao vùng thấy được, đo 1 LẦN lúc vào web (lướt trang làm thanh địa chỉ co giãn → innerHeight đổi, không theo). */
  private stripAvail = 0;
  /** Cỡ chữ đã chốt (--k); chỉ nhỏ thêm khi loại gói khác không vừa, không bao giờ đổi khi lướt trang. */
  private stripK = 0;

  /**
   * Điện thoại: co chữ + khoảng cách các thẻ gói (biến --k trên dãy) để gói CAO NHẤT vẫn nằm trọn trong vùng thấy được
   * (từ dưới thanh menu tới đáy màn hình). Đủ chỗ thì --k = 1 (cỡ thường). Đo 3 lần vì phần cố định (nút, nhãn) không co theo.
   */
  private fitStrip(): void {
    const strip = this.host.nativeElement.querySelector<HTMLElement>('.row.strip');
    if (!strip) return;
    if (!this.stripAvail) {
      const bar = document.querySelector('app-navbar .inner')?.getBoundingClientRect().height ?? 0;
      const cs = getComputedStyle(strip);
      // chỗ thật sự chiếm trong trang = padding + margin (margin âm bù phần chừa cho quầng sáng)
      const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom);
      this.stripAvail = innerHeight - Math.max(bar, 52) - pad - 16;
    }
    const avail = this.stripAvail;
    // đã chốt rồi (loại gói khác): giữ nguyên nếu vẫn vừa, chỉ co thêm khi không vừa
    let k = this.stripK || 1;
    strip.style.setProperty('--k', k.toFixed(3));
    for (let n = 0; n < 3; n++) {
      const h = Math.max(...Array.from(strip.querySelectorAll<HTMLElement>('.plan')).map((el) => el.offsetHeight), 1);
      if (h <= avail + 0.5) break;
      k = Math.max(0.75, k * (avail / h)); // ≥ 0.75: chữ trong thẻ không nhỏ hơn 0.75rem (thẻ quá cao thì trang cuộn)
      strip.style.setProperty('--k', k.toFixed(3));
    }
    this.stripK = k;
  }
  private readonly cleanInfo = inject(DestroyRef).onDestroy(() => this.closeInfo?.());

  /** Có chuột (màn dọc trên máy tính): dãy gói dùng mũi tên ‹ › thay cho vuốt. */
  readonly mouse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: fine)').matches;
  /** Dãy đang ở đầu / cuối (ẩn mũi tên tương ứng). */
  readonly stripAt = signal<'start' | 'mid' | 'end'>('start');
  private stripRaf = 0;
  onStripScroll(e: Event): void {
    const strip = e.target as HTMLElement;
    cancelAnimationFrame(this.stripRaf);
    this.stripRaf = requestAnimationFrame(() => this.syncStripAt(strip));
  }
  private syncStripAt(strip: HTMLElement): void {
    const max = strip.scrollWidth - strip.clientWidth;
    this.stripAt.set(strip.scrollLeft <= 2 ? 'start' : strip.scrollLeft >= max - 2 ? 'end' : 'mid');
  }
  /** Mũi tên: trượt êm sang gói trước / kế (dừng đúng mép gói). */
  stepStrip(d: number): void {
    const strip = this.host.nativeElement.querySelector<HTMLElement>('.row.strip');
    const cards = Array.from(strip?.querySelectorAll<HTMLElement>('.plan') ?? []);
    if (!strip || !cards.length) return;
    const pad = parseFloat(getComputedStyle(strip).paddingLeft) || 0;
    const base = strip.getBoundingClientRect().left + pad - strip.scrollLeft;
    const lefts = cards.map((c) => c.getBoundingClientRect().left - base);
    // gói đang ở đầu dãy = gói có mép trái gần vị trí cuộn nhất
    let cur = 0;
    lefts.forEach((l, k) => Math.abs(l - strip.scrollLeft) < Math.abs(lefts[cur] - strip.scrollLeft) && (cur = k));
    const to = Math.max(0, Math.min(cards.length - 1, cur + d));
    strip.scrollTo({ left: lefts[to], behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
  }

  /** Điện thoại: đưa gói i vào đầu dãy vuốt ngang (tức thì); i = 0 → về đầu dãy. */
  private stripTo(i: number): void {
    const strip = this.host.nativeElement.querySelector<HTMLElement>('.row.strip');
    const el = strip?.querySelector<HTMLElement>(`.plan[data-plan="${i}"]`);
    if (!strip) return;
    const pad = parseFloat(getComputedStyle(strip).paddingLeft) || 0;
    strip.scrollTo({ left: el && i > 0 ? strip.scrollLeft + el.getBoundingClientRect().left - strip.getBoundingClientRect().left - pad : 0, behavior: 'instant' });
    this.syncStripAt(strip);
  }

  /** Có hiệu ứng (không bật "giảm chuyển động"). Gói chụp / thẻ đặt lịch KHÔNG bị hút: chỉ mờ đi / hiện ra. */
  private get fx(): boolean {
    return !prefersReducedMotion();
  }

  private q<T extends HTMLElement>(sel: string): T[] {
    return Array.from(this.host.nativeElement.querySelectorAll<T>(sel));
  }

  /** Chờ Angular vẽ xong thay đổi vừa đặt. */
  private rendered(): Promise<void> {
    return new Promise((r) => afterNextRender(() => r(), { injector: this.injector }));
  }

  /** Đổi loại gói: các gói đang hiện (hoặc thẻ đặt lịch + gói đang chọn) mờ đi, các gói của loại mới hiện ra. */
  async pick(i: number): Promise<void> {
    if (i === this.active() || this.busy) return;
    this.busy = true;
    this.wiggle?.kill();
    try {
      await this.fadeOut(this.bookIdx() === null ? this.q('.plan') : this.q('.book-form .form, .book-plan .plan, .book > .back'));
      this.picked.set(i);
      this.bookIdx.set(null);
      this.state.service.set('');
      await this.rendered();
      this.stripTo(0);
      await this.fadeIn(this.q('.plan'));
    } finally {
      this.busy = false;
    }
  }

  /** "Chọn gói": các gói còn lại mờ đi → gói đang chọn dời sang bên PHẢI → thẻ đặt lịch hiện ra bên trái. */
  async choose(i: number): Promise<void> {
    const plan = this.current()?.plans[i];
    if (!plan || this.busy) return;
    this.busy = true;
    try {
      this.state.service.set(serviceName(plan, this.current()?.name));
      const all = this.q('.plan');
      const mine = all.find((el) => el.dataset['plan'] === String(i));
      await this.fadeOut(all.filter((el) => el !== mine));
      const from = mine?.getBoundingClientRect();
      this.bookIdx.set(i);
      await this.rendered();
      // giữ NGUYÊN kích thước + tỉ lệ thẻ gói như lúc còn trong danh sách (máy tính; điện thoại để thẻ tự giãn theo màn)
      const picked = this.q('.book-plan .plan')[0];
      if (picked && from && this.orbit()) {
        picked.style.width = `${from.width}px`;
        picked.style.minHeight = `${from.height}px`;
      }
      // đổi opacity trên CHÍNH thẻ kính (không phải khối cha) → kính mờ hiện dần cùng thẻ, không bật đột ngột
      const form = this.q('.book-form .form, .book > .back');
      if (this.fx) form.forEach((el) => (el.style.opacity = '0'));
      await Promise.all([this.flip(this.q('.book-plan .plan')[0], from), this.fadeIn(form, 0.25)]);
      if (!this.orbit()) this.host.nativeElement.querySelector('.book')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      this.startWiggle();
    } finally {
      this.busy = false;
    }
  }

  /** Điện thoại: 5 giây sau khi hiện thẻ đặt lịch, dấu ‹ của "Chọn gói khác" nhúc nhích (lặp) để khách để ý. */
  private wiggle?: { kill(): unknown };
  private async startWiggle(): Promise<void> {
    this.wiggle?.kill();
    if (!this.mobile() || !this.fx) return;
    const { gsap } = await loadGsap();
    const el = this.host.nativeElement.querySelector('.back .chev');
    if (!el || this.motion.destroyed || this.bookIdx() === null) return;
    // nhẹ nhàng như mũi tên "sang phần kế" ở Home (deck-nav): trôi qua lại êm, không giật
    const tl = gsap.timeline({ delay: 5, repeat: -1, repeatDelay: 0.6 });
    tl.to(el, { x: -6, duration: 0.32, ease: 'sine.inOut', yoyo: true, repeat: 3 });
    this.wiggle = tl;
    this.motion.add(tl);
  }

  /** "Chọn gói khác": thẻ đặt lịch mờ đi, gói đang chọn về chỗ cũ, các gói khác hiện ra lại. */
  async backToPlans(): Promise<void> {
    const idx = this.bookIdx();
    if (idx === null || this.busy) return;
    this.busy = true;
    this.wiggle?.kill();
    try {
      await this.fadeOut(this.q('.book-form .form, .book > .back'));
      const from = this.q('.book-plan .plan')[0]?.getBoundingClientRect();
      this.bookIdx.set(null);
      await this.rendered();
      const all = this.q('.plan');
      const mine = all.find((el) => el.dataset['plan'] === String(idx));
      const others = all.filter((el) => el !== mine);
      if (this.fx) others.forEach((el) => (el.style.opacity = '0'));
      this.stripTo(idx); // điện thoại: dãy vuốt ngang mở lại đúng gói vừa xem
      // gói đang chọn về hẳn chỗ cũ rồi các gói khác mới hiện ra (tránh chồng lên nhau lúc đang trượt)
      await this.flip(mine, from);
      await this.fadeIn(others);
    } finally {
      this.busy = false;
    }
  }

  /** Khối dời từ chỗ cũ (rect trước khi đổi bố cục) tới chỗ mới (GSAP, chỉ transform). */
  private async flip(el: HTMLElement | undefined, from: DOMRect | undefined): Promise<void> {
    if (!el || !from || !this.fx) return;
    const to = el.getBoundingClientRect();
    if (Math.abs(from.left - to.left) < 1 && Math.abs(from.top - to.top) < 1) return;
    const { gsap } = await loadGsap();
    await gsap.fromTo(el, { x: from.left - to.left, y: from.top - to.top }, { x: 0, y: 0, duration: 0.8, ease: 'power3.inOut', clearProps: 'transform' });
  }

  /** Mờ đi (giữ opacity 0 tới khi Angular gỡ khối). */
  private async fadeOut(els: HTMLElement[]): Promise<void> {
    if (!this.fx || !els.length) return;
    const { gsap } = await loadGsap();
    gsap.killTweensOf(els);
    await gsap.to(els, { opacity: 0, duration: 0.3, ease: 'power2.in' });
  }

  /** Hiện ra lần lượt. */
  private async fadeIn(els: HTMLElement[], delay = 0): Promise<void> {
    if (!els.length) return;
    if (!this.fx) {
      els.forEach((el) => (el.style.opacity = ''));
      return;
    }
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;
    gsap.killTweensOf(els);
    await gsap.fromTo(els, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.45, delay, stagger: 0.06, ease: 'power2.out', clearProps: 'transform,opacity' });
  }
}
