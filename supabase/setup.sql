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


-- 4) THỐNG KÊ DUNG LƯỢNG (cho trang /admin → Lưu trữ & dung lượng) -------
--    Trả về: dung lượng database, các bảng lớn nhất, dung lượng nội dung portfolio,
--    tổng dung lượng/số file của từng bucket.
--    Chỉ server Vercel (service role) được gọi; khách và khoá công khai không gọi được.
create or replace function public.portfolio_usage()
returns json
language sql
security definer
set search_path = public, storage, pg_catalog
as $$
  select json_build_object(
    'database_bytes',        pg_database_size(current_database()),
    'portfolio_table_bytes', pg_total_relation_size('public.portfolio'),
    'portfolio_data_bytes',  (select coalesce(sum(pg_column_size(data)), 0) from public.portfolio),
    'tables', coalesce((
      select json_agg(t order by t.bytes desc)
      from (
        select n.nspname as schema, c.relname as name, pg_total_relation_size(c.oid) as bytes
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where c.relkind = 'r'
          and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast')
        order by pg_total_relation_size(c.oid) desc
        limit 8
      ) t
    ), '[]'::json),
    'buckets', coalesce((
      select json_agg(b order by b.id)
      from (
        select bucket_id as id,
               count(*) as files,
               coalesce(sum((metadata->>'size')::bigint), 0) as bytes
        from storage.objects
        group by bucket_id
      ) b
    ), '[]'::json)
  );
$$;

revoke all on function public.portfolio_usage() from public, anon, authenticated;
grant execute on function public.portfolio_usage() to service_role;


-- 5) GIỮ SUPABASE HOẠT ĐỘNG (keep-alive) ---------------------------------
--    Gói Free tự tạm dừng project sau 7 ngày không có hoạt động.
--    Vercel Cron gọi /api/keepalive mỗi ngày → đọc database + ghi thời điểm vào bảng này.
--    Bật RLS và KHÔNG tạo policy nào → chỉ server (service role) đọc/ghi được.
create table if not exists public.keepalive (
  id        int primary key default 1,
  pinged_at timestamptz not null default now(),
  source    text not null default 'manual',
  constraint keepalive_single_row check (id = 1)
);
alter table public.keepalive enable row level security;


-- 6) KIỂM TRA ------------------------------------------------------------
--    Kết quả cuối cùng phải hiện 1 dòng: id = 1.
select id, updated_at, jsonb_typeof(data) as data_type from public.portfolio;
