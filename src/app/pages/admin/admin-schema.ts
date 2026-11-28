// Mô tả các ô nhập ở trang /admin. Mỗi trường hiển thị trên portfolio phải có mặt ở đây.
import { PortfolioData, newProject, newSkill, newSocial } from '../../data/portfolio.data';

export type FieldType = 'text' | 'textarea' | 'image' | 'number' | 'tags' | 'paragraphs' | 'email' | 'url';

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  hint?: string;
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

export interface MenuGroup {
  label: string;
  items: { id: string; label: string }[];
}

/** Menu admin: nhóm lớn → các mục nhỏ. Thêm mục nội dung mới thì nhớ thêm vào đây. */
export function buildMenu(): MenuGroup[] {
  const label = (id: string) => SECTIONS.find((s) => s.id === id)!.label;
  const items = (...ids: string[]) => ids.map((id) => ({ id, label: label(id) }));
  return [
    { label: 'Nội dung trang chủ', items: items('hero', 'about', 'skills', 'projects', 'contact') },
    { label: 'Giao diện chung', items: items('site', 'nav', 'footer') },
    { label: 'Hình ảnh', items: [{ id: LIBRARY_TAB, label: 'Thư viện ảnh' }] },
    { label: 'Hệ thống', items: [{ id: STORAGE_TAB, label: 'Lưu trữ & dung lượng' }] },
  ];
}

export const SECTIONS: SectionDef[] = [
  {
    id: 'site',
    label: 'Chung',
    fields: [
      { key: 'title', label: 'Tiêu đề tab trình duyệt', type: 'text' },
      { key: 'favicon', label: 'Favicon (icon trên tab)', type: 'image', hint: 'Nên dùng ảnh vuông, PNG/SVG/ICO.' },
      { key: 'logoText', label: 'Chữ logo (góc trái menu)', type: 'text' },
    ],
  },
  {
    id: 'nav',
    label: 'Menu',
    fields: [
      { key: 'about', label: 'Mục "Giới thiệu"', type: 'text' },
      { key: 'skills', label: 'Mục "Kỹ năng"', type: 'text' },
      { key: 'projects', label: 'Mục "Dự án"', type: 'text' },
      { key: 'contact', label: 'Mục "Liên hệ"', type: 'text' },
      { key: 'menuIcon', label: 'Icon nút menu (trên điện thoại)', type: 'image', hint: 'Để trống sẽ dùng ký hiệu ☰.' },
    ],
  },
  {
    id: 'hero',
    label: 'Phần mở đầu',
    fields: [
      { key: 'greeting', label: 'Lời chào', type: 'text' },
      { key: 'name', label: 'Tên', type: 'text' },
      { key: 'role', label: 'Vị trí / nghề nghiệp', type: 'text' },
      { key: 'tagline', label: 'Câu giới thiệu ngắn', type: 'textarea' },
      { key: 'primaryButton', label: 'Chữ nút chính', type: 'text' },
      { key: 'secondaryButton', label: 'Chữ nút phụ', type: 'text' },
      { key: 'backgroundImage', label: 'Ảnh nền', type: 'image' },
    ],
  },
  {
    id: 'about',
    label: 'Giới thiệu',
    fields: [
      { key: 'title', label: 'Tiêu đề mục', type: 'text' },
      { key: 'avatar', label: 'Ảnh đại diện', type: 'image', hint: 'Để trống sẽ hiện chữ cái đầu của tên.' },
      { key: 'paragraphs', label: 'Nội dung', type: 'paragraphs', hint: 'Cách nhau 1 dòng trống để tách đoạn.' },
      { key: 'locationLabel', label: 'Nhãn địa điểm', type: 'text' },
      { key: 'location', label: 'Địa điểm', type: 'text' },
      { key: 'emailLabel', label: 'Nhãn email', type: 'text' },
      { key: 'email', label: 'Email hiển thị', type: 'email' },
    ],
  },
  {
    id: 'skills',
    label: 'Kỹ năng',
    fields: [{ key: 'title', label: 'Tiêu đề mục', type: 'text' }],
    lists: [
      {
        key: 'items',
        label: 'Danh sách kỹ năng',
        itemName: 'kỹ năng',
        titleKey: 'name',
        fields: [
          { key: 'name', label: 'Tên kỹ năng', type: 'text' },
          { key: 'level', label: 'Mức độ (0 - 100)', type: 'number' },
        ],
        create: newSkill,
      },
    ],
  },
  {
    id: 'projects',
    label: 'Dự án',
    fields: [
      { key: 'title', label: 'Tiêu đề mục', type: 'text' },
      { key: 'demoLabel', label: 'Chữ link demo', type: 'text' },
      { key: 'repoLabel', label: 'Chữ link mã nguồn', type: 'text' },
    ],
    lists: [
      {
        key: 'items',
        label: 'Danh sách dự án',
        itemName: 'dự án',
        titleKey: 'title',
        fields: [
          { key: 'title', label: 'Tên dự án', type: 'text' },
          { key: 'image', label: 'Ảnh dự án', type: 'image' },
          { key: 'description', label: 'Mô tả', type: 'textarea' },
          { key: 'tags', label: 'Tag', type: 'tags', hint: 'Cách nhau bằng dấu phẩy.' },
          { key: 'demoUrl', label: 'Link demo', type: 'url', hint: 'Để trống sẽ ẩn link.' },
          { key: 'repoUrl', label: 'Link mã nguồn', type: 'url', hint: 'Để trống sẽ ẩn link.' },
        ],
        create: newProject,
      },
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
];
