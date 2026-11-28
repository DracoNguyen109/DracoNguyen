// Cấu trúc toàn bộ nội dung portfolio + dữ liệu mặc định.
// Dữ liệu thật được sửa ở trang /admin và lưu trên Supabase; file này chỉ dùng khi chưa có dữ liệu đã lưu.
// Thêm trường mới ở đây thì phải thêm ô tương ứng trong src/app/pages/admin/admin-schema.ts.

export interface Skill {
  name: string;
  level: number; // 0 - 100
}

export interface Project {
  title: string;
  description: string;
  image: string;
  tags: string[];
  demoUrl: string;
  repoUrl: string;
}

export interface SocialLink {
  label: string;
  url: string;
  icon: string;
}

export interface PortfolioData {
  site: { title: string; favicon: string; logoText: string };
  nav: { about: string; skills: string; projects: string; contact: string; menuIcon: string };
  hero: {
    greeting: string;
    name: string;
    role: string;
    tagline: string;
    primaryButton: string;
    secondaryButton: string;
    backgroundImage: string;
  };
  about: {
    title: string;
    avatar: string;
    paragraphs: string[];
    locationLabel: string;
    location: string;
    emailLabel: string;
    email: string;
  };
  skills: { title: string; items: Skill[] };
  projects: { title: string; demoLabel: string; repoLabel: string; items: Project[] };
  contact: {
    title: string;
    intro: string;
    nameLabel: string;
    emailLabel: string;
    messageLabel: string;
    submitLabel: string;
    recipientEmail: string;
    subjectPrefix: string;
  };
  footer: { text: string; socials: SocialLink[] };
}

export const newSkill = (): Skill => ({ name: 'Kỹ năng mới', level: 50 });

export const newProject = (): Project => ({
  title: 'Dự án mới',
  description: '',
  image: '',
  tags: [],
  demoUrl: '',
  repoUrl: '',
});

export const newSocial = (): SocialLink => ({ label: 'Mạng xã hội', url: 'https://', icon: '' });

export const DEFAULT_DATA: PortfolioData = {
  site: { title: 'Portfolio', favicon: '', logoText: 'Nguyễn Văn A' },
  nav: { about: 'Giới thiệu', skills: 'Kỹ năng', projects: 'Dự án', contact: 'Liên hệ', menuIcon: '' },
  hero: {
    greeting: 'Xin chào, mình là',
    name: 'Nguyễn Văn A',
    role: 'Frontend Developer',
    tagline: 'Mình xây dựng những trang web nhanh, đẹp và dễ dùng.',
    primaryButton: 'Xem dự án',
    secondaryButton: 'Liên hệ',
    backgroundImage: '',
  },
  about: {
    title: 'Giới thiệu',
    avatar: '',
    paragraphs: [
      'Xin chào! Mình là một lập trình viên frontend với niềm đam mê tạo ra giao diện người dùng gọn gàng và trải nghiệm mượt mà.',
      'Mình thích làm việc với Angular, TypeScript và luôn tìm tòi công nghệ mới để cải thiện sản phẩm.',
    ],
    locationLabel: 'Địa điểm:',
    location: 'TP. Hồ Chí Minh, Việt Nam',
    emailLabel: 'Email:',
    email: 'you@example.com',
  },
  skills: {
    title: 'Kỹ năng',
    items: [
      { name: 'HTML & CSS', level: 90 },
      { name: 'TypeScript', level: 85 },
      { name: 'Angular', level: 80 },
      { name: 'RxJS', level: 70 },
      { name: 'Node.js', level: 60 },
      { name: 'Git', level: 75 },
    ],
  },
  projects: {
    title: 'Dự án',
    demoLabel: 'Demo ↗',
    repoLabel: 'Mã nguồn ↗',
    items: [
      {
        title: 'Ứng dụng Todo',
        description: 'Quản lý công việc hằng ngày với lọc, kéo thả và lưu trữ cục bộ.',
        image: '',
        tags: ['Angular', 'Signals', 'LocalStorage'],
        demoUrl: '#',
        repoUrl: '#',
      },
      {
        title: 'Dashboard thời tiết',
        description: 'Hiển thị dự báo thời tiết theo vị trí, có biểu đồ nhiệt độ theo giờ.',
        image: '',
        tags: ['TypeScript', 'REST API', 'Chart'],
        demoUrl: '#',
        repoUrl: '#',
      },
      {
        title: 'Cửa hàng mini',
        description: 'Trang thương mại điện tử nhỏ với giỏ hàng và trang thanh toán giả lập.',
        image: '',
        tags: ['Angular', 'RxJS', 'Responsive'],
        demoUrl: '',
        repoUrl: '#',
      },
    ],
  },
  contact: {
    title: 'Liên hệ',
    intro: 'Bạn có dự án hay muốn trò chuyện? Hãy để lại lời nhắn nhé!',
    nameLabel: 'Họ tên',
    emailLabel: 'Email',
    messageLabel: 'Lời nhắn',
    submitLabel: 'Gửi lời nhắn',
    recipientEmail: 'you@example.com',
    subjectPrefix: 'Liên hệ từ',
  },
  footer: {
    text: '© {year} Nguyễn Văn A',
    socials: [
      { label: 'GitHub', url: 'https://github.com/', icon: '' },
      { label: 'LinkedIn', url: 'https://linkedin.com/', icon: '' },
      { label: 'Facebook', url: 'https://facebook.com/', icon: '' },
    ],
  },
};

/** Ghép dữ liệu đã lưu với mặc định để trường mới thêm sau này luôn có giá trị. */
export function mergeWithDefaults(saved: unknown): PortfolioData {
  const merged = deepMerge(structuredClone(DEFAULT_DATA), saved) as PortfolioData;
  merged.skills.items = merged.skills.items.map((s) => ({ ...newSkill(), ...s }));
  merged.projects.items = merged.projects.items.map((p) => ({ ...newProject(), ...p }));
  merged.footer.socials = merged.footer.socials.map((s) => ({ ...newSocial(), ...s }));
  merged.about.paragraphs = merged.about.paragraphs.filter((p) => typeof p === 'string');
  return merged;
}

function deepMerge(base: any, over: any): any {
  if (over === undefined || over === null) return base;
  if (Array.isArray(base)) return Array.isArray(over) ? over : base;
  if (base && typeof base === 'object') {
    if (typeof over !== 'object' || Array.isArray(over)) return base;
    const out: any = { ...base };
    for (const key of Object.keys(base)) out[key] = deepMerge(base[key], over[key]);
    return out;
  }
  return typeof over === typeof base ? over : base;
}
