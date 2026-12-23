// Mô tả các ô nhập ở trang /admin. Mỗi trường hiển thị trên portfolio phải có mặt ở đây.
import { vnd } from '../../shared/money';
import { PortfolioData, newGear, newCategory, newClient, newGroup, newHighlight, newFeature, newExtraTime, newPlan,
  newPricingCategory, newProject, newSocial } from '../../data/portfolio.data';

export type FieldType =
  | 'text'
  | 'textarea'
  | 'image' // 1 ảnh
  | 'images' // album nhiều ảnh
  | 'number' // có nút − / +
  | 'select' // chọn 1 trong danh sách (options)
  | 'checkbox'
  | 'tags' // cách nhau bằng dấu phẩy
  | 'lines' // mỗi dòng 1 mục
  | 'paragraphs' // cách nhau bằng dòng trống
  | 'email'
  | 'url'
  | 'clientCode' // mã khách DHTN-0604-101226: ghi chữ viết tắt + loại chụp và ngày chụp, phần giữa tự tính (client-code.component.ts)
  | 'flags'; // (chỉ xem) ảnh khách đã gắn cờ trong kho ảnh, đọc từ /api/flags theo mã khách

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  hint?: string;
  /** Ô bí mật (token...): hiện chấm tròn, không có nút hiện. */
  secret?: boolean;
  min?: number;
  max?: number;
  /** Số dòng của ô textarea (mặc định 3). */
  rows?: number;
  /** Bước của nút − / + (mặc định 1). Bấm kèm Shift thì gấp 10. */
  step?: number;
  /** Ô chữ có con số (vd: "300+"): hiện nút − / + để tăng giảm con số, giữ nguyên chữ đi kèm. */
  stepper?: boolean;
  /** Ô ảnh dạng icon/logo (favicon, icon, chữ ký intro): xem trước kiểu "contain", không bao giờ căn khung. */
  noEdit?: boolean;
  /** Ô ảnh có tỉ lệ khung bắt buộc (vd "4:5"): chọn ảnh xong sẽ mở hộp kéo / thu phóng để căn ảnh vào khung. */
  aspect?: string;
  /** Các lựa chọn của ô 'select', lấy từ bản nháp đang sửa. */
  options?: (d: PortfolioData) => string[];
  /** Ô giá tiền: đang gõ là tự thêm dấu chấm + "đ" (1800000 → 1.800.000đ); có chữ khác thì giữ nguyên. */
  money?: boolean;
  /** Nhãn + ô nhập chung 1 hàng. */
  inline?: boolean;
  /** Ô phụ đứng TRƯỚC ô chính, nối bằng "→" (vd: [giá gốc] → [giá]). */
  before?: { key: string; placeholder: string };
  /** ☐ [ô chữ] chung 1 hàng, không nhãn (nhãn thành chữ mờ trong ô), vd tick nổi bật + nhãn gói. */
  toggle?: { key: string; title: string };
}

export interface ListDef {
  key: string;
  label: string;
  itemName: string;
  titleKey: string;
  /** Danh sách gọn: tiêu đề + nút "+"; mỗi mục 1 hàng = ô chữ (titleKey) + ô tick (toggle) bên phải.
   *  Xoá chữ rồi rời ô = xoá mục; nhấn giữ rồi kéo lên / xuống = dời mục. */
  compact?: {
    toggle?: { key: string; title: string };
    placeholder?: string;
    /** Ô chính là giá tiền (tự thêm dấu chấm, không "đ"), hẹp lại. */
    money?: boolean;
    /** Chữ cố định ngay sau ô chính (vd "đ/30 phút"). */
    suffix?: string;
    /** Ô chữ thứ 2 cùng hàng (vd ghi chú). */
    second?: { key: string; placeholder: string };
  };
  fields: FieldDef[];
  create: () => object;
  /** Danh sách con bên trong mỗi mục (phân cấp, vd: Thể loại → Thể loại con → Album). */
  lists?: ListDef[];
  /** Mục thu gọn được (bấm tên để mở/đóng). Mặc định thu gọn, mục mới thêm thì mở sẵn. */
  collapsible?: boolean;
  /** Ô ảnh dùng làm ảnh nhỏ cạnh tên mục (dự phòng: ảnh đầu tiên của imagesKey). */
  thumbKey?: string;
  imagesKey?: string;
  /** Dòng tóm tắt cạnh tên mục (vd: "2 thể loại con · 5 album"). */
  summary?: (item: any) => string;
  /** Mỗi lần chỉ mở 1 mục (mở mục khác thì mục đang mở tự thu lại). */
  accordion?: boolean;
  /** Có thanh tìm kiếm phía trên danh sách: tìm trong các ô này (không phân biệt hoa thường, dấu). */
  searchKeys?: string[];
  /** Ô "Chuyển sang…" ngay dưới tên mục: dời mục sang danh sách khác (vd album → thể loại con khác, gói → loại gói khác).
   *  path = đích danh sách theo cú pháp appEdit (để mở lại khung sửa đúng chỗ mới). */
  moveTargets?: (d: PortfolioData) => { label: string; path: string; items: any[] }[];
}

export interface SectionDef {
  id: keyof PortfolioData;
  label: string;
  fields: FieldDef[];
  lists?: ListDef[];
  /** Ô KHÔNG hiện trên trang web (tiêu đề tab, favicon, email nhận thư...): chỉ sửa ở tab "Cài đặt khác". */
  offsite?: string[];
}

/** Các trang đặc biệt (không phải form nội dung). */
export const LIBRARY_TAB = 'library';
export const STORAGE_TAB = 'storage';
export const CHATS_TAB = 'chats';
export const IPS_TAB = 'ip-rules';
export const VISITS_TAB = 'visits';

export interface MenuItem {
  id: string;
  label: string;
  /** Mục nội dung: sửa các ô của mục này (fields: chỉ vài ô; không ghi = mọi ô + danh sách). */
  section?: keyof PortfolioData;
  fields?: string[];
  /** Thêm các ô của mục khác (vd mục RIÊNG TƯ) vào cùng trang, dưới 1 tiêu đề nhỏ. */
  extra?: { section: keyof PortfolioData; title: string }[];
}

export interface MenuGroup {
  label: string;
  /** Chỉ 1 mục thì hiện thẳng ngoài menu (bấm là mở luôn, không xổ xuống). */
  items: MenuItem[];
}

/**
 * Admin chia 2 tab:
 *  - "Trên trang web": trang thật hiện trong khung xem trước, rê chuột vào phần nào → "Sửa" / "+ Thêm"
 *    (đích sửa khai báo bằng [appEdit] / [appEditAdd] trong từng component của trang).
 *  - "Cài đặt khác": những thứ KHÔNG hiện trên trang (menu bên dưới). Thêm mục mới không hiện trên trang thì đặt vào đây,
 *    ô không hiện trên trang của 1 mục có hiện thì khai báo ở SectionDef.offsite.
 */
export function buildMenu(): MenuGroup[] {
  const sec = (id: keyof PortfolioData) => SECTIONS.find((s) => s.id === id)!;
  const whole = (id: keyof PortfolioData, label = sec(id).label): MenuItem => ({ id, label, section: id });
  const offsite = (id: keyof PortfolioData, label: string): MenuItem => ({ id: `${id}-offsite`, label, section: id, fields: sec(id).offsite ?? [] });
  return [
    { label: 'Thống kê truy cập', items: [{ id: VISITS_TAB, label: 'Thống kê truy cập' }] },
    { label: 'Cài đặt trang', items: [offsite('site', 'Cài đặt trang')] },
    { label: 'Chat', items: [{ id: CHATS_TAB, label: 'Tin nhắn' }, { ...whole('chatbot'), extra: [{ section: 'notify', title: 'Thông báo Telegram' }] }, whole('chatbotRules')] },
    { label: 'Khách hàng', items: [whole('clients', 'Khách hàng')] },
    { label: 'Thư viện ảnh', items: [{ id: LIBRARY_TAB, label: 'Thư viện ảnh' }] },
    { label: 'Lưu trữ & dung lượng', items: [{ id: STORAGE_TAB, label: 'Lưu trữ & dung lượng' }] },
    { label: 'Chặn IP', items: [{ id: IPS_TAB, label: 'Chặn IP' }] },
  ];
}

export const SECTIONS: SectionDef[] = [
  // ---------------- Nội dung toàn trang ----------------
  {
    id: 'profile',
    label: 'Thông tin cá nhân',
    fields: [
      { key: 'bio', label: 'Tiểu sử', type: 'paragraphs', hint: 'Cách nhau 1 dòng trống để tách đoạn.' },
      { key: 'location', label: 'Địa điểm', type: 'text', hint: 'Để trống sẽ ẩn.' },
      { key: 'email', label: 'Email', type: 'email', hint: 'Để trống sẽ ẩn.' },
      { key: 'phone', label: 'Số điện thoại', type: 'text', hint: 'Để trống sẽ ẩn.' },
    ],
    lists: [
      {
        key: 'equipment',
        label: 'Thiết bị',
        itemName: 'mục thiết bị',
        titleKey: 'label',
        fields: [
          { key: 'label', label: 'Tên mục', type: 'text' },
          { key: 'text', label: 'Nội dung', type: 'textarea', rows: 3, hint: 'Xuống dòng được. Gắn link: bôi đen chữ rồi Ctrl+K.' },
        ],
        create: newGear,
      },
    ],
  },
  {
    id: 'projects',
    label: 'Dự án đã làm',
    fields: [],
    lists: [
      {
        key: 'categories',
        label: 'Thể loại',
        itemName: 'thể loại',
        titleKey: 'name',
        collapsible: true,
        summary: (c) => {
          const albums = c.groups.reduce((n: number, g: any) => n + g.albums.length, 0);
          return `${c.groups.length} thể loại con · ${albums} album`;
        },
        fields: [{ key: 'name', label: 'Tên thể loại', type: 'text' }],
        create: newCategory,
        lists: [
          {
            key: 'groups',
            label: 'Thể loại con',
            itemName: 'thể loại con',
            titleKey: 'name',
            collapsible: true,
            summary: (g) => `${g.albums.length} album`,
            fields: [
              { key: 'name', label: 'Tên thể loại con', type: 'text', hint: 'Để trống sẽ ẩn tên.' },
            ],
            create: newGroup,
            lists: [
              {
                key: 'albums',
                label: 'Album',
                itemName: 'album',
                titleKey: 'title',
                collapsible: true,
                thumbKey: 'cover',
                imagesKey: 'images',
                summary: (a) => a.date,
                moveTargets: (d) =>
                  d.projects.categories.flatMap((c, ci) =>
                    c.groups.map((g, gi) => ({
                      label: `${c.name || '(chưa đặt tên)'} · ${g.name || '(chưa đặt tên)'}`,
                      path: `projects/categories/${ci}/groups/${gi}/albums`,
                      items: g.albums,
                    })),
                  ),
                fields: [
                  { key: 'title', label: 'Tên album', type: 'text' },
                  { key: 'date', label: 'Góc trái', type: 'text' },
                  { key: 'cover', label: 'Ảnh bìa', type: 'image', aspect: '3:2' },
                  { key: 'images', label: 'Ảnh trong album', type: 'images' },
                ],
                create: newProject,
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'experience',
    label: 'Kinh nghiệm',
    fields: [
      { key: 'years', label: 'Số năm', type: 'number', min: 0, max: 100 },
    ],
    lists: [
      {
        key: 'highlights',
        label: 'Thành tích nổi bật',
        itemName: 'thành tích',
        titleKey: 'label',
        fields: [
          { key: 'value', label: 'Con số', type: 'text', stepper: true, hint: 'Giữ Shift khi bấm − / +: 10 đơn vị.' },
          { key: 'label', label: 'Mô tả', type: 'text' },
        ],
        create: newHighlight,
      },
    ],
  },
  {
    id: 'pricing',
    label: 'Bảng giá',
    fields: [
      { key: 'intro', label: 'Lời giới thiệu', type: 'textarea' },
      { key: 'note', label: 'Ghi chú', type: 'textarea' },
      // nội dung cửa sổ nhỏ khi khách bấm ⓘ cuối dòng ghi chú (trống = không hiện ⓘ)
      { key: 'noteInfo', label: 'Chi tiết ghi chú (ⓘ)', type: 'textarea', rows: 5, hint: 'Khách bấm chữ ⓘ cuối dòng Ghi chú thì hiện cửa sổ nhỏ với nội dung này. Để trống = không có ⓘ.' },
    ],
    lists: [
      {
        key: 'categories',
        label: 'Loại gói chụp',
        itemName: 'loại gói',
        titleKey: 'name',
        collapsible: true,
        summary: (c) => `${c.plans.length} gói`,
        fields: [{ key: 'name', label: 'Tên loại gói', type: 'text' }],
        create: newPricingCategory,
        lists: [
          {
            key: 'plans',
            label: 'Các gói chụp',
            itemName: 'gói chụp',
            titleKey: 'name',
            collapsible: true,
            summary: (p) => [vnd(p.price), p.highlighted ? 'nổi bật' : ''].filter(Boolean).join(' · '),
            moveTargets: (d) =>
              d.pricing.categories.map((c, ci) => ({ label: c.name || '(chưa đặt tên)', path: `pricing/categories/${ci}/plans`, items: c.plans })),
            fields: [
              { key: 'name', label: 'Tên gói', type: 'text' },
              // ☐ [nhãn]: tick = làm nổi bật gói; nhãn trống = ẩn
              { key: 'badge', label: 'Nhãn nổi bật', type: 'text', toggle: { key: 'highlighted', title: 'Làm nổi bật gói này' } },
              // [giá gốc] → [giá]: giá gốc trống = không giảm giá (ẩn trên trang)
              { key: 'price', label: 'Giá', type: 'text', money: true, inline: true, before: { key: 'oldPrice', placeholder: 'Giá gốc' } },
              { key: 'unit', label: 'Đơn vị', type: 'text', inline: true },
              { key: 'description', label: 'Mô tả ngắn', type: 'textarea' },
              { key: 'chatInfo', label: 'Thông tin cho chatbot (ẩn trên web)', type: 'textarea', rows: 5 },
            ],
            create: newPlan,
            lists: [
              {
                key: 'features',
                label: 'Quyền lợi',
                itemName: 'quyền lợi',
                titleKey: 'text',
                compact: { toggle: { key: 'bright', title: 'Dòng này sáng tím' }, placeholder: 'Quyền lợi…' },
                fields: [
                  { key: 'text', label: 'Quyền lợi', type: 'text' },
                ],
                create: newFeature,
              },
              {
                // hiện dưới quyền lợi: "Thêm giờ chụp" + mỗi tuỳ chọn 1 dòng "giáđ/30 phút ghi chú"; khách chọn ở thẻ đặt lịch
                key: 'extraTimes',
                label: 'Thêm giờ chụp',
                itemName: 'tùy chọn giờ',
                titleKey: 'price',
                // 1 hàng: [giá] đ/30 phút [ghi chú]; xoá giá rồi rời dòng = xoá dòng
                compact: { money: true, placeholder: '200.000', suffix: 'đ/30 phút', second: { key: 'note', placeholder: 'Ghi chú' } },
                fields: [{ key: 'note', label: 'Ghi chú', type: 'text' }],
                create: newExtraTime,
              },
            ],
          },
        ],
      },
    ],
  },

  {
    id: 'booking',
    label: 'Đặt lịch',
    fields: [
      { key: 'zaloUrl', label: 'Link Zalo', type: 'url', hint: 'Dạng https://zalo.me/số-điện-thoại. Zalo không cho điền sẵn tin nhắn: nội dung được sao chép sẵn để khách dán. Để trống sẽ ẩn nút.' },
      { key: 'messengerUrl', label: 'Link Messenger', type: 'url', hint: 'Dạng https://m.me/tên-trang-hoặc-username. Tin nhắn được điền sẵn vào khung chat (nếu Messenger hỗ trợ) và sao chép sẵn. Để trống sẽ ẩn nút.' },
      { key: 'messageTemplate', label: 'Mẫu tin nhắn', type: 'textarea', rows: 6, hint: '{service} = gói (IN HOA), {extra} = "Thêm giờ:" + mỗi phần thêm 1 dòng (không thêm giờ thì bỏ dòng này), {total} = tổng tiền tạm tính.' },
    ],
  },

  // ---------------- Các phần trên trang ----------------
  {
    id: 'about',
    label: 'Giới thiệu',
    fields: [
      { key: 'extraText', label: 'Thông tin', type: 'textarea', rows: 4, hint: 'Cách 1 dòng trống để tách đoạn. Để trống sẽ ẩn cột này.' },
    ],
  },

  // ---------------- Giao diện chung ----------------
  {
    id: 'site',
    label: 'Chung',
    fields: [
      { key: 'title', label: 'Tiêu đề tab', type: 'text' },
      { key: 'favicon', label: 'Favicon', type: 'image', noEdit: true, hint: 'Nên dùng ảnh vuông.' },
      { key: 'shareImage', label: 'Ảnh chia sẻ link', type: 'image', noEdit: true, hint: 'Hiện kèm link khi gửi qua Messenger, Zalo, Facebook... Làm ảnh ngang đúng cỡ 1200 × 630.' },
      { key: 'logo', label: 'Logo', type: 'image', hint: 'Nên dùng logo MÀU TRẮNG trên NỀN TRONG SUỐT (PNG), ảnh ngang.' },
      { key: 'driveRefreshMinutes', label: 'Làm mới Drive (phút)', type: 'number', min: 1, max: 1440, step: 5, hint: 'Danh sách ảnh trong thư mục Drive (kho ảnh khách) được lưu tạm chừng này phút cho trang tải nhanh. Thêm / xoá ảnh trên Drive thì sau tối đa chừng đó phút web mới cập nhật. Mặc định 5.' },
    ],
    offsite: ['title', 'favicon', 'shareImage', 'driveRefreshMinutes'],
  },
  {
    id: 'footer',
    label: 'Chân trang',
    fields: [],
    lists: [
      {
        key: 'socials',
        label: 'Mạng xã hội',
        itemName: 'mạng xã hội',
        titleKey: 'label',
        fields: [
          { key: 'label', label: 'Tên', type: 'text' },
          { key: 'url', label: 'Link', type: 'url' },
          { key: 'icon', label: 'Icon', type: 'image', noEdit: true, hint: 'Lấy icon từ flaticon.com. Để trống sẽ hiện tên.' },
        ],
        create: newSocial,
      },
    ],
  },

  // ---------------- Khách hàng (riêng tư) ----------------
  {
    id: 'clients',
    label: 'Mã khách hàng & kho ảnh',
    fields: [],
    lists: [
      {
        key: 'items',
        label: 'Khách hàng',
        itemName: 'khách hàng',
        titleKey: 'name',
        collapsible: true,
        accordion: true,
        searchKeys: ['code', 'name'],
        summary: (c) => `${c.code || '(chưa có mã)'}${c.driveFolder?.trim() ? '' : ' · chưa có link Drive'}`,
        fields: [
          {
            key: 'code',
            label: 'Mã',
            type: 'clientCode',
            hint: 'Ô 1: 2 chữ viết tắt tên khách + loại chụp (TN tốt nghiệp · CP concept · SK sự kiện), vd DHTN. Ô 2: ngày chụp ddmmyy, vd 101226. Phần giữa tự tính: |ngày − số thứ tự chữ 1| và |tháng − số thứ tự chữ 2| (A = 01 … Z = 26). Bấm vào mã để copy. Mỗi khách 1 mã khác nhau. Nhớ Lưu.',
          },
          { key: 'name', label: 'Tên khách', type: 'text' },
          {
            key: 'driveFolder',
            label: 'Thư mục Drive',
            type: 'url',
            hint: 'Dán link thư mục Drive của khách (chia sẻ "Bất kỳ ai có đường liên kết đều xem được"). Thư mục con bên trong tự hiện thành thư mục trên web (bấm vào để xem tiếp), ảnh + video hiện thành lưới, xếp theo tên như Drive. Thêm / xoá trên Drive thì web tự cập nhật sau vài phút. Nhớ Lưu.',
          },
          { key: 'flags', label: 'Ảnh gắn cờ', type: 'flags', hint: 'Chỉ xem và gỡ ở đây, không cần Lưu.' },
        ],
        create: newClient,
      },
    ],
  },

  // ---------------- Chat (khung chat + chatbot trả lời giúp) ----------------
  {
    id: 'chatbot',
    label: 'Cài đặt Chat',
    fields: [
      { key: 'enabled', label: 'Hiện khung chat', type: 'checkbox', hint: 'Cần thêm GEMINI_API_KEY trên Vercel thì chatbot mới trả lời giúp được.' },
      { key: 'avatar', label: 'Ảnh đại diện', type: 'image', aspect: '1:1', hint: 'Ảnh của bạn: hiện ở nút "Chat với Draco", đầu khung chat và cạnh tin bạn trả lời. Tin của chatbot luôn dùng icon robot. Để trống sẽ dùng chữ cái đầu của tên.' },
      { key: 'suggestions', label: 'Câu hỏi gợi ý', type: 'lines', hint: 'Mỗi dòng 1 câu.' },
    ],
  },
  {
    id: 'chatbotRules',
    label: 'Chatbot',
    fields: [
      {
        key: 'content',
        label: 'Yêu cầu khi trả lời',
        type: 'textarea',
        rows: 14,
        hint: 'Cách chatbot phải trả lời: giọng văn, độ dài, xưng hô, điều được/không được nói... RIÊNG TƯ: khách không xem được, chỉ chatbot đọc.',
      },
      {
        key: 'knowledge',
        label: 'Thông tin của tôi',
        type: 'textarea',
        rows: 14,
        hint: 'Những điều chatbot cần biết thêm về bạn (thiết bị, chính sách cọc, lịch làm việc...). Nội dung đang hiện trên trang chatbot đã TỰ ĐỌC được, không cần chép lại. RIÊNG TƯ như ô trên.',
      },
    ],
  },
  {
    id: 'notify',
    label: 'Thông báo Telegram',
    fields: [
      { key: 'telegramToken', label: 'Token bot', type: 'text', secret: true, hint: 'Lấy từ @BotFather (/newbot), dạng 123456:ABC... RIÊNG TƯ: khách không xem được. Trống = không báo.' },
      { key: 'telegramChatId', label: 'Chat ID', type: 'text', hint: 'Bấm Start với bot, rồi mở https://api.telegram.org/bot<token>/getUpdates → số trong "chat":{"id": ...}' },
    ],
  },
];
