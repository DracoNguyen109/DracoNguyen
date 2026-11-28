// Cấu trúc toàn bộ nội dung portfolio nhiếp ảnh + dữ liệu mặc định.
// Dữ liệu thật được sửa ở trang /admin và lưu trên Supabase; file này chỉ dùng khi chưa có dữ liệu đã lưu.
// Thêm trường mới ở đây thì phải thêm ô tương ứng trong src/app/pages/admin/admin-schema.ts.

export interface Highlight {
  value: string;
  label: string;
}

export interface Project {
  title: string;
  category: string;
  date: string;
  location: string;
  description: string;
  cover: string;
  images: string[];
}

export interface PricingPlan {
  name: string;
  price: string;
  unit: string;
  description: string;
  features: string[];
  highlighted: boolean;
  badge: string;
  buttonLabel: string;
}

export interface SocialLink {
  label: string;
  url: string;
  icon: string;
}

export interface PortfolioData {
  // ----- Nội dung toàn trang -----
  profile: {
    name: string;
    role: string;
    avatar: string;
    bio: string[];
    location: string;
    email: string;
    phone: string;
  };
  experience: {
    title: string;
    intro: string;
    years: number;
    yearsLabel: string;
    highlights: Highlight[];
  };
  projects: {
    title: string;
    intro: string;
    viewLabel: string;
    photosLabel: string;
    items: Project[];
  };
  pricing: {
    title: string;
    intro: string;
    note: string;
    items: PricingPlan[];
  };
  // ----- Các phần trên trang -----
  hero: {
    greeting: string;
    tagline: string;
    primaryButton: string;
    secondaryButton: string;
    backgroundImage: string;
  };
  about: { title: string; locationLabel: string; emailLabel: string; phoneLabel: string };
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
  // ----- Giao diện chung -----
  site: {
    title: string;
    favicon: string;
    logoText: string;
    updateMessage: string;
    updateButton: string;
    introEnabled: boolean;
    introSignature: string;
  };
  nav: {
    about: string;
    projects: string;
    pricing: string;
    menuIcon: string;
  };
  footer: { text: string; socials: SocialLink[] };
}

export const newHighlight = (): Highlight => ({ value: '0', label: 'Thành tích mới' });

export const newProject = (): Project => ({
  title: 'Dự án mới',
  category: '',
  date: '',
  location: '',
  description: '',
  cover: '',
  images: [],
});

export const newPlan = (): PricingPlan => ({
  name: 'Gói mới',
  price: '0đ',
  unit: '/buổi',
  description: '',
  features: [],
  highlighted: false,
  badge: '',
  buttonLabel: 'Đặt lịch',
});

export const newSocial = (): SocialLink => ({ label: 'Mạng xã hội', url: 'https://', icon: '' });

export const DEFAULT_DATA: PortfolioData = {
  profile: {
    name: 'Draco Nguyen',
    role: 'Photographer',
    avatar: '',
    bio: [
      'Xin chào! Mình là nhiếp ảnh gia chuyên chụp ảnh cưới, chân dung và sự kiện, với niềm đam mê lưu giữ những khoảnh khắc tự nhiên và chân thật nhất.',
      'Với mỗi buổi chụp, mình luôn lắng nghe câu chuyện của bạn để tạo ra những bức ảnh mang đậm dấu ấn riêng.',
    ],
    location: 'TP. Hồ Chí Minh, Việt Nam',
    email: 'you@example.com',
    phone: '0900 000 000',
  },
  experience: {
    title: 'Kinh nghiệm',
    intro: 'Những con số nói lên hành trình của mình với máy ảnh.',
    years: 5,
    yearsLabel: 'năm kinh nghiệm',
    highlights: [
      { value: '300+', label: 'Buổi chụp' },
      { value: '150+', label: 'Khách hàng hài lòng' },
      { value: '40+', label: 'Đám cưới' },
    ],
  },
  projects: {
    title: 'Dự án đã thực hiện',
    intro: 'Một vài album tiêu biểu. Bấm vào từng album để xem ảnh.',
    viewLabel: 'Xem album',
    photosLabel: 'ảnh',
    items: [
      {
        title: 'Ảnh cưới Minh & Lan',
        category: 'Ảnh cưới',
        date: '2025',
        location: 'Đà Lạt',
        description: 'Bộ ảnh cưới ngoại cảnh giữa đồi thông và hoàng hôn.',
        cover: '',
        images: [],
      },
      {
        title: 'Kỷ yếu lớp 12A1',
        category: 'Kỷ yếu',
        date: '2025',
        location: 'TP. Hồ Chí Minh',
        description: 'Một ngày vui trọn vẹn cùng tập thể lớp trước khi ra trường.',
        cover: '',
        images: [],
      },
      {
        title: 'Chân dung studio',
        category: 'Chân dung',
        date: '2024',
        location: 'Studio',
        description: 'Ảnh chân dung cá nhân phong cách tối giản, ánh sáng mềm.',
        cover: '',
        images: [],
      },
    ],
  },
  pricing: {
    title: 'Bảng giá',
    intro: 'Chọn gói chụp phù hợp với bạn. Có thể tuỳ chỉnh theo nhu cầu.',
    note: 'Giá chưa bao gồm chi phí di chuyển ngoài thành phố.',
    items: [
      {
        name: 'Cơ bản',
        price: '1.500.000đ',
        unit: '/buổi',
        description: 'Phù hợp chụp chân dung, cá nhân.',
        features: ['2 giờ chụp', '1 địa điểm', '30 ảnh chỉnh sửa', 'Gửi ảnh online'],
        highlighted: false,
        badge: '',
        buttonLabel: 'Đặt lịch',
      },
      {
        name: 'Tiêu chuẩn',
        price: '3.000.000đ',
        unit: '/buổi',
        description: 'Phù hợp chụp couple, gia đình, kỷ yếu.',
        features: ['4 giờ chụp', '2 địa điểm', '80 ảnh chỉnh sửa', 'Gửi ảnh online', 'Hỗ trợ tạo dáng'],
        highlighted: true,
        badge: 'Phổ biến',
        buttonLabel: 'Đặt lịch',
      },
      {
        name: 'Cao cấp',
        price: '6.000.000đ',
        unit: '/ngày',
        description: 'Phù hợp chụp cưới, sự kiện cả ngày.',
        features: ['Cả ngày chụp', 'Không giới hạn địa điểm', '200 ảnh chỉnh sửa', 'Album in 30x30', 'Video highlight 1 phút'],
        highlighted: false,
        badge: '',
        buttonLabel: 'Đặt lịch',
      },
    ],
  },
  hero: {
    greeting: 'Mình là',
    tagline: 'Lưu giữ những khoảnh khắc đẹp nhất của bạn qua ống kính.',
    primaryButton: 'Xem dự án',
    secondaryButton: 'Đặt lịch chụp',
    backgroundImage: '',
  },
  about: { title: 'Giới thiệu', locationLabel: 'Địa điểm:', emailLabel: 'Email:', phoneLabel: 'Điện thoại:' },
  contact: {
    title: 'Liên hệ đặt lịch',
    intro: 'Hãy để lại lời nhắn về buổi chụp bạn mong muốn, mình sẽ phản hồi sớm nhất!',
    nameLabel: 'Họ tên',
    emailLabel: 'Email',
    messageLabel: 'Lời nhắn (ngày chụp, địa điểm, gói chụp...)',
    submitLabel: 'Gửi lời nhắn',
    recipientEmail: 'you@example.com',
    subjectPrefix: 'Đặt lịch chụp từ',
  },
  site: {
    title: 'Draco Nguyen | Photographer',
    favicon: '',
    logoText: 'Draco Nguyen',
    updateMessage: 'Đã có bản cập nhật mới',
    updateButton: 'Tải lại trang',
    introEnabled: true,
    introSignature: '/intro/signature.png',
  },
  nav: {
    about: 'Giới thiệu',
    projects: 'Dự án',
    pricing: 'Bảng giá',
    menuIcon: '',
  },
  footer: {
    text: '© {year} Draco Nguyen Photography',
    socials: [
      { label: 'Facebook', url: 'https://facebook.com/', icon: '' },
      { label: 'Instagram', url: 'https://instagram.com/', icon: '' },
      { label: 'TikTok', url: 'https://tiktok.com/', icon: '' },
    ],
  },
};

/** Ghép dữ liệu đã lưu với mặc định để trường mới thêm sau này luôn có giá trị. */
export function mergeWithDefaults(saved: unknown): PortfolioData {
  const merged = deepMerge(structuredClone(DEFAULT_DATA), migrateLegacy(saved)) as PortfolioData;
  merged.experience.highlights = merged.experience.highlights.map((h) => ({ ...newHighlight(), ...h }));
  merged.projects.items = merged.projects.items.map((p) => ({ ...newProject(), ...p, images: stringArray(p.images) }));
  merged.pricing.items = merged.pricing.items.map((p) => ({ ...newPlan(), ...p, features: stringArray(p.features) }));
  merged.footer.socials = merged.footer.socials.map((s) => ({ ...newSocial(), ...s }));
  merged.profile.bio = stringArray(merged.profile.bio);
  return merged;
}

/** Chuyển dữ liệu đã lưu từ phiên bản trước (tên ở hero, giới thiệu ở about...) sang cấu trúc mới. */
function migrateLegacy(saved: unknown): unknown {
  if (!saved || typeof saved !== 'object') return saved;
  const s: any = structuredClone(saved);
  if (!s.profile) {
    s.profile = {
      name: s.hero?.name,
      role: s.hero?.role,
      avatar: s.about?.avatar,
      bio: s.about?.paragraphs,
      location: s.about?.location,
      email: s.about?.email,
    };
  }
  // Dự án cũ: "image" → "cover"
  if (Array.isArray(s.projects?.items)) {
    s.projects.items = s.projects.items.map((p: any) => (p && p.image && !p.cover ? { ...p, cover: p.image } : p));
  }
  return s;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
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
