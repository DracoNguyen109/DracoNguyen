import { Routes } from '@angular/router';
import { SiteLayoutComponent } from './pages/site-layout.component';
import { HomeComponent } from './pages/home.component';

export const routes: Routes = [
  {
    // Các trang công khai dùng chung menu, chân trang, intro, chatbot.
    path: '',
    component: SiteLayoutComponent,
    children: [
      { path: '', component: HomeComponent },
      {
        path: 'bang-gia',
        loadComponent: () => import('./pages/pricing-page.component').then((m) => m.PricingPageComponent),
      },
      {
        path: 'anh-cua-ban',
        loadComponent: () => import('./pages/gallery-page.component').then((m) => m.GalleryPageComponent),
      },
      {
        path: 'anh-cua-ban/:code',
        loadComponent: () => import('./pages/gallery-page.component').then((m) => m.GalleryPageComponent),
      },
      {
        // Ảnh khách đã gắn cờ (mở ở tab riêng từ nút "Đã gắn cờ")
        path: 'anh-cua-ban/:code/da-gan-co',
        data: { view: 'flagged' },
        loadComponent: () => import('./pages/gallery-page.component').then((m) => m.GalleryPageComponent),
      },
    ],
  },
  {
    path: 'admin',
    loadComponent: () => import('./pages/admin/admin.component').then((m) => m.AdminComponent),
    // Rời /admin (nút Back, chuyển trang) khi còn thay đổi chưa lưu → hỏi "Bạn muốn lưu không?".
    canDeactivate: [(admin: { confirmLeave(): Promise<boolean> }) => admin.confirmLeave()],
  },
  { path: '**', redirectTo: '' },
];
