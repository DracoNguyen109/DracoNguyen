import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling, withRouterConfig } from '@angular/router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(
      routes,
      // Chuyển trang thì lên đầu trang, Back thì về đúng chỗ cũ; link có #mục thì cuộn tới mục đó.
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
      // Bấm lại link #mục đang ở cùng trang vẫn cuộn tới mục đó.
      withRouterConfig({ onSameUrlNavigation: 'reload' }),
      // Tham số địa chỉ (vd :code) tự gán vào input() của component.
      withComponentInputBinding(),
    ),
  ],
};
