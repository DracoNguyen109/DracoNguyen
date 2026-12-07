import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { useMobileUi } from '../shared/orbit';
import { coverOn } from '../shared/cover';
import { startFlicker } from '../shared/flicker';
import { applyMoves } from '../shared/layout-moves';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { EDIT_PREVIEW, onAdminMessage, postToAdmin } from '../shared/edit-mode';
import { PortfolioService } from '../services/portfolio.service';
import { NavbarComponent } from '../components/navbar.component';
import { FooterComponent } from '../components/footer.component';
import { ChatbotComponent } from '../components/chatbot.component';
import { BlackHoleComponent } from '../components/black-hole.component';

/**
 * Khung chung của các trang công khai (Home, Bảng giá, Ảnh của bạn):
 * nền hố đen 3D + menu + chân trang + chatbot. Chuyển trang chỉ đổi phần <router-outlet>,
 * nên chatbot giữ nguyên cuộc trò chuyện.
 */
@Component({
  selector: 'app-site-layout',
  imports: [RouterOutlet, NavbarComponent, FooterComponent, ChatbotComponent, BlackHoleComponent],
  template: `
    <!-- Nền hố đen 3D cố định, dùng chung cho mọi trang (nằm ngoài @if để hiện ngay từ đầu).
         Điện thoại: CHỈ ở Home, nằm sau phần Mở đầu và cuộn đi cùng trang; các phần / trang khác là nền gradient vũ trụ (html.m-ui) -->
    @if (!mobile() || atCover()) {
      <app-black-hole [class.m-hero]="mobile()" />
    }
    @if (portfolio.loaded()) {
      <app-navbar />
      <main>
        <router-outlet />
      </main>
      @if (!atCover()) {
        <app-footer />
      }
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
  readonly mobile = useMobileUi();
  private readonly router = inject(Router);
  private readonly path = signal(this.router.url);
  readonly onHome = computed(() => this.path().split(/[?#]/)[0] === '/');
  /** Điện thoại đang ở tấm bìa (hero) của Home: khoá cuộn, ẩn chân trang (shared/cover.ts). */
  readonly atCover = computed(() => this.mobile() && this.onHome() && coverOn());

  constructor() {
    effect(() => document.documentElement.classList.toggle('m-ui', this.mobile()));
    effect(() => document.documentElement.classList.toggle('m-cover', this.atCover()));
    const nav = this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) this.path.set(e.urlAfterRedirects);
    });
    const stopFlicker = startFlicker();
    inject(DestroyRef).onDestroy(() => {
      stopFlicker();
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
