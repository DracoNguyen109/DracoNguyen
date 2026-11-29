import { Routes } from '@angular/router';
import { HomeComponent } from './pages/home.component';

export const routes: Routes = [
  { path: '', component: HomeComponent },
  {
    path: 'admin',
    loadComponent: () => import('./pages/admin/admin.component').then((m) => m.AdminComponent),
    // Rời /admin (nút Back, chuyển trang) khi còn thay đổi chưa lưu → hỏi "Bạn muốn lưu không?".
    canDeactivate: [(admin: { confirmLeave(): Promise<boolean> }) => admin.confirmLeave()],
  },
  { path: '**', redirectTo: '' },
];
