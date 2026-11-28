-- =====================================================================
--  SETUP SUPABASE CHO PORTFOLIO
--  Cách chạy: Supabase → SQL Editor → New query → dán TOÀN BỘ file này → Run.
--
--  File này CHẠY LẠI BAO NHIÊU LẦN CŨNG ĐƯỢC: không mất dữ liệu đã lưu,
--  không mất ảnh trong thư viện. Mỗi khi file này thay đổi, chỉ cần chạy lại.
-- =====================================================================


-- 1) BẢNG LƯU NỘI DUNG PORTFOLIO --------------------------------------
--    Chỉ có 1 dòng (id = 1). Toàn bộ chữ + link ảnh nằm trong cột "data".
create table if not exists public.portfolio (
  id         int primary key default 1,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint portfolio_single_row check (id = 1)
);

-- Thêm cột còn thiếu nếu bảng được tạo từ phiên bản cũ
alter table public.portfolio add column if not exists data jsonb not null default '{}'::jsonb;
alter table public.portfolio add column if not exists updated_at timestamptz not null default now();

-- Tạo sẵn dòng duy nhất (đã có thì bỏ qua, KHÔNG ghi đè dữ liệu)
insert into public.portfolio (id) values (1)
on conflict (id) do nothing;


-- 2) BẢO MẬT BẢNG (Row Level Security) --------------------------------
--    Ai cũng ĐỌC được. Không ai sửa được qua khoá công khai.
--    Chỉ server Vercel (dùng SUPABASE_SERVICE_ROLE_KEY, sau khi kiểm tra
--    ADMIN_PASSWORD) mới ghi được, vì service role bỏ qua RLS.
alter table public.portfolio enable row level security;

drop policy if exists "Ai cũng xem được" on public.portfolio;
create policy "Ai cũng xem được"
  on public.portfolio for select
  using (true);

-- Xoá policy cũ của hướng dẫn trước (đăng nhập bằng Supabase Auth), không còn dùng
drop policy if exists "Chỉ admin được sửa" on public.portfolio;


-- 3) THƯ VIỆN ẢNH (Storage bucket "portfolio") -------------------------
--    Bucket công khai: ai cũng xem được ảnh qua link.
--    Upload/xoá chỉ thực hiện qua server Vercel (service role).
insert into storage.buckets (id, name, public)
values ('portfolio', 'portfolio', true)
on conflict (id) do update set public = true;

-- Xoá policy cũ của hướng dẫn trước, không còn dùng
drop policy if exists "Admin tải ảnh lên" on storage.objects;
drop policy if exists "Admin sửa/xoá ảnh" on storage.objects;


-- 4) KIỂM TRA ------------------------------------------------------------
--    Kết quả cuối cùng phải hiện 1 dòng: id = 1.
select id, updated_at, jsonb_typeof(data) as data_type from public.portfolio;
