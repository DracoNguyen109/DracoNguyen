import { Component, DestroyRef, effect, inject } from '@angular/core';
import { applyMoves } from '../shared/layout-moves';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { EDIT_PREVIEW, onAdminMessage, postToAdmin } from '../shared/edit-mode';
import { PortfolioService } from '../services/portfolio.service';
import { NavbarComponent } from '../components/navbar.component';
import { FooterComponent } from '../components/footer.component';
import { ChatbotComponent } from '../components/chatbot.component';
import { BlackHoleComponent } from '../components/black-hole.component';
import { BookNowComponent } from '../components/book-now.component';

/**
 * Khung chung của các trang công khai (Home, Bảng giá, Ảnh của bạn):
 * nền hố đen 3D + menu + chân trang + chatbot. Chuyển trang chỉ đổi phần <router-outlet>,
 * nên chatbot giữ nguyên cuộc trò chuyện.
 */
@Component({
  selector: 'app-site-layout',
  imports: [RouterOutlet, NavbarComponent, FooterComponent, ChatbotComponent, BlackHoleComponent, BookNowComponent],
  template: `
    <!-- Nền hố đen 3D cố định, dùng chung cho mọi trang (nằm ngoài @if để hiện vòng sáng dự phòng ngay từ đầu) -->
    <app-black-hole />
    @if (portfolio.loaded()) {
      <app-navbar />
      <main>
        <router-outlet />
      </main>
      <app-footer />
      <!-- "Đặt lịch ngay" góc dưới trái mọi trang → Bảng giá -->
      <app-book-now />
      <!-- Chatbot tải sau cùng (lúc trình duyệt rảnh) để không ảnh hưởng LCP -->
      @if (portfolio.data().chatbot.enabled) {
        @defer (on idle) {
          <app-chatbot />
        }
      }
    }
  `,
})
export class SiteLayoutComponent {
  readonly portfolio = inject(PortfolioService);

  constructor() {
    // vị trí các chi tiết đã kéo lệch ở /admin → 1 thẻ <style>
    effect(() => applyMoves(this.portfolio.data().layout?.moves));
    if (!EDIT_PREVIEW) return;
    // Khung xem trước trong /admin: nhận lệnh chuyển trang, báo trang đang xem, bật lớp nút "Sửa".
    const router = inject(Router);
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
