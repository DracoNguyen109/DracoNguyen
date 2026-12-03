import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { PortfolioService } from '../services/portfolio.service';
import { NavbarComponent } from '../components/navbar.component';
import { FooterComponent } from '../components/footer.component';
import { IntroComponent } from '../components/intro.component';
import { ChatbotComponent } from '../components/chatbot.component';

/**
 * Khung chung của các trang công khai (Home, Bảng giá, Ảnh của bạn):
 * intro + menu + chân trang + chatbot. Chuyển trang chỉ đổi phần <router-outlet>,
 * nên intro không chạy lại và chatbot giữ nguyên cuộc trò chuyện.
 */
@Component({
  selector: 'app-site-layout',
  imports: [RouterOutlet, NavbarComponent, FooterComponent, IntroComponent, ChatbotComponent],
  template: `
    <!-- Intro nằm ngoài @if để màn đen hiện ngay từ đầu, trước khi dữ liệu tải xong -->
    <app-intro />
    @if (portfolio.loaded()) {
      <app-navbar />
      <main>
        <router-outlet />
      </main>
      <app-footer />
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
}
