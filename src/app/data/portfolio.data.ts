// Sửa thông tin cá nhân của bạn tại đây — toàn bộ trang lấy dữ liệu từ file này.

export interface Skill {
  name: string;
  level: number; // 0 - 100
}

export interface Project {
  title: string;
  description: string;
  tags: string[];
  demoUrl?: string;
  repoUrl?: string;
}

export interface SocialLink {
  label: string;
  url: string;
}

export const PROFILE = {
  name: 'Nguyễn Văn A',
  role: 'Frontend Developer',
  tagline: 'Mình xây dựng những trang web nhanh, đẹp và dễ dùng.',
  about: [
    'Xin chào! Mình là một lập trình viên frontend với niềm đam mê tạo ra giao diện người dùng gọn gàng và trải nghiệm mượt mà.',
    'Mình thích làm việc với Angular, TypeScript và luôn tìm tòi công nghệ mới để cải thiện sản phẩm.',
  ],
  location: 'TP. Hồ Chí Minh, Việt Nam',
  email: 'you@example.com',
};

export const SKILLS: Skill[] = [
  { name: 'HTML & CSS', level: 90 },
  { name: 'TypeScript', level: 85 },
  { name: 'Angular', level: 80 },
  { name: 'RxJS', level: 70 },
  { name: 'Node.js', level: 60 },
  { name: 'Git', level: 75 },
];

export const PROJECTS: Project[] = [
  {
    title: 'Ứng dụng Todo',
    description: 'Quản lý công việc hằng ngày với lọc, kéo thả và lưu trữ cục bộ.',
    tags: ['Angular', 'Signals', 'LocalStorage'],
    demoUrl: '#',
    repoUrl: '#',
  },
  {
    title: 'Dashboard thời tiết',
    description: 'Hiển thị dự báo thời tiết theo vị trí, có biểu đồ nhiệt độ theo giờ.',
    tags: ['TypeScript', 'REST API', 'Chart'],
    demoUrl: '#',
    repoUrl: '#',
  },
  {
    title: 'Cửa hàng mini',
    description: 'Trang thương mại điện tử nhỏ với giỏ hàng và trang thanh toán giả lập.',
    tags: ['Angular', 'RxJS', 'Responsive'],
    repoUrl: '#',
  },
];

export const SOCIALS: SocialLink[] = [
  { label: 'GitHub', url: 'https://github.com/' },
  { label: 'LinkedIn', url: 'https://linkedin.com/' },
  { label: 'Facebook', url: 'https://facebook.com/' },
];
