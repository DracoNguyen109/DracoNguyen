import { Component, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { NavbarComponent } from '../components/navbar.component';
import { HeroComponent } from '../components/hero.component';
import { AboutComponent } from '../components/about.component';
import { ProjectsComponent } from '../components/projects.component';
import { PricingComponent } from '../components/pricing.component';
import { ContactComponent } from '../components/contact.component';
import { FooterComponent } from '../components/footer.component';
import { IntroComponent } from '../components/intro.component';
import { ChatbotComponent } from '../components/chatbot.component';

@Component({
  selector: 'app-home',
  imports: [
    NavbarComponent,
    HeroComponent,
    AboutComponent,
    ProjectsComponent,
    PricingComponent,
    ContactComponent,
    FooterComponent,
    IntroComponent,
    ChatbotComponent,
  ],
  template: `
    <!-- Intro nằm ngoài @if để màn đen hiện ngay từ đầu, trước khi dữ liệu tải xong -->
    <app-intro />
    @if (portfolio.loaded()) {
      <app-navbar />
      <main>
        <app-hero />
        <app-about />
        <app-projects />
        <app-pricing />
        <app-contact />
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
export class HomeComponent {
  readonly portfolio = inject(PortfolioService);
}
