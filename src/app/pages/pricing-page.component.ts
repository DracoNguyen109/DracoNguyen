import { Component } from '@angular/core';
import { PricingComponent } from '../components/pricing.component';
import { ContactComponent } from '../components/contact.component';

/** Trang Bảng giá (/bang-gia). Có form Liên hệ bên dưới để nút "Đặt lịch" của từng gói cuộn tới. */
@Component({
  selector: 'app-pricing-page',
  imports: [PricingComponent, ContactComponent],
  template: `
    <div class="page">
      <app-pricing />
      <app-contact />
    </div>
  `,
  // chừa chỗ cho header cố định (72px)
  styles: `.page { padding-top: 72px; }`,
})
export class PricingPageComponent {}
