import { Component, DestroyRef, ElementRef, computed, effect, inject, signal } from '@angular/core';
import { useMobileUi } from '../shared/orbit';
import { coverOn } from '../shared/cover';
import { applyMoves } from '../shared/layout-moves';
import { lockTap, pageLocked } from '../shared/page-transition';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { EDIT_PREVIEW, onAdminMessage, postToAdmin } from '../shared/edit-mode';
import { PortfolioService } from '../services/portfolio.service';
import { NavbarComponent } from '../components/navbar.component';
import { FooterComponent } from '../components/footer.component';
import { ChatbotComponent } from '../components/chatbot.component';
import { BlackHoleComponent } from '../components/black-hole.component';
import { pressEffect } from '../shared/ui-motion';
import { StarFieldComponent } from '../components/star-field.component';
import { DownloadPanelComponent } from '../components/download-panel.component';
import { downloadPanelShown } from '../shared/download-state';

/**
 * Khung chung của các trang công khai (Home, Bảng giá, Ảnh của bạn):
 * nền hố đen 3D + menu + chân trang + chatbot. Chuyển trang chỉ đổi phần <router-outlet>,
 * nên chatbot giữ nguyên cuộc trò chuyện.
 */
@Component({
  selector: 'app-site-layout',
  imports: [RouterOutlet, NavbarComponent, FooterComponent, ChatbotComponent, BlackHoleComponent, StarFieldComponent, DownloadPanelComponent],
  template: `
    <!-- Nền hố đen 3D cố định, dùng chung cho mọi trang (nằm ngoài @if để hiện ngay từ đầu).
         Điện thoại: CHỈ là ảnh tĩnh sau tấm bìa (hero) của Home; các phần / trang khác là nền gradient vũ trụ (html.m-ui) -->
    @if (!mobile()) {
      <!-- trang Ảnh của bạn: hố đen ẨN + dừng vẽ (giữ lại để về Home hiện lại ngay, không phải khởi động lại) -->
      <app-black-hole [class.off]="onGallery()" />
    } @else if (atCover()) {
      <!-- điện thoại: hố đen chỉ là ẢNH TĨNH sau tấm bìa (đỡ lag, không WebGL, không intro); tâm hố ~55% chiều cao ảnh -->
      <img class="m-hole" src="/hero-hole.webp" width="1170" height="2532" alt="" aria-hidden="true" fetchpriority="high" decoding="async" />
    }
    @if (onGallery()) {
      <!-- Ảnh của bạn: nền không gian sao RIÊNG, độc lập với hố đen (tải riêng, không làm nặng bundle đầu) -->
      @defer (on immediate) {
        <app-star-field />
      }
    }
    @if (portfolio.loaded()) {
      <app-navbar />
    }
    <!-- điện thoại ở tấm bìa: chữ hero (chữ cố định, không phụ thuộc dữ liệu đã lưu) hiện NGAY, không chờ /api/portfolio
         (máy yếu / mạng chậm thì ảnh hố đen hiện trước rất lâu mới có chữ) -->
    @if (showMain()) {
      <main>
        <router-outlet />
      </main>
    }
    @if (portfolio.loaded()) {
      @if (!atCover()) {
        <app-footer />
      }
      @if (locked()) {
        <!-- đang chuyển cảnh giữa 2 trang: chặn mọi cú bấm (tránh bấm chồng lệnh) -->
        <div class="page-lock" aria-hidden="true" (pointerdown)="tap($event)"></div>
      }
      @if (dlShown()) {
        <!-- Khung tiến trình tải ZIP (góc dưới phải), chạy tiếp khi sang trang khác; chỉ tải code khi có lượt tải -->
        @defer (on immediate) {
          <app-download-panel />
        }
      }
      <!-- Chatbot tải sau cùng (lúc trình duyệt rảnh) để không ảnh hưởng LCP; KHÔNG có ở trang Ảnh của bạn -->
      @if (portfolio.data().chatbot.enabled && !onGallery()) {
        @defer (on idle) {
          <app-chatbot />
        }
      }
    }
  `,
  styles: `
    /* ảnh tĩnh hố đen (điện thoại): cố định trọn màn, cắt 2 bên theo tỉ lệ màn, giữ tâm hố đúng chỗ chữ hero */
    .m-hole { position: fixed; inset: 0; z-index: -1; width: 100%; height: 100svh; object-fit: cover; object-position: 50% 55%; pointer-events: none; background: var(--hero-bg); }
    .page-lock { position: fixed; inset: 0; z-index: 2147483000; background: transparent; }
  `,
})
export class SiteLayoutComponent {
  readonly locked = pageLocked;
  /** Bấm chuột trái lên màn hình lúc chuyển cảnh → chuyển cảnh nhanh hơn. */
  tap(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button === 0) lockTap();
  }
  readonly dlShown = downloadPanelShown;
  /** Đang chuyển cảnh: chặn phím bấm nút / chuyển phần (bắt ở pha capture, trước mọi trình nghe phím khác). */
  private readonly blockKeys = (e: KeyboardEvent): void => {
    if (e.target instanceof Element && e.target.closest('app-chatbot')) return; // chatbot vẫn dùng được lúc chuyển cảnh
    if (pageLocked() && ['Enter', ' ', 'Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  };
  readonly portfolio = inject(PortfolioService);
  readonly mobile = useMobileUi();
  private readonly router = inject(Router);
  private readonly path = signal(this.router.url);
  readonly onHome = computed(() => this.path().split(/[?#]/)[0] === '/');
  readonly onGallery = computed(() => this.path().split(/[?#]/)[0].startsWith('/anh-cua-ban'));
  /** Điện thoại đang ở tấm bìa (hero) của Home: khoá cuộn, ẩn chân trang (shared/cover.ts). */
  readonly atCover = computed(() => this.mobile() && this.onHome() && coverOn());
  /** Đã hiện nội dung trang thì giữ luôn (rời bìa trước khi dữ liệu về cũng không dựng lại trang). */
  private mainShown = false;
  readonly showMain = computed(() => (this.mainShown ||= this.portfolio.loaded() || (!EDIT_PREVIEW && this.atCover())));

  constructor() {
    effect(() => document.documentElement.classList.toggle('m-ui', this.mobile()));
    effect(() => document.documentElement.classList.toggle('m-cover', this.atCover()));
    const nav = this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) this.path.set(e.urlAfterRedirects);
    });
    addEventListener('keydown', this.blockKeys, true);
    const unpress = pressEffect(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
    inject(DestroyRef).onDestroy(() => {
      unpress();
      removeEventListener('keydown', this.blockKeys, true);
      nav.unsubscribe();
      document.documentElement.classList.remove('m-ui', 'm-cover');
    });
    // vị trí các chi tiết đã kéo lệch ở /admin → 1 thẻ <style>
    effect(() => applyMoves(this.portfolio.data().layout?.moves));
    if (!EDIT_PREVIEW) return;
    // Khung xem trước trong /admin: nhận lệnh chuyển trang, báo trang đang xem, bật lớp nút "Sửa".
    const router = this.router;
    const stop = onAdminMessage((msg) => {
      if (msg.type === 'navigate') router.navigateByUrl(msg.url);
    });
    const sub = router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) postToAdmin({ type: 'route', url: e.urlAfterRedirects.split('?')[0] });
    });
    inject(DestroyRef).onDestroy(() => {
      stop();
      sub.unsubscribe();
    });
    import('../shared/edit-overlay').then((m) => m.startEditOverlay());
    postToAdmin({ type: 'ready' });
  }
}
