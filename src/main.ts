import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';
import { trackVisit } from './app/shared/visit';

// đọc nguồn truy cập + xoá tham số theo dõi (?qr, fbclid...) TRƯỚC khi router đọc địa chỉ
trackVisit();

bootstrapApplication(AppComponent, appConfig).catch((err) => console.error(err));
