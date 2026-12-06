import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { SiteLayoutComponent } from './pages/site-layout.component';
import { HomeComponent } from './pages/home.component';

export const routes: Routes = [
  {
    // Các trang công khai dùng chung menu, chân trang, intro, chatbot.
    path: '',
    component: SiteLayoutComponent,
    children: [
      { path: '', component: HomeComponent },
      // Bảng giá đã dời vào phần cuối trang Home → link cũ /bang-gia chuyển tới đó.
      { path: 'bang-gia', redirectTo: () => inject(Router).createUrlTree(['/'], { fragment: 'pricing' }) },
      {
        path: 'anh-cua-ban',
        loadComponent: () => import('./pages/gallery-page.component').then((m) => m.GalleryPageComponent),
      },
      {
        path: 'anh-cua-ban/:code',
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
