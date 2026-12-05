// Mô tả các ô nhập ở trang /admin. Mỗi trường hiển thị trên portfolio phải có mặt ở đây.
import { PortfolioData, newCategory, newClient, newGroup, newHighlight, newFeature, newPlan,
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
  | 'flags' // (chỉ xem) ảnh khách đã gắn cờ trong kho ảnh, đọc từ /api/flags theo mã khách
  | 'schedule'; // lịch chụp: bấm buổi Sáng / Chiều để bật / tắt "bận" (mảng "YYYY-MM-DD:am|pm")

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  hint?: string;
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
}

export interface ListDef {
  key: string;
  label: string;
  itemName: string;
  titleKey: string;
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
  /** Nơi có thể chuyển mục này sang (vd: chuyển album sang thể loại con khác). */
  moveTargets?: (d: PortfolioData) => { label: string; list: any[] }[];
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

export interface MenuItem {
  id: string;
  label: string;
  /** Mục nội dung: sửa các ô của mục này (fields: chỉ vài ô; không ghi = mọi ô + danh sách). */
  section?: keyof PortfolioData;
  fields?: string[];
}

export interface MenuGroup {
  label: string;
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
    { label: 'Cài đặt trang', items: [offsite('site', 'Tab trình duyệt, thông báo, ảnh Drive'), offsite('contact', 'Nhận lời nhắn liên hệ'), offsite('booking', 'Đặt lịch: Zalo, Messenger, tin nhắn')] },
    { label: 'Chatbot AI', items: [{ id: CHATS_TAB, label: 'Lịch sử trò chuyện' }, whole('chatbot'), whole('chatbotRules'), whole('chatbotKnowledge')] },
    { label: 'Khách hàng', items: [whole('clients', 'Mã khách hàng & kho ảnh')] },
    { label: 'Hình ảnh', items: [{ id: LIBRARY_TAB, label: 'Thư viện ảnh' }] },
    { label: 'Hệ thống', items: [{ id: STORAGE_TAB, label: 'Lưu trữ & dung lượng' }] },
  ];
}

/** Hướng dẫn dán link thư mục Google Drive. */
const DRIVE_HINT =
  'Dán link thư mục Drive (dạng https://drive.google.com/drive/folders/...). Thư mục phải chia sẻ "Bất kỳ ai có đường liên kết đều xem được". Chỉ lấy ảnh nằm NGAY trong thư mục (không lấy thư mục con), xếp theo tên file. Thêm / xoá ảnh trên Drive thì vài phút sau web tự cập nhật. Nhớ Lưu thì ảnh mới hiện. Có cài GOOGLE_API_KEY trên Vercel thì ảnh giữ chỗ đúng tỉ lệ khi đang tải (không bắt buộc).';

export const SECTIONS: SectionDef[] = [
  // ---------------- Nội dung toàn trang ----------------
  {
    id: 'profile',
    label: 'Thông tin cá nhân',
    fields: [
      { key: 'name', label: 'Họ tên', type: 'text', hint: 'Hiện ở phần mở đầu và các chỗ khác trên trang.' },
      { key: 'role', label: 'Nghề nghiệp / chức danh', type: 'text', hint: 'Hiện dưới tên ở phần mở đầu.' },
      { key: 'bio', label: 'Tiểu sử', type: 'paragraphs', hint: 'Hiện ở phần "Tiểu sử" trong mục Giới thiệu. Cách nhau 1 dòng trống để tách đoạn.' },
      { key: 'equipment', label: 'Thiết bị', type: 'lines', hint: 'Hiện ở phần "Thiết bị". Mỗi dòng 1 món (vd: Máy ảnh: Sony A7 IV). Để trống sẽ ẩn phần này.' },
      { key: 'fields', label: 'Lĩnh vực chụp', type: 'lines', hint: 'Không còn hiện trên trang (phần "Lĩnh vực" giờ hiện các ô số Kinh nghiệm); chatbot vẫn đọc danh sách này. Mỗi dòng 1 lĩnh vực.' },
      { key: 'location', label: 'Địa điểm', type: 'text', hint: 'Để trống sẽ ẩn.' },
      { key: 'email', label: 'Email', type: 'email', hint: 'Để trống sẽ ẩn.' },
      { key: 'phone', label: 'Số điện thoại', type: 'text', hint: 'Để trống sẽ ẩn.' },
    ],
  },
  {
    id: 'projects',
    label: 'Dự án đã làm',
    fields: [
      { key: 'title', label: 'Tiêu đề mục', type: 'text' },
      { key: 'intro', label: 'Lời giới thiệu', type: 'textarea' },
      { key: 'viewLabel', label: 'Chữ "Xem album"', type: 'text' },
      { key: 'photosLabel', label: 'Chữ đơn vị ảnh (vd: "ảnh")', type: 'text' },
      { key: 'chooseHint', label: 'Dòng nhắc dưới các nút thể loại', type: 'text', hint: 'Lúc đầu chưa hiện dự án nào, khách bấm 1 nút thể loại thì mới hiện. Để trống sẽ ẩn.' },
      { key: 'emptyCategory', label: 'Thông báo khi thể loại chưa có dự án', type: 'text' },
      { key: 'emptyAlbum', label: 'Thông báo khi album chưa có ảnh', type: 'text' },
      { key: 'closeLabel', label: 'Chữ nút đóng cửa sổ xem ảnh', type: 'text' },
    ],
    lists: [
      {
        key: 'categories',
        label: 'Thể loại → Thể loại con → Album',
        itemName: 'thể loại',
        titleKey: 'name',
        collapsible: true,
        summary: (c) => {
          const albums = c.groups.reduce((n: number, g: any) => n + g.albums.length, 0);
          return `${c.groups.length} thể loại con · ${albums} album`;
        },
        fields: [{ key: 'name', label: 'Tên thể loại (chữ trên nút)', type: 'text', hint: 'Mỗi thể loại là 1 nút ở mục Dự án (vd: Tốt nghiệp, Concept, Sự kiện).' }],
        create: newCategory,
        lists: [
          {
            key: 'groups',
            label: 'Thể loại con',
            itemName: 'thể loại con',
            titleKey: 'name',
            collapsible: true,
            summary: (g) => `${g.albums.length} album`,
            moveTargets: (d) => d.projects.categories.map((c) => ({ label: c.name || '(chưa đặt tên)', list: c.groups })),
            fields: [
              { key: 'name', label: 'Tên thể loại con', type: 'text', hint: 'Mỗi thể loại con là 1 cuộn phim ngang (vd: Lễ tốt nghiệp, Pre-graduation). Để trống sẽ ẩn tiêu đề cuộn.' },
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
                summary: (a) => [a.date, `${new Set([a.cover, ...a.images].filter(Boolean)).size} ảnh`].filter(Boolean).join(' · '),
                moveTargets: (d) =>
                  d.projects.categories.flatMap((c) =>
                    c.groups.map((g) => ({ label: `${c.name || '(chưa đặt tên)'} › ${g.name || '(không tên)'}`, list: g.albums })),
                  ),
                fields: [
                  { key: 'title', label: 'Tên album', type: 'text', hint: 'Hiện ở cuối thẻ album và góc trái cửa sổ xem ảnh.' },
                  { key: 'date', label: 'Ngày chụp', type: 'text', hint: 'Hiện ở góc trên thẻ album và góc phải cửa sổ xem ảnh.' },
                  { key: 'location', label: 'Địa điểm chụp', type: 'text', hint: 'Để trống sẽ ẩn.' },
                  { key: 'description', label: 'Mô tả', type: 'textarea', hint: 'Hiện trong cửa sổ xem ảnh. Để trống sẽ ẩn.' },
                  { key: 'cover', label: 'Ảnh bìa', type: 'image', aspect: '3:2', hint: 'Để trống sẽ dùng ảnh đầu tiên trong album.' },
                  { key: 'images', label: 'Ảnh trong album', type: 'images', hint: 'Khách bấm vào album sẽ thấy các ảnh này, bấm 1 ảnh để xem phóng to.' },
                  { key: 'driveFolder', label: 'Link thư mục Google Drive', type: 'url', hint: DRIVE_HINT + ' Ảnh Drive hiện sau các ảnh ở trên. Nên chọn ảnh bìa (ảnh bìa không lấy từ Drive).' },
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
      { key: 'title', label: 'Tiêu đề mục', type: 'text' },
      { key: 'years', label: 'Số năm kinh nghiệm', type: 'number', min: 0, max: 100, hint: 'Bấm − / + để giảm / tăng.' },
      { key: 'yearsLabel', label: 'Chữ đi kèm số năm', type: 'text' },
    ],
    lists: [
      {
        key: 'highlights',
        label: 'Thành tích nổi bật',
        itemName: 'thành tích',
        titleKey: 'label',
        fields: [
          { key: 'value', label: 'Con số (vd: 300+)', type: 'text', stepper: true, hint: 'Bấm − / + để giảm / tăng (giữ Shift khi bấm: 10 đơn vị). Chữ đi kèm như "+" được giữ nguyên.' },
          { key: 'label', label: 'Mô tả (vd: Buổi chụp)', type: 'text' },
        ],
        create: newHighlight,
      },
    ],
  },
  {
    id: 'pricing',
    label: 'Bảng giá',
    fields: [
      { key: 'title', label: 'Tiêu đề mục', type: 'text' },
      { key: 'intro', label: 'Lời giới thiệu', type: 'textarea' },
      { key: 'note', label: 'Ghi chú cuối bảng giá', type: 'textarea' },
    ],
    lists: [
      {
        key: 'categories',
        label: 'Loại gói chụp',
        itemName: 'loại gói',
        titleKey: 'name',
        collapsible: true,
        summary: (c) => `${c.plans.length} gói`,
        fields: [{ key: 'name', label: 'Tên loại gói (chữ trên nút)', type: 'text', hint: 'Mỗi loại là 1 nút ở trang Bảng giá (vd: Chân dung, Tốt nghiệp); khách bấm nút để xem các gói của loại đó, mặc định mở loại đầu tiên. Gói xếp theo số lượng: 1 · 2 · 3 · 2-2 · 3-2 · 3-3.' }],
        create: newPricingCategory,
        lists: [
          {
            key: 'plans',
            label: 'Các gói chụp',
            itemName: 'gói chụp',
            titleKey: 'name',
            collapsible: true,
            summary: (p) => [p.price, p.highlighted ? 'nổi bật' : ''].filter(Boolean).join(' · '),
            moveTargets: (d) => d.pricing.categories.map((c) => ({ label: c.name || '(chưa đặt tên)', list: c.plans })),
            fields: [
              { key: 'name', label: 'Tên gói', type: 'text' },
              { key: 'price', label: 'Giá', type: 'text', hint: 'Ghi tự do, vd: 1.500.000đ hoặc "Liên hệ".' },
              { key: 'unit', label: 'Đơn vị (vd: /buổi)', type: 'text' },
              { key: 'description', label: 'Mô tả ngắn', type: 'textarea' },
              { key: 'highlighted', label: 'Làm nổi bật gói này', type: 'checkbox', hint: 'Gói nổi bật có viền tím phát sáng.' },
              { key: 'badge', label: 'Nhãn (vd: Phổ biến)', type: 'text', hint: 'Để trống sẽ ẩn.' },
              { key: 'buttonLabel', label: 'Chữ nút chọn gói', type: 'text', hint: 'Bấm nút: gói được điền vào form đặt lịch bên dưới và trang cuộn xuống lịch.' },
            ],
            create: newPlan,
            lists: [
              {
                key: 'features',
                label: 'Quyền lợi',
                itemName: 'quyền lợi',
                titleKey: 'text',
                fields: [
                  { key: 'text', label: 'Quyền lợi', type: 'text' },
                  { key: 'bright', label: 'Dấu ✓ sáng hơn', type: 'checkbox', hint: 'Dấu ✓ đầu dòng này có màu tím nhạt phát sáng thay vì xám.' },
                ],
                create: newFeature,
              },
            ],
          },
        ],
      },
    ],
  },

  {
    id: 'booking',
    label: 'Lịch chụp & đặt lịch',
    fields: [
      { key: 'busy', label: 'Lịch bận', type: 'schedule', hint: 'Bấm vào buổi Sáng / Chiều để đánh dấu ĐÃ CÓ LỊCH (màu tím), bấm lại để bỏ. Khách chỉ xem được tháng này và tháng sau; ở đây bạn xem được 12 tháng trước tới 24 tháng sau.' },
      { key: 'title', label: 'Tiêu đề mục "Lịch chụp" (trang chủ)', type: 'text' },
      { key: 'intro', label: 'Lời giới thiệu dưới tiêu đề (trang chủ)', type: 'textarea', hint: 'Để trống sẽ ẩn.' },
      { key: 'bookButton', label: 'Chữ nút "Đặt lịch" (trang chủ)', type: 'text', hint: 'Bấm sẽ sang trang Bảng giá. Để trống sẽ ẩn nút.' },
      { key: 'monthFormat', label: 'Tên tháng trên lịch', type: 'text', hint: '{m} = tháng, {y} = năm. Vd: Tháng {m} / {y}' },
      { key: 'weekdays', label: 'Tên 7 thứ (bắt đầu từ Chủ nhật)', type: 'tags', hint: 'Cách nhau bằng dấu phẩy, vd: CN, T2, T3, T4, T5, T6, T7' },
      { key: 'prevLabel', label: 'Tên nút tháng trước (cho trình đọc màn hình)', type: 'text' },
      { key: 'nextLabel', label: 'Tên nút tháng sau (cho trình đọc màn hình)', type: 'text' },
      { key: 'morningLabel', label: 'Chữ buổi sáng', type: 'text' },
      { key: 'afternoonLabel', label: 'Chữ buổi chiều', type: 'text' },
      { key: 'busyLabel', label: 'Chữ chú thích buổi bận', type: 'text' },
      { key: 'freeLabel', label: 'Chữ chú thích buổi trống', type: 'text' },
      { key: 'formTitle', label: 'Tiêu đề phần đặt lịch (trang Bảng giá)', type: 'text' },
      { key: 'formIntro', label: 'Lời hướng dẫn phần đặt lịch', type: 'textarea', hint: 'Để trống sẽ ẩn.' },
      { key: 'nameLabel', label: 'Nhãn ô tên', type: 'text' },
      { key: 'namePlaceholder', label: 'Chữ mờ trong ô tên', type: 'text' },
      { key: 'serviceLabel', label: 'Nhãn ô loại dịch vụ', type: 'text' },
      { key: 'servicePlaceholder', label: 'Chữ khi chưa chọn gói', type: 'text' },
      { key: 'timeLabel', label: 'Nhãn thời gian', type: 'text' },
      { key: 'startLabel', label: 'Chữ "Bắt đầu"', type: 'text' },
      { key: 'endLabel', label: 'Chữ "Kết thúc"', type: 'text' },
      { key: 'submitLabel', label: 'Chữ nút đặt lịch', type: 'text' },
      { key: 'invalidMessage', label: 'Nhắc khi điền thiếu / sai', type: 'textarea' },
      { key: 'conflictMessage', label: 'Báo trùng lịch (chữ tím)', type: 'textarea' },
      { key: 'dialogTitle', label: 'Tiêu đề hộp xem lại thông tin', type: 'text' },
      { key: 'zaloLabel', label: 'Chữ nút gửi qua Zalo', type: 'text' },
      { key: 'messengerLabel', label: 'Chữ nút gửi qua Messenger', type: 'text' },
      { key: 'backLabel', label: 'Chữ nút sửa lại', type: 'text' },
      { key: 'copiedNotice', label: 'Thông báo sau khi mở Zalo / Messenger', type: 'textarea', hint: 'Để trống sẽ ẩn.' },
      { key: 'splitTime', label: 'Giờ chia buổi sáng / chiều', type: 'text', hint: 'Định dạng HH:mm. Sáng: trước giờ này; chiều: từ giờ này tới hết ngày. Dùng để báo trùng lịch.' },
      { key: 'zaloUrl', label: 'Link Zalo', type: 'url', hint: 'Dạng https://zalo.me/số-điện-thoại. Zalo không cho điền sẵn tin nhắn: nội dung được sao chép sẵn để khách dán. Để trống sẽ ẩn nút.' },
      { key: 'messengerUrl', label: 'Link Messenger', type: 'url', hint: 'Dạng https://m.me/tên-trang-hoặc-username. Tin nhắn được điền sẵn vào khung chat (nếu Messenger hỗ trợ) và sao chép sẵn. Để trống sẽ ẩn nút.' },
      { key: 'messageTemplate', label: 'Mẫu tin nhắn gửi đi', type: 'textarea', rows: 6, hint: '{name} = tên, {service} = gói, {start} / {end} = giờ bắt đầu / kết thúc (hh:mm dd/mm).' },
    ],
    offsite: ['splitTime', 'zaloUrl', 'messengerUrl', 'messageTemplate'],
  },

  // ---------------- Các phần trên trang ----------------
  {
    id: 'hero',
    label: 'Phần mở đầu',
    fields: [
      { key: 'backgroundImage', label: 'Ảnh nền', type: 'image', hint: 'Nên dùng ảnh ngang, đẹp nhất của bạn. Tên và chức danh sửa ở "Thông tin cá nhân".' },
      { key: 'nextLabel', label: 'Nhãn mũi tên phải (sang phần kế, trang Home)', type: 'text', hint: 'Mũi tên ở mép phải màn hình (máy tính) chỉ là icon; chữ này hiện khi rê chuột và đọc cho trình đọc màn hình.' },
      { key: 'prevLabel', label: 'Nhãn mũi tên trái (về phần trước)', type: 'text', hint: 'Mũi tên ở mép trái màn hình. Hiện khi rê chuột và đọc cho trình đọc màn hình.' },
      { key: 'exploreLabel', label: 'Chữ "Khám phá" dưới Photographer', type: 'text', hint: 'Bấm vào thì sang phần kế (Giới thiệu). Để trống sẽ ẩn.' },
    ],
  },
  {
    id: 'about',
    label: 'Giới thiệu',
    fields: [
      { key: 'title', label: 'Tiêu đề mục', type: 'text', hint: 'Nội dung tiểu sử, thiết bị, lĩnh vực sửa ở "Thông tin cá nhân"; phần Kinh nghiệm sửa ở "Kinh nghiệm". Các phần hiện lần lượt từ trên xuống.' },
      { key: 'bioTab', label: 'Tiêu đề phần "Tiểu sử"', type: 'text' },
      { key: 'equipmentTab', label: 'Tiêu đề phần "Thiết bị"', type: 'text' },
      { key: 'fieldsTab', label: 'Tiêu đề phần "Lĩnh vực"', type: 'text', hint: 'Phần "Lĩnh vực" hiện các ô số của mục Kinh nghiệm (xếp ngang). Để trống thì dùng tiêu đề của mục Kinh nghiệm.' },
      { key: 'locationLabel', label: 'Nhãn địa điểm', type: 'text' },
      { key: 'emailLabel', label: 'Nhãn email', type: 'text' },
      { key: 'phoneLabel', label: 'Nhãn điện thoại', type: 'text' },
    ],
  },
  {
    id: 'contact',
    label: 'Liên hệ',
    fields: [
      { key: 'title', label: 'Tiêu đề mục', type: 'text' },
      { key: 'intro', label: 'Lời mở đầu', type: 'textarea' },
      { key: 'nameLabel', label: 'Nhãn ô họ tên', type: 'text' },
      { key: 'emailLabel', label: 'Nhãn ô email', type: 'text' },
      { key: 'messageLabel', label: 'Nhãn ô lời nhắn', type: 'text' },
      { key: 'submitLabel', label: 'Chữ nút gửi', type: 'text' },
      { key: 'recipientEmail', label: 'Email nhận lời nhắn', type: 'email' },
      { key: 'subjectPrefix', label: 'Tiêu đề email (đứng trước tên người gửi)', type: 'text' },
    ],
    offsite: ['recipientEmail', 'subjectPrefix'],
  },
  {
    id: 'gallery',
    label: 'Trang "Ảnh của bạn"',
    fields: [
      { key: 'title', label: 'Tiêu đề trang', type: 'text' },
      { key: 'intro', label: 'Lời hướng dẫn', type: 'textarea' },
      { key: 'codeLabel', label: 'Nhãn ô nhập mã', type: 'text' },
      { key: 'codePlaceholder', label: 'Chữ gợi ý trong ô nhập mã', type: 'text' },
      { key: 'submitLabel', label: 'Chữ nút xem ảnh', type: 'text' },
      { key: 'emptyError', label: 'Báo lỗi khi chưa nhập mã', type: 'text' },
      { key: 'backLabel', label: 'Chữ nút "Nhập mã khác"', type: 'text', hint: 'Hiện bên phải tên khách trong kho ảnh và khi sai mã / lỗi. Để trống sẽ ẩn trong kho ảnh. Tiêu đề kho ảnh là tên khách (sửa ở Cài đặt khác → Khách hàng).' },
      { key: 'loading', label: 'Chữ khi đang tải', type: 'text', hint: 'Dùng cả ở cửa sổ album khi đang lấy ảnh từ Google Drive.' },
      { key: 'notFound', label: 'Báo sai mã khách hàng', type: 'textarea' },
      { key: 'emptyFolder', label: 'Thư mục chưa có ảnh', type: 'text' },
      { key: 'driveError', label: 'Báo lỗi khi không tải được ảnh', type: 'textarea' },
      { key: 'retryLabel', label: 'Chữ nút thử lại (khi không tải được ảnh)', type: 'text' },
      { key: 'upLabel', label: 'Chữ nút quay lại thư mục trên', type: 'text' },
      { key: 'photosLabel', label: 'Đơn vị ảnh (vd: ảnh)', type: 'text' },
      { key: 'videosLabel', label: 'Đơn vị video (vd: video)', type: 'text' },
      { key: 'closeLabel', label: 'Chữ nút đóng ảnh phóng to / video (cho trình đọc màn hình)', type: 'text' },
      { key: 'selectedLabel', label: 'Thanh công cụ: chữ sau số ảnh đang chọn (vd: đã chọn)', type: 'text', hint: 'Thanh công cụ chỉ hiện khi khách đang chọn ít nhất 1 ảnh.' },
      { key: 'tickedLabel', label: 'Thanh công cụ: chữ sau số ảnh đã tick (vd: đã tick)', type: 'text' },
      { key: 'tickLabel', label: 'Chữ nút tick tất cả ảnh trong thư mục', type: 'text' },
      { key: 'untickLabel', label: 'Chữ nút bỏ tick tất cả ảnh', type: 'text' },
      { key: 'resetLabel', label: 'Chữ nút "Huỷ" (bỏ chọn + bỏ tick mọi ảnh)', type: 'text' },
      { key: 'downloadLabel', label: 'Chữ nút tải về', type: 'text', hint: 'Tải các ảnh ĐÃ TICK (file gốc từ Drive), lần lượt từng file vào thư mục Tải xuống của khách.' },
      { key: 'zippingLabel', label: 'Chữ khi đang tải nhiều file', type: 'text', hint: '{done} = số file đã tải, {total} = tổng số file.' },
      { key: 'cancelLabel', label: 'Chữ nút huỷ (huỷ tải, huỷ gỡ toàn bộ cờ)', type: 'text' },
      { key: 'downloadError', label: 'Báo lỗi khi tải về không được', type: 'text' },
      { key: 'flagLabel', label: 'Chữ gợi ý khi rê chuột lên cờ mờ trên ảnh (gắn cờ)', type: 'text', hint: 'Bấm icon cờ trên từng ảnh để gắn / gỡ cờ ảnh đó. Xem ảnh khách gắn cờ ở Cài đặt khác → Khách hàng → từng khách.' },
      { key: 'photosTabLabel', label: 'Chữ tab "Ảnh" (dưới tên khách)', type: 'text' },
      { key: 'flaggedLabel', label: 'Chữ tab "Gắn cờ" (ảnh đã gắn cờ, cạnh tab Ảnh)', type: 'text' },
      { key: 'flagIcon', label: 'Icon cờ trên ảnh đã gắn cờ', type: 'image', noEdit: true, hint: 'Hiện góc trên phải ảnh đã gắn cờ. Để trống sẽ dùng ký hiệu ⚑ màu tím.' },
      { key: 'flaggedEmpty', label: 'Khi chưa gắn cờ ảnh nào', type: 'textarea' },
      { key: 'notePlaceholder', label: 'Chữ gợi ý ô ghi chú', type: 'text', hint: 'Ghi chú tối đa 1000 ký tự.' },
      { key: 'noteButtonLabel', label: 'Chữ gợi ý nút ghi chú (góc trên trái ảnh đã gắn cờ)', type: 'text' },
      { key: 'saveNoteLabel', label: 'Chữ nút lưu ghi chú', type: 'text' },
      { key: 'noteIcon', label: 'Icon ghi chú (chưa có ghi chú, dạng viền)', type: 'image', noEdit: true, hint: 'Để trống sẽ dùng hình đám mây viền trắng.' },
      { key: 'noteIconFilled', label: 'Icon ghi chú (đã có ghi chú, tô đặc)', type: 'image', noEdit: true, hint: 'Để trống sẽ dùng hình đám mây tô tím.' },
      { key: 'removeFlagLabel', label: 'Chữ nút gỡ cờ', type: 'text', hint: 'Nút góc trên phải ảnh trong khung ảnh đã gắn cờ; cũng là chữ gợi ý khi rê chuột lên cờ trong lưới ảnh.' },
      { key: 'removeAllLabel', label: 'Chữ nút gỡ toàn bộ cờ (trong khung ảnh đã gắn cờ)', type: 'text' },
      { key: 'removeAllQuestion', label: 'Câu hỏi xác nhận gỡ toàn bộ cờ', type: 'text', hint: '{count} = số ảnh đang gắn cờ.' },
      { key: 'removeAllConfirmLabel', label: 'Chữ nút đồng ý gỡ toàn bộ cờ', type: 'text', hint: 'Nút huỷ dùng chữ "Chữ nút huỷ" ở trên.' },
      { key: 'flagError', label: 'Báo lỗi khi gắn cờ không được', type: 'text' },
      { key: 'videoError', label: 'Báo lỗi khi không phát được video', type: 'textarea' },
      { key: 'playLabel', label: 'Nút phát video (cho trình đọc màn hình)', type: 'text' },
      { key: 'pauseLabel', label: 'Nút dừng video (cho trình đọc màn hình)', type: 'text' },
    ],
  },

  // ---------------- Giao diện chung ----------------
  {
    id: 'site',
    label: 'Chung',
    fields: [
      { key: 'title', label: 'Tiêu đề tab trình duyệt', type: 'text' },
      { key: 'favicon', label: 'Favicon (icon trên tab)', type: 'image', noEdit: true, hint: 'Nên dùng ảnh vuông.' },
      { key: 'logo', label: 'Logo (góc trái menu)', type: 'image', hint: 'Nên dùng logo MÀU TRẮNG trên NỀN TRONG SUỐT (PNG), ảnh ngang. Để trống sẽ hiện chữ logo bên dưới.' },
      { key: 'logoText', label: 'Chữ logo', type: 'text', hint: 'Hiện khi không có ảnh logo; khi có logo thì dùng làm chữ thay thế (alt) cho trình đọc màn hình.' },
      { key: 'updateMessage', label: 'Thông báo khi có bản cập nhật mới', type: 'text', hint: 'Hiện ở góc dưới phải khi web vừa được deploy bản mới.' },
      { key: 'updateButton', label: 'Chữ nút tải lại trang', type: 'text' },
      { key: 'driveRefreshMinutes', label: 'Làm mới ảnh Google Drive sau (phút)', type: 'number', min: 1, max: 1440, step: 5, hint: 'Danh sách ảnh trong thư mục Drive (album + kho ảnh khách) được lưu tạm chừng này phút cho trang tải nhanh. Thêm / xoá ảnh trên Drive thì sau tối đa chừng đó phút web mới cập nhật. Mặc định 5.' },
    ],
    offsite: ['title', 'favicon', 'updateMessage', 'updateButton', 'driveRefreshMinutes'],
  },
  {
    id: 'nav',
    label: 'Menu',
    fields: [
      { key: 'home', label: 'Nút trang "Home"', type: 'text', hint: 'Trang chủ (/). Nút của trang đang xem sẽ có màu tím. Để trống sẽ ẩn nút.' },
      { key: 'pricing', label: 'Nút trang "Bảng giá"', type: 'text', hint: 'Trang /bang-gia. Để trống sẽ ẩn nút.' },
      { key: 'gallery', label: 'Nút trang "Ảnh của bạn"', type: 'text', hint: 'Trang /anh-cua-ban. Để trống sẽ ẩn nút.' },
      { key: 'menuIcon', label: 'Icon nút menu (trên điện thoại)', type: 'image', noEdit: true, hint: 'Để trống sẽ dùng ký hiệu ☰.' },
    ],
  },
  {
    id: 'footer',
    label: 'Chân trang',
    fields: [{ key: 'text', label: 'Dòng bản quyền', type: 'text', hint: '{year} sẽ tự thay bằng năm hiện tại.' }],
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
            label: 'Mã khách hàng',
            type: 'text',
            hint: 'Tự tạo mã ngẫu nhiên khi thêm khách; bạn sửa lại tuỳ ý (mỗi khách 1 mã KHÁC NHAU, không phân biệt hoa thường). Gửi cho khách mã này hoặc link /anh-cua-ban/MÃ. Danh sách mã là riêng tư, khách không xem được mã của người khác.',
          },
          { key: 'name', label: 'Tên khách', type: 'text', hint: 'Hiện làm tiêu đề kho ảnh.' },
          {
            key: 'driveFolder',
            label: 'Link thư mục Google Drive',
            type: 'url',
            hint: 'Dán link thư mục Drive của khách (chia sẻ "Bất kỳ ai có đường liên kết đều xem được"). Thư mục con bên trong tự hiện thành thư mục trên web (bấm vào để xem tiếp), ảnh + video hiện thành lưới, xếp theo tên như Drive. Thêm / xoá trên Drive thì web tự cập nhật sau vài phút. Nhớ Lưu.',
          },
          { key: 'flags', label: 'Ảnh khách đã gắn cờ', type: 'flags', hint: 'Ảnh / video khách gắn cờ trong kho ảnh (muốn hậu kỳ hoặc có ghi chú). Chỉ xem và gỡ ở đây, không cần Lưu.' },
        ],
        create: newClient,
      },
    ],
  },

  // ---------------- Chatbot AI ----------------
  {
    id: 'chatbot',
    label: 'Giao diện chatbot',
    fields: [
      { key: 'enabled', label: 'Bật chatbot ở góc dưới phải trang chủ', type: 'checkbox', hint: 'Cần thêm GEMINI_API_KEY trên Vercel thì chatbot mới trả lời được.' },
      { key: 'launcherLabel', label: 'Chữ trên nút mở chat', type: 'text' },
      { key: 'launcherIcon', label: 'Icon nút mở chat', type: 'image', noEdit: true, hint: 'Lấy icon từ flaticon.com. Để trống sẽ chỉ hiện chữ.' },
      { key: 'title', label: 'Tiêu đề khung chat', type: 'text' },
      { key: 'subtitle', label: 'Dòng phụ dưới tiêu đề', type: 'text', hint: 'Để trống sẽ ẩn.' },
      { key: 'avatar', label: 'Ảnh đại diện của trợ lý', type: 'image', aspect: '1:1', hint: 'Để trống sẽ dùng chữ cái đầu của tên.' },
      { key: 'greeting', label: 'Lời chào đầu tiên', type: 'textarea' },
      { key: 'suggestions', label: 'Câu hỏi gợi ý', type: 'lines', hint: 'Mỗi dòng 1 câu. Khách bấm vào là gửi luôn.' },
      { key: 'placeholder', label: 'Chữ mờ trong ô nhập', type: 'text' },
      { key: 'sendLabel', label: 'Chữ nút gửi', type: 'text' },
      { key: 'closeLabel', label: 'Chữ nút đóng (cho trình đọc màn hình)', type: 'text' },
      { key: 'typingText', label: 'Chữ khi đang chờ trả lời', type: 'text' },
      { key: 'errorMessage', label: 'Thông báo khi lỗi', type: 'textarea' },
      { key: 'ownerBadge', label: 'Nhãn trên tin bạn trả lời trực tiếp', type: 'text', hint: 'Hiện cạnh tên của bạn (lấy từ "Thông tin cá nhân"). Để trống sẽ ẩn nhãn.' },
      { key: 'pausedNotice', label: 'Thông báo khi bot đang tạm dừng', type: 'textarea', hint: 'Hiện cho khách khi bạn đang tự trả lời cuộc trò chuyện đó (bot AI không trả lời).' },
    ],
  },
  {
    id: 'chatbotRules',
    label: 'Yêu cầu khi trả lời',
    fields: [
      {
        key: 'content',
        label: 'Nội dung file "Yêu cầu khi trả lời"',
        type: 'textarea',
        rows: 18,
        hint: 'Cách chatbot phải trả lời: giọng văn, độ dài, xưng hô, điều được/không được nói... File này RIÊNG TƯ: khách không xem được, chỉ chatbot đọc.',
      },
    ],
  },
  {
    id: 'chatbotKnowledge',
    label: 'Thông tin của tôi',
    fields: [
      {
        key: 'content',
        label: 'Nội dung file "Thông tin của tôi"',
        type: 'textarea',
        rows: 18,
        hint: 'Những điều chatbot cần biết thêm về bạn (thiết bị, chính sách cọc, lịch làm việc...). Mọi nội dung đang hiện trên trang (thông tin cá nhân, dự án, bảng giá, liên hệ...) chatbot đã TỰ ĐỌC được, không cần chép lại. File này RIÊNG TƯ như file trên.',
      },
    ],
  },
];
