import { Component } from '@angular/core';
import { PricingComponent } from '../components/pricing.component';
import { ContactComponent } from '../components/contact.component';
import { BookingFormComponent } from '../components/booking-form.component';

/** Trang Bảng giá (/bang-gia): các gói (theo loại hình chụp) → "Chọn gói" → lịch + form đặt lịch → Liên hệ. */
@Component({
  selector: 'app-pricing-page',
  imports: [PricingComponent, BookingFormComponent, ContactComponent],
  template: `
    <div class="page">
      <!-- vòng cung sáng nhỏ ở đầu trang (giống phần mở đầu trang chủ) -->
      <app-pricing class="arc-top" />
      <app-booking-form />
      <app-contact />
    </div>
  `,
  // chừa chỗ cho header cố định (72px)
  styles: `.page { padding-top: 72px; } app-pricing { display: block; }`,
})
export class PricingPageComponent {}
