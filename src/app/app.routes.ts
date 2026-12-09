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
      // rời Home (máy tính dạng slide): phần đang xem tan thành dây sáng trước rồi mới chuyển trang
      { path: '', component: HomeComponent, canDeactivate: [(home: HomeComponent) => home.leave()] },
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
