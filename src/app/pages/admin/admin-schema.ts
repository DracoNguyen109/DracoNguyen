// Mô tả các ô nhập ở trang /admin. Mỗi trường hiển thị trên portfolio phải có mặt ở đây.
import { PortfolioData, newHighlight, newPlan, newProject, newSocial } from '../../data/portfolio.data';

export type FieldType =
  | 'text'
  | 'textarea'
  | 'image' // 1 ảnh
  | 'images' // album nhiều ảnh
  | 'number'
  | 'checkbox'
  | 'tags' // cách nhau bằng dấu phẩy
  | 'lines' // mỗi dòng 1 mục
  | 'paragraphs' // cách nhau bằng dòng trống
  | 'email'
  | 'url';

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  hint?: string;
  min?: number;
  max?: number;
  /** Số dòng của ô textarea (mặc định 3). */
  rows?: number;
}

export interface ListDef {
  key: string;
  label: string;
  itemName: string;
  titleKey: string;
  fields: FieldDef[];
  create: () => object;
}

export interface SectionDef {
  id: keyof PortfolioData;
  label: string;
  fields: FieldDef[];
  lists?: ListDef[];
}

/** Các trang đặc biệt (không phải form nội dung). */
export const LIBRARY_TAB = 'library';
export const STORAGE_TAB = 'storage';
export const CHATS_TAB = 'chats';

export interface MenuGroup {
  label: string;
  items: { id: string; label: string }[];
}

/** Menu admin: nhóm lớn → các mục nhỏ. Thêm mục nội dung mới thì nhớ thêm vào đây. */
export function buildMenu(): MenuGroup[] {
  const label = (id: string) => SECTIONS.find((s) => s.id === id)!.label;
  const items = (...ids: string[]) => ids.map((id) => ({ id, label: label(id) }));
  return [
    { label: 'Nội dung toàn trang', items: items('profile', 'projects', 'experience', 'pricing') },
    { label: 'Các phần trên trang', items: items('hero', 'about', 'contact', 'gallery') },
    { label: 'Giao diện chung', items: items('site', 'nav', 'footer') },
    { label: 'Chatbot AI', items: [{ id: CHATS_TAB, label: 'Lịch sử trò chuyện' }, ...items('chatbot', 'chatbotRules', 'chatbotKnowledge')] },
    { label: 'Hình ảnh', items: [{ id: LIBRARY_TAB, label: 'Thư viện ảnh' }] },
    { label: 'Hệ thống', items: [{ id: STORAGE_TAB, label: 'Lưu trữ & dung lượng' }] },
  ];
}

export const SECTIONS: SectionDef[] = [
  // ---------------- Nội dung toàn trang ----------------
  {
    id: 'profile',
    label: 'Thông tin cá nhân',
    fields: [
      { key: 'name', label: 'Họ tên', type: 'text', hint: 'Hiện ở phần mở đầu và các chỗ khác trên trang.' },
      { key: 'role', label: 'Nghề nghiệp / chức danh', type: 'text', hint: 'Hiện màu tím dưới tên ở phần mở đầu.' },
      { key: 'avatar', label: 'Ảnh đại diện', type: 'image', hint: 'Đẹp nhất là ảnh dọc ĐÃ TÁCH NỀN (PNG nền trong suốt), độ trong suốt được giữ khi chuyển sang WebP. Để trống sẽ hiện chữ cái đầu của tên.' },
      { key: 'bio', label: 'Giới thiệu bản thân', type: 'paragraphs', hint: 'Cách nhau 1 dòng trống để tách đoạn.' },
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
    ],
    lists: [
      {
        key: 'items',
        label: 'Danh sách dự án',
        itemName: 'dự án',
        titleKey: 'title',
        fields: [
          { key: 'title', label: 'Tên dự án', type: 'text' },
          { key: 'category', label: 'Thể loại (vd: Ảnh cưới, Kỷ yếu...)', type: 'text' },
          { key: 'date', label: 'Thời gian', type: 'text' },
          { key: 'location', label: 'Địa điểm chụp', type: 'text' },
          { key: 'description', label: 'Mô tả', type: 'textarea' },
          { key: 'cover', label: 'Ảnh bìa', type: 'image', hint: 'Để trống sẽ dùng ảnh đầu tiên trong album.' },
          { key: 'images', label: 'Album ảnh', type: 'images', hint: 'Khách bấm vào dự án sẽ xem các ảnh này ở chế độ phóng to.' },
        ],
        create: newProject,
      },
    ],
  },
  {
    id: 'experience',
    label: 'Kinh nghiệm',
    fields: [
      { key: 'title', label: 'Tiêu đề mục', type: 'text' },
      { key: 'intro', label: 'Lời giới thiệu', type: 'textarea' },
      { key: 'years', label: 'Số năm kinh nghiệm', type: 'number', min: 0, max: 100 },
      { key: 'yearsLabel', label: 'Chữ đi kèm số năm', type: 'text' },
    ],
    lists: [
      {
        key: 'highlights',
        label: 'Thành tích nổi bật',
        itemName: 'thành tích',
        titleKey: 'label',
        fields: [
          { key: 'value', label: 'Con số (vd: 300+)', type: 'text' },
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
        key: 'items',
        label: 'Các gói chụp',
        itemName: 'gói chụp',
        titleKey: 'name',
        fields: [
          { key: 'name', label: 'Tên gói', type: 'text' },
          { key: 'price', label: 'Giá', type: 'text', hint: 'Ghi tự do, vd: 1.500.000đ hoặc "Liên hệ".' },
          { key: 'unit', label: 'Đơn vị (vd: /buổi)', type: 'text' },
          { key: 'description', label: 'Mô tả ngắn', type: 'textarea' },
          { key: 'features', label: 'Quyền lợi', type: 'lines', hint: 'Mỗi dòng 1 quyền lợi.' },
          { key: 'highlighted', label: 'Làm nổi bật gói này', type: 'checkbox' },
          { key: 'badge', label: 'Nhãn (vd: Phổ biến)', type: 'text', hint: 'Để trống sẽ ẩn.' },
          { key: 'buttonLabel', label: 'Chữ trên nút', type: 'text' },
        ],
        create: newPlan,
      },
    ],
  },

  // ---------------- Các phần trên trang ----------------
  {
    id: 'hero',
    label: 'Phần mở đầu',
    fields: [
      { key: 'greeting', label: 'Chữ đứng trước tên (vd: Mình là)', type: 'text', hint: 'Tên và chức danh (màu tím) sửa ở "Thông tin cá nhân".' },
      { key: 'tagline', label: 'Câu giới thiệu ngắn', type: 'textarea', hint: 'Để trống sẽ ẩn.' },
      { key: 'primaryButton', label: 'Chữ nút chính (tới Dự án)', type: 'text', hint: 'Để trống sẽ ẩn nút.' },
      { key: 'secondaryButton', label: 'Chữ nút phụ (tới Bảng giá)', type: 'text', hint: 'Để trống sẽ ẩn nút.' },
      { key: 'backgroundImage', label: 'Ảnh nền', type: 'image', hint: 'Nên dùng ảnh ngang, đẹp nhất của bạn.' },
    ],
  },
  {
    id: 'about',
    label: 'Giới thiệu',
    fields: [
      { key: 'title', label: 'Tiêu đề mục', type: 'text', hint: 'Nội dung giới thiệu sửa ở "Thông tin cá nhân".' },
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
      { key: 'resultTitle', label: 'Tiêu đề kho ảnh', type: 'text', hint: '{code} sẽ tự thay bằng mã khách nhập.' },
      { key: 'resultMessage', label: 'Thông báo trong kho ảnh', type: 'textarea', hint: 'Tạm thời hiện câu này cho mọi mã (kho ảnh sẽ làm kỹ hơn sau).' },
      { key: 'backLabel', label: 'Chữ nút "Nhập mã khác"', type: 'text' },
    ],
  },

  // ---------------- Giao diện chung ----------------
  {
    id: 'site',
    label: 'Chung',
    fields: [
      { key: 'title', label: 'Tiêu đề tab trình duyệt', type: 'text' },
      { key: 'favicon', label: 'Favicon (icon trên tab)', type: 'image', hint: 'Nên dùng ảnh vuông.' },
      { key: 'logoText', label: 'Chữ logo (góc trái menu)', type: 'text' },
      { key: 'updateMessage', label: 'Thông báo khi có bản cập nhật mới', type: 'text', hint: 'Hiện ở góc dưới phải khi web vừa được deploy bản mới.' },
      { key: 'updateButton', label: 'Chữ nút tải lại trang', type: 'text' },
      { key: 'introEnabled', label: 'Bật intro chữ ký khi vào web', type: 'checkbox', hint: 'Intro chạy 1 lần mỗi phiên. Thêm ?intro vào cuối địa chỉ web để xem lại.' },
      { key: 'introSignature', label: 'Ảnh chữ ký cho intro', type: 'image', hint: 'Dùng ảnh chữ ký MÀU TRẮNG trên NỀN TRONG SUỐT (PNG). Phần trắng sẽ là "ô cửa" nhìn xuyên vào trang web.' },
    ],
  },
  {
    id: 'nav',
    label: 'Menu',
    fields: [
      { key: 'home', label: 'Nút trang "Home"', type: 'text', hint: 'Trang chủ (/). Nút của trang đang xem sẽ có màu tím. Để trống sẽ ẩn nút.' },
      { key: 'pricing', label: 'Nút trang "Bảng giá"', type: 'text', hint: 'Trang /bang-gia. Để trống sẽ ẩn nút.' },
      { key: 'gallery', label: 'Nút trang "Ảnh của bạn"', type: 'text', hint: 'Trang /anh-cua-ban. Để trống sẽ ẩn nút.' },
      { key: 'menuIcon', label: 'Icon nút menu (trên điện thoại)', type: 'image', hint: 'Để trống sẽ dùng ký hiệu ☰.' },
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
          { key: 'icon', label: 'Icon', type: 'image', hint: 'Lấy icon từ flaticon.com. Để trống sẽ hiện tên.' },
        ],
        create: newSocial,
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
      { key: 'launcherIcon', label: 'Icon nút mở chat', type: 'image', hint: 'Lấy icon từ flaticon.com. Để trống sẽ chỉ hiện chữ.' },
      { key: 'title', label: 'Tiêu đề khung chat', type: 'text' },
      { key: 'subtitle', label: 'Dòng phụ dưới tiêu đề', type: 'text', hint: 'Để trống sẽ ẩn.' },
      { key: 'avatar', label: 'Ảnh đại diện của trợ lý', type: 'image', hint: 'Để trống sẽ dùng chữ cái đầu của tên.' },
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
