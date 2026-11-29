import { Component, effect, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterOutlet } from '@angular/router';
import { PortfolioService } from './services/portfolio.service';
import { UpdateNoticeComponent } from './components/update-notice.component';
import { AmbientComponent } from './components/ambient.component';
import { stripRich } from './shared/rich-text';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, UpdateNoticeComponent, AmbientComponent],
  template: `<app-ambient /><router-outlet /><app-update-notice />`,
})
export class AppComponent {
  private readonly portfolio = inject(PortfolioService);
  private readonly title = inject(Title);

  constructor() {
    // Tiêu đề tab và favicon cũng sửa được ở /admin.
    effect(() => {
      const site = this.portfolio.data().site;
      this.title.setTitle(stripRich(site.title));
      const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (link) {
        link.removeAttribute('type');
        link.href = site.favicon || 'favicon.svg';
      }
    });
  }
}
