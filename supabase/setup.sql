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
--    Bật RLS và KHÔNG có policy nào → khoá công khai (anon key) không đọc, không sửa được.
--    Khách xem trang đọc nội dung qua /api/portfolio (server Vercel, đã bỏ các mục riêng tư).
--    Chỉ server Vercel (dùng SUPABASE_SERVICE_ROLE_KEY, sau khi kiểm tra đăng nhập admin)
--    mới đọc/ghi trực tiếp được, vì service role bỏ qua RLS.
alter table public.portfolio enable row level security;

-- Policy cũ cho phép ai cũng đọc trực tiếp (lộ 2 file riêng tư của chatbot) → xoá
drop policy if exists "Ai cũng xem được" on public.portfolio;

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


-- 6) GIỚI HẠN TẦN SUẤT (chống dò mật khẩu admin, chống spam chatbot) -------
--    Server Vercel gọi hàm rate_limit_hit(key, max, window) mỗi lần đăng nhập / hỏi chatbot.
--    Bộ đếm dùng chung cho mọi máy chủ Vercel. Bật RLS, không policy → chỉ server dùng được.
create table if not exists public.rate_limits (
  key          text primary key,
  hits         int not null default 0,
  window_start timestamptz not null default now()
);
alter table public.rate_limits enable row level security;

create or replace function public.rate_limit_hit(p_key text, p_max int, p_window_seconds int)
returns json
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  r public.rate_limits;
  win interval := make_interval(secs => p_window_seconds);
begin
  insert into public.rate_limits as t (key, hits, window_start)
  values (left(p_key, 200), 1, now())
  on conflict (key) do update set
    hits         = case when t.window_start < now() - win then 1 else t.hits + 1 end,
    window_start = case when t.window_start < now() - win then now() else t.window_start end
  returning * into r;

  -- Thỉnh thoảng dọn bộ đếm cũ hơn 2 ngày cho bảng luôn nhỏ
  if random() < 0.02 then
    delete from public.rate_limits where window_start < now() - interval '2 days';
  end if;

  return json_build_object(
    'allowed',     r.hits <= p_max,
    'hits',        r.hits,
    'retry_after', greatest(1, ceil(extract(epoch from (r.window_start + win - now())))::int)
  );
end;
$$;

revoke all on function public.rate_limit_hit(text, int, int) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, int, int) to service_role;


-- 7) LỊCH SỬ TRÒ CHUYỆN CHATBOT -------------------------------------------
--    Mỗi khách có 1 cuộc trò chuyện (id ngẫu nhiên do trình duyệt tạo, lưu ở máy khách).
--    role: 'user' = khách, 'model' = chatbot AI, 'owner' = chủ trang trả lời trực tiếp từ /admin.
--    Bật RLS, không policy → chỉ server Vercel đọc/ghi.
create table if not exists public.chat_conversations (
  id            uuid primary key,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  last_message  text not null default '',
  last_role     text not null default 'user',
  message_count int not null default 0,
  unread_admin  int not null default 0,
  bot_paused    boolean not null default false
);
alter table public.chat_conversations enable row level security;
-- Tên khách nhập khi mở khung chat + số phiên dễ nhớ (admin thấy "Toại Công - 100031"); trùng tên vẫn phân biệt bằng số.
create sequence if not exists public.chat_conversation_seq start 100001;
alter table public.chat_conversations add column if not exists name text not null default '';
alter table public.chat_conversations add column if not exists seq bigint not null default nextval('public.chat_conversation_seq');
grant usage, select on sequence public.chat_conversation_seq to service_role;
create index if not exists chat_conversations_updated_idx on public.chat_conversations (updated_at desc);

create table if not exists public.chat_messages (
  id              bigint generated always as identity primary key,
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  role            text not null check (role in ('user', 'model', 'owner')),
  text            text not null,
  created_at      timestamptz not null default now()
);
alter table public.chat_messages enable row level security;
create index if not exists chat_messages_conversation_idx on public.chat_messages (conversation_id, id);

-- Thêm 1 tin nhắn + cập nhật thông tin cuộc trò chuyện trong 1 lần gọi.
-- Chủ trang trả lời → chatbot AI tự tạm dừng ở cuộc trò chuyện đó (admin bật lại được).
create or replace function public.chat_add_message(p_conversation uuid, p_role text, p_text text)
returns json
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  m public.chat_messages;
  c public.chat_conversations;
begin
  if p_role not in ('user', 'model', 'owner') then
    raise exception 'role không hợp lệ';
  end if;

  insert into public.chat_conversations (id) values (p_conversation)
  on conflict (id) do nothing;

  select * into c from public.chat_conversations where id = p_conversation for update;
  if c.message_count >= 500 then
    raise exception 'Cuộc trò chuyện đã quá dài';
  end if;

  insert into public.chat_messages (conversation_id, role, text)
  values (p_conversation, p_role, left(p_text, 4000))
  returning * into m;

  update public.chat_conversations set
    updated_at    = now(),
    last_message  = left(p_text, 200),
    last_role     = p_role,
    message_count = message_count + 1,
    unread_admin  = case when p_role = 'user' then unread_admin + 1
                         when p_role = 'owner' then 0
                         else unread_admin end,
    bot_paused    = case when p_role = 'owner' then true else bot_paused end
  where id = p_conversation
  returning * into c;

  return json_build_object(
    'id', m.id, 'role', m.role, 'text', m.text, 'created_at', m.created_at,
    'bot_paused', c.bot_paused
  );
end;
$$;

revoke all on function public.chat_add_message(uuid, text, text) from public, anon, authenticated;
grant execute on function public.chat_add_message(uuid, text, text) to service_role;


-- 8) ẢNH KHÁCH GẮN CỜ (trang "Ảnh của bạn") -------------------------------
--    Khách gắn cờ ảnh/video muốn Draco hậu kỳ hoặc ghi chú. Chỉ server (service role) đọc/ghi.
create table if not exists public.client_flags (
  code        text not null,             -- mã khách hàng (IN HOA)
  file_id     text not null,             -- mã file trên Google Drive
  name        text not null default '',  -- tên file
  kind        text not null default 'image',
  folder      text not null default '',  -- thư mục chứa file (để admin biết ảnh nằm ở đâu)
  note        text not null default '',  -- ghi chú của khách
  created_at  timestamptz not null default now(),
  primary key (code, file_id)
);
alter table public.client_flags enable row level security;
alter table public.client_flags add column if not exists folder text not null default '';
alter table public.client_flags add column if not exists note text not null default '';


-- 9) TỰ CHẶN IP (DDoS / spam / sai mật khẩu nhiều lần) ---------------------
--    kind = 'ban'   : IP bị chặn (server tự thêm; admin bấm "Mở chặn" để xoá), hết hạn ở expires_at.
--    kind = 'allow' : IP không bao giờ bị chặn (IP của chủ trang, admin thêm tay).
--    Bật RLS, không policy → chỉ server Vercel đọc/ghi.
create table if not exists public.ip_rules (
  ip         text primary key,
  kind       text not null check (kind in ('ban', 'allow')),
  reason     text not null default '',
  hits       int not null default 1,
  created_at timestamptz not null default now(),
  expires_at timestamptz
);
alter table public.ip_rules enable row level security;

-- Chặn 1 IP (không bao giờ ghi đè IP đang ở danh sách 'allow'). Chặn lại IP đang bị chặn thì gia hạn + tăng hits.
create or replace function public.ip_ban(p_ip text, p_reason text, p_hours int)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  insert into public.ip_rules as t (ip, kind, reason, hits, created_at, expires_at)
  values (left(p_ip, 64), 'ban', left(p_reason, 200), 1, now(), now() + make_interval(hours => p_hours))
  on conflict (ip) do update set
    reason     = excluded.reason,
    hits       = case when t.expires_at is not null and t.expires_at < now() then 1 else t.hits + 1 end,
    created_at = case when t.expires_at is not null and t.expires_at < now() then now() else t.created_at end,
    expires_at = excluded.expires_at
  where t.kind = 'ban';

  -- dọn IP đã hết hạn chặn quá 30 ngày
  if random() < 0.05 then
    delete from public.ip_rules where kind = 'ban' and expires_at < now() - interval '30 days';
  end if;
end;
$$;

revoke all on function public.ip_ban(text, text, int) from public, anon, authenticated;
grant execute on function public.ip_ban(text, text, int) to service_role;


-- 9.1) THỐNG KÊ NGUỒN TRUY CẬP (admin → Thống kê truy cập) ------------------
--    Mỗi lượt khách mở web (1 lần / tab) cộng 1 vào ô (ngày giờ VN, nguồn): facebook, zalo, threads, qr...
--    Chỉ lưu số đếm theo ngày, không lưu IP / thông tin khách. Bật RLS, không policy → chỉ server dùng được.
create table if not exists public.visit_stats (
  day    date not null,
  source text not null,
  hits   int  not null default 0,
  primary key (day, source)
);
alter table public.visit_stats enable row level security;

create or replace function public.visit_hit(p_source text)
returns void
language sql
security definer
set search_path = public, pg_catalog
as $$
  insert into public.visit_stats as t (day, source, hits)
  values ((now() at time zone 'Asia/Ho_Chi_Minh')::date, left(p_source, 20), 1)
  on conflict (day, source) do update set hits = t.hits + 1;
$$;

revoke all on function public.visit_hit(text) from public, anon, authenticated;
grant execute on function public.visit_hit(text) to service_role;


-- 10) THÔNG BÁO ĐẨY CHO APP "DRACO ADMIN" ---------------------------------
--    Mỗi dòng = 1 điện thoại đã đăng nhập app. Bật RLS, không policy → chỉ server Vercel đọc/ghi.
create table if not exists public.push_tokens (
  token      text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.push_tokens enable row level security;

-- 12) SERA ORBIT → APP "DRACO ADMIN" ---------------------------------------
--    sera_items : bài SeRa (app quét trên máy tính) gửi lên + cảnh báo; state = trạng thái nút Tim,
--                 dirty = điện thoại vừa bấm mà SeRa chưa nhận. Tự xoá sau 14 ngày.
--    sera_device: 1 dòng duy nhất: khoá của máy tính đã kết nối (chỉ lưu dạng băm) + mã kết nối đang chờ.
--    Bật RLS, không policy → chỉ server Vercel đọc/ghi.
create table if not exists public.sera_items (
  id         text primary key,                      -- 12 ký tự, SeRa tính từ link bài
  kind       text not null default 'post' check (kind in ('post', 'alert')),
  page       text not null default '',              -- threads / facebook
  url        text not null default '',
  author     text not null default '',
  content    text not null default '',
  seller     boolean not null default false,        -- nghi quảng cáo
  far        boolean not null default false,        -- có thể ngoài khu vực
  posted_at  timestamptz not null default now(),    -- lúc đăng bài (SeRa đọc được)
  scanned_at timestamptz not null default now(),    -- giờ lượt quét
  created_at timestamptz not null default now(),
  state      text not null default 'none',
  state_at   timestamptz not null default now(),
  prior      boolean not null default false,        -- clone đã tim sẵn từ trước
  dirty      boolean not null default false,
  seen       boolean not null default false
);
alter table public.sera_items enable row level security;
create index if not exists sera_items_created_idx on public.sera_items (created_at desc);

create table if not exists public.sera_device (
  id           int primary key default 1 check (id = 1),
  key_hash     text,
  pair_hash    text,
  pair_expires timestamptz,
  last_seen    timestamptz
);
alter table public.sera_device enable row level security;

-- 11) KIỂM TRA ------------------------------------------------------------
--    Kết quả cuối cùng phải hiện 1 dòng: id = 1.
select id, updated_at, jsonb_typeof(data) as data_type from public.portfolio;
