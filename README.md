# Portfolio (Angular 19)

Trang portfolio cá nhân một trang: Giới thiệu, Kỹ năng, Dự án, Liên hệ.

## Yêu cầu

- Node.js 18.19+ / 20.11+ / 22+ (tải tại https://nodejs.org)

## Chạy dự án

```bash
npm install
npm start          # http://localhost:4200
npm run build      # build production vào dist/portfolio
```

## Tuỳ chỉnh

- Thông tin cá nhân, kỹ năng, dự án, mạng xã hội: `src/app/data/portfolio.data.ts`
- Màu sắc / font chung: biến CSS trong `src/styles.css`
- Mỗi phần của trang là một component trong `src/app/components/`
