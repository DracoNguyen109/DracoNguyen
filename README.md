# Portfolio (Angular 19 + Supabase + Vercel)

Trang portfolio một trang. Mọi chữ và hình ảnh đều sửa được ở `/admin`.

## Cấu trúc

- `src/app/components/`: các phần của trang chủ (đọc dữ liệu từ `PortfolioService`)
- `src/app/pages/admin/`: trang quản trị `/admin`, form sinh ra từ `admin-schema.ts`
- `src/app/data/portfolio.data.ts`: kiểu dữ liệu + nội dung mặc định
- `api/`: Vercel Functions (kiểm tra mật khẩu, đọc/ghi Supabase, thư viện ảnh)
- `supabase/setup.sql`: SQL setup Supabase (chạy lại được nhiều lần)

## Chạy trên máy

```bash
npm install
npm start          # http://localhost:4200 (dùng dữ liệu mặc định, /admin không hoạt động)
npm run build
```

## Biến môi trường trên Vercel

| Biến | Ý nghĩa |
|---|---|
| `SUPABASE_URL` | URL project Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret key, chỉ dùng trên server |
| `ADMIN_PASSWORD` | Mật khẩu đăng nhập `/admin` |
