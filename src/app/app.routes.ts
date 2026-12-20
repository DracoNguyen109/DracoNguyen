import { inject } from '@angular/core';
import { Router, Routes, UrlMatcher } from '@angular/router';
import { GalleryMemory } from './shared/gallery-memory';
import { EDIT_PREVIEW } from './shared/edit-mode';

/**
 * /anh-cua-ban và /anh-cua-ban/:slug là CÙNG 1 route (slug = chuỗi mã hoá thay cho mã khách, xem api/_drive.js) → đổi qua lại (nhập mã, "Nhập mã khác", quay lại từ Home) không dựng lại
 * trang (không giật, máy quay không zoom lại từ đầu).
 */
const galleryMatcher: UrlMatcher = (segs) =>
  segs.length >= 1 && segs.length <= 2 && segs[0].path === 'anh-cua-ban'
    ? { consumed: segs, posParams: segs[1] ? { slug: segs[1] } : ({} as Record<string, never>) }
    : null;
import { SiteLayoutComponent } from './pages/site-layout.component';
import { HomeComponent } from './pages/home.component';

export const routes: Routes = [
  {
    // Các trang công khai dùng chung menu, chân trang, intro, chatbot.
    path: '',
    component: SiteLayoutComponent,
    children: [
      // rời Home (máy tính dạng slide): phần đang xem tan thành dây sáng trước rồi mới chuyển trang
      { path: '', component: HomeComponent, canDeactivate: [(home: HomeComponent) => home.leave()] },
      // Bảng giá đã dời vào phần cuối trang Home → link cũ /bang-gia chuyển tới đó.
      { path: 'bang-gia', redirectTo: () => inject(Router).createUrlTree(['/'], { fragment: 'pricing' }) },
      {
        matcher: galleryMatcher,
        loadComponent: () => import('./pages/gallery-page.component').then((m) => m.GalleryPageComponent),
        // đã nhập mã trong tab này → vào THẲNG kho ảnh (chuyển ngay từ route, không hiện thẻ nhập mã)
        canActivate: [
          (route: { params: Record<string, string> }) => {
            const mem = inject(GalleryMemory);
            if (route.params['slug'] || !mem.slug || EDIT_PREVIEW) return true;
            return inject(Router).createUrlTree(['/anh-cua-ban', mem.slug], { queryParams: mem.p ? { p: mem.p } : {} });
          },
        ],
        // rời sang trang khác (máy tính): nội dung bị hút vào tâm hố đen trước
        canDeactivate: [(page: { leave(next: string): Promise<boolean> }, _r: unknown, _s: unknown, next: { url: string }) => page.leave(next.url)],
      },
    ],
  },
  {
    // Trang quản trị ở /expired (KHÔNG còn /admin: đường dẫn cũ về trang chủ như mọi đường dẫn lạ).
    path: 'expired',
    loadComponent: () => import('./pages/admin/admin.component').then((m) => m.AdminComponent),
    // Rời /expired (nút Back, chuyển trang) khi còn thay đổi chưa lưu → hỏi "Bạn muốn lưu không?".
    canDeactivate: [(admin: { confirmLeave(): Promise<boolean> }) => admin.confirmLeave()],
  },
  { path: '**', redirectTo: '' },
];
