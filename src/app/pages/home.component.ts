import { Component } from '@angular/core';
import { HeroComponent } from '../components/hero.component';
import { AboutComponent } from '../components/about.component';
import { ProjectsComponent } from '../components/projects.component';
import { ContactComponent } from '../components/contact.component';
import { ScheduleComponent } from '../components/schedule.component';

/** Trang chủ (/): Mở đầu → Giới thiệu + Kinh nghiệm → Dự án → Lịch chụp → Liên hệ. Bảng giá ở trang /bang-gia. */
@Component({
  selector: 'app-home',
  imports: [HeroComponent, AboutComponent, ProjectsComponent, ScheduleComponent, ContactComponent],
  template: `
    <app-hero />
    <app-about />
    <app-projects />
    <app-schedule />
    <app-contact />
  `,
})
export class HomeComponent {}
