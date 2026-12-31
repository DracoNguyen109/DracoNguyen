import { LayoutMove, cleanMoves } from '../shared/layout-moves';
// Cấu trúc toàn bộ nội dung portfolio nhiếp ảnh + dữ liệu mặc định.
// Dữ liệu thật được sửa ở trang /admin và lưu trên Supabase; file này chỉ dùng khi chưa có dữ liệu đã lưu.
// Thêm trường mới ở đây thì phải thêm ô tương ứng trong src/app/pages/admin/admin-schema.ts.

export interface Highlight {
  value: string;
  label: string;
}

/** 1 album ảnh (1 buổi chụp). Nằm trong Thể loại → Thể loại con → Album. */
/** 1 mục thiết bị ở phần Giới thiệu. */
export interface GearItem {
  label: string;
  /** Nội dung, mỗi dòng 1 dòng trên trang. */
  text: string;
}

export interface Project {
  title: string;
  /** Chữ nhỏ ở góc trên trái thẻ album (vd tên trường, ngày chụp). */
  date: string;
  cover: string;
  images: string[];
}

/**
 * Kho ảnh của 1 khách hàng: khách nhập đúng mã ở trang "Ảnh của bạn" thì xem được thư mục Drive của mình.
 * Thư mục con trên Drive tự hiện thành thư mục trên web, ảnh hiện thành lưới ảnh.
 */
export interface ClientGallery {
  code: string;
  name: string;
  /** Không còn hiện trên trang (giữ lại để không mất dữ liệu cũ). */
  note: string;
  driveFolder: string;
}

/** Thể loại con (vd: Lễ tốt nghiệp, Pre-graduation): hiện thành 1 cuộn phim ngang. */
export interface ProjectGroup {
  name: string;
  albums: Project[];
}

/** Thể loại (vd: Tốt nghiệp, Concept, Sự kiện): 1 nút ở mục Dự án. */
export interface ProjectCategory {
  name: string;
  groups: ProjectGroup[];
}

/** Loại gói chụp (vd: Chân dung, Tốt nghiệp): 1 nút trên trang Bảng giá, mỗi lần hiện các gói của 1 loại. */
export interface PricingCategory {
  name: string;
  plans: PricingPlan[];
}

/** 1 dòng quyền lợi của gói; bright = dấu ✓ đầu dòng sáng hơn (tím nhạt phát sáng). */
export interface PlanFeature {
  text: string;
  bright: boolean;
}

/** 1 tuỳ chọn thêm giờ: giá mỗi 30 phút (chỉ số, vd "200.000") + ghi chú tuỳ ý (trống = ẩn). */
export interface ExtraTime {
  price: string;
  note: string;
}

export interface PricingPlan {
  name: string;
  price: string;
  /** Giá gốc trước khi giảm: hiện nhỏ, gạch ngang, phía trên giá. Trống = ẩn. */
  oldPrice: string;
  unit: string;
  description: string;
  features: PlanFeature[];
  /** Giá thêm giờ chụp (mỗi 30 phút), hiện dưới quyền lợi + chọn được ở thẻ đặt lịch. Trống = ẩn. */
  extraTimes: ExtraTime[];
  /** Thông tin thêm CHỈ cho chatbot đọc (không hiện trên trang, API công khai bỏ đi). Trống = không có. */
  chatInfo?: string;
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
  /** Các chi tiết đã kéo lệch ở /admin (chế độ "Di chuyển"), xem shared/layout-moves.ts. */
  layout: { moves: LayoutMove[] };
  // ----- Nội dung toàn trang -----
  profile: {
    name: string;
    role: string;
    bio: string[];
    /** Thiết bị (mỗi dòng 1 món). */
    /** Thiết bị: mỗi mục 1 nhãn (Máy ảnh, Ống kính...) + nội dung (nhiều dòng được). */
    equipment: GearItem[];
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
    chooseHint: string;
    emptyCategory: string;
    emptyAlbum: string;
    closeLabel: string;
    /** Phân cấp: Thể loại → Thể loại con → Album. */
    categories: ProjectCategory[];
  };
  pricing: {
    title: string;
    intro: string;
    note: string;
    /** Bấm chữ ⓘ cuối dòng ghi chú → cửa sổ nhỏ hiện nội dung này (trống = không có ⓘ). Mỗi dòng gõ ở admin = 1 dòng. */
    noteInfo: string;
    /** Nhãn cố định cho trình đọc màn hình của nút ⓘ (FIXED). */
    noteInfoLabel: string;
    /** Phân cấp: Loại gói → Gói chụp (mỗi loại tối đa nên 6 gói: 1 · 2 · 3 · 2-2 · 3-2 · 3-3). */
    categories: PricingCategory[];
  };
  /** Đặt lịch (cuối phần Bảng giá ở Home): form tên, gói, thời gian → gửi qua Zalo / Messenger. */
  booking: {
    /** Thẻ đặt lịch: Tên gói · Thêm giờ (mũi tên lên / xuống) · Tổng tiền tạm tính · nút Messenger / Zalo. */
    planLabel: string;
    extraLabel: string;
    totalLabel: string;
    /** Phần thêm giờ dưới quyền lợi của thẻ gói. */
    extraTitle: string;
    extraUnit: string;
    zaloLabel: string;
    messengerLabel: string;
    copiedNotice: string;
    /** Nhãn trên 2 nút Messenger / Zalo (chữ cố định). */
    sendViaLabel: string;
    /** Nút của gói đang chọn: bấm để quay lại chọn gói khác. */
    chosenLabel: string;
    /** Chữ "Đặt lịch ngay" cố định ở góc dưới trái mọi trang (→ Bảng giá). */
    bookNowLabel: string;
    zaloUrl: string;
    messengerUrl: string;
    /** Nội dung tin nhắn gửi qua Zalo / Messenger: {service} = gói (IN HOA), {extra} = khối "Thêm giờ:" + mỗi phần 1 dòng "- GHI CHÚ thời gian" (không thêm giờ = bỏ hẳn dòng), {total} = tổng tạm tính. */
    messageTemplate: string;
  };
  // ----- Các phần trên trang -----
  hero: {
    /** Chữ "Khám phá" dưới Photographer: bấm để sang phần kế. Trống = ẩn. */
    exploreLabel: string;
  };
  about: {
    title: string;
    bioTab: string;
    equipmentTab: string;
    /** Cột tự đặt tên giữa Tiểu sử và Thiết bị: tiêu đề + nội dung (dòng trống = tách đoạn). Nội dung trống = ẩn. */
    extraTab: string;
    extraText: string;
    locationLabel: string;
    emailLabel: string;
    phoneLabel: string;
    /** Thông báo khi bấm email / điện thoại (đã sao chép). */
    copiedLabel: string;
    /** Điện thoại: nhãn (trình đọc màn hình) của mũi tên mở hết phần Giới thiệu (FIXED). */
    moreLabel: string;
  };
  // ----- Giao diện chung -----
  site: {
    title: string;
    favicon: string;
    /** Ảnh hiện kèm link khi chia sẻ web (Messenger, Zalo, Facebook...), đọc qua /api/share-image. */
    shareImage: string;
    /** Bản JPEG 1200 × 630 của shareImage (Messenger / Zalo không đọc WebP), admin tự tạo lúc lưu. */
    shareJpg: string;
    /** Ảnh gốc (shareImage) của bản JPEG trên → đổi ảnh thì biết phải tạo lại. */
    shareJpgOf: string;
    logo: string;
    updateMessage: string;
    updateButton: string;
    /** Số phút làm mới danh sách ảnh Google Drive (thêm/xoá ảnh trên Drive thì sau chừng đó phút web cập nhật). */
    driveRefreshMinutes: number;
  };
  /** Trang "Ảnh của bạn": khách nhập mã để vào kho ảnh của mình. */
  gallery: {
    title: string;
    intro: string;
    codeLabel: string;
    codePlaceholder: string;
    submitLabel: string;
    emptyError: string;
    backLabel: string;
    loading: string;
    notFound: string;
    emptyFolder: string;
    driveError: string;
    retryLabel: string;
    upLabel: string;
    photosLabel: string;
    videosLabel: string;
    closeLabel: string;
    /** Thanh thao tác dưới cùng kho ảnh. */
    selectHint: string;
    selectedLabel: string;
    selectAllLabel: string;
    clearLabel: string;
    tickLabel: string;
    untickLabel: string;
    resetLabel: string;
    tickedLabel: string;
    flagIcon: string;
    downloadLabel: string;
    zippingLabel: string;
    cancelLabel: string;
    /** Khung tiến trình tải ZIP ở góc dưới phải (máy tính). */
    dlTitle: string;
    dlQueuedLabel: string;
    dlZipLabel: string;
    dlSavingLabel: string;
    dlDoneLabel: string;
    dlErrorLabel: string;
    dlCancelledLabel: string;
    dlFailedLabel: string;
    dlCollapseLabel: string;
    dlExpandLabel: string;
    downloadError: string;
    flagLabel: string;
    unflagLabel: string;
    photosTabLabel: string;
    flaggedLabel: string;
    flaggedTitle: string;
    flaggedEmpty: string;
    notePlaceholder: string;
    noteButtonLabel: string;
    saveNoteLabel: string;
    noteIcon: string;
    noteIconFilled: string;
    removeFlagLabel: string;
    /** Nút nhỏ đưa về đầu trang (chỉ đọc bởi trình đọc màn hình). */
    toTopLabel: string;
    videoDownloadLabel: string;
    /** iPhone / iPad: tải về qua bảng Chia sẻ của máy (FIXED). */
    iosPreparingLabel: string;
    iosReadyLabel: string;
    iosSaveLabel: string;
    iosUnsupported: string;
    iosFailedLabel: string;
    iosRetryLabel: string;
    /** Hướng dẫn lần đầu (trang Ảnh của bạn). */
    hintZoomPc: string;
    hintZoomTouch: string;
    hintPick: string;
    hintActions: string;
    hintFlagTab: string;
    hintNote: string;
    flagError: string;
    videoError: string;
    playLabel: string;
    pauseLabel: string;
  };
  /** Mã khách hàng + kho ảnh của từng khách. RIÊNG TƯ: khách chỉ lấy được kho của mình qua /api/gallery?code=... */
  clients: { items: ClientGallery[] };
  footer: { text: string; socials: SocialLink[] };
  // ----- Chatbot AI (Gemini) -----
  chatbot: {
    enabled: boolean;
    launcherLabel: string;
    title: string;
    subtitle: string;
    /** Tắt bot AI ở MỌI cuộc trò chuyện (khung chat vẫn hiện, Draco tự trả lời). */
    botOff: boolean;
    /** Ảnh đại diện trợ lý: dùng cho cả nút mở lẫn khung chat. */
    avatar: string;
    greeting: string;
    suggestions: string[];
    placeholder: string;
    sendLabel: string;
    closeLabel: string;
    typingText: string;
    errorMessage: string;
    ownerBadge: string;
    pausedNotice: string;
    /** Hỏi tên trước khi chat (chữ cố định). */
    namePrompt: string;
    namePlaceholder: string;
    nameButton: string;
  };
  /** "File" yêu cầu khi trả lời. RIÊNG TƯ: /api/portfolio không trả về cho khách, chỉ server chatbot đọc. */
  /** + knowledge = "file" thông tin về chủ trang (bản cũ là mục riêng chatbotKnowledge, tự chuyển vào đây). */
  chatbotRules: { content: string; knowledge: string };
}

/** Các mục chỉ admin + server được đọc (không gửi cho khách xem trang).
 *  "notify" = token Telegram cũ (đã bỏ thông báo Telegram): dữ liệu cũ trong database có thể còn → vẫn giữ riêng tư. */
export const PRIVATE_KEYS = ['chatbotRules', 'clients', 'notify'] as const;

export const newHighlight = (): Highlight => ({ value: '0', label: 'Thành tích mới' });

export const newProject = (): Project => ({
  title: 'Dự án mới',
  date: '',
  cover: '',
  images: [],
});

/** Mã khách hàng ngẫu nhiên (không có ký tự dễ nhầm như 0/O, 1/I/L). */
export function randomClientCode(): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return `DN-${Array.from(bytes, (b) => chars[b % chars.length]).join('')}`;
}

/** Khách mới: chưa có mã — admin ghi chữ viết tắt + ngày chụp, mã DHTN-0604-101226 tự tính (pages/admin/client-code.component.ts). */
export const newClient = (): ClientGallery => ({ code: '', name: 'Khách hàng mới', note: '', driveFolder: '' });

export const newGroup = (): ProjectGroup => ({ name: 'Thể loại con mới', albums: [] });

export const newCategory = (): ProjectCategory => ({ name: 'Thể loại mới', groups: [] });

export const newPricingCategory = (): PricingCategory => ({ name: 'Loại gói mới', plans: [] });

export const newFeature = (): PlanFeature => ({ text: 'Quyền lợi mới', bright: false });

export const newExtraTime = (): ExtraTime => ({ price: '200.000', note: '' });

export const newPlan = (): PricingPlan => ({
  name: 'Gói mới',
  price: '0đ',
  oldPrice: '',
  unit: '/buổi',
  description: '',
  features: [],
  extraTimes: [],
  highlighted: false,
  badge: '',
  buttonLabel: 'Chọn gói',
});

export const newGear = (): GearItem => ({ label: 'Mục mới', text: '' });

export const newSocial = (): SocialLink => ({ label: 'Mạng xã hội', url: 'https://', icon: '' });

export const DEFAULT_DATA: PortfolioData = {
  layout: { moves: [] },
  profile: {
    name: 'Draco Nguyen',
    role: 'Photographer',
    bio: [
      'Xin chào! Mình là nhiếp ảnh gia chuyên chụp ảnh cưới, chân dung và sự kiện, với niềm đam mê lưu giữ những khoảnh khắc tự nhiên và chân thật nhất.',
      'Với mỗi buổi chụp, mình luôn lắng nghe câu chuyện của bạn để tạo ra những bức ảnh mang đậm dấu ấn riêng.',
    ],
    equipment: [
      { label: 'Máy ảnh', text: '(điền tên máy ảnh)' },
      { label: 'Ống kính', text: '(điền các ống kính)' },
      { label: 'Đèn', text: '(điền đèn, phụ kiện)' },
    ],
    location: 'TP. Hồ Chí Minh, Việt Nam',
    email: 'you@example.com',
    phone: '0900 000 000',
  },
  experience: {
    title: 'Kinh nghiệm',
    intro: '',
    years: 5,
    yearsLabel: 'năm kinh nghiệm',
    highlights: [
      { value: '300+', label: 'Buổi chụp' },
      { value: '150+', label: 'Khách hàng hài lòng' },
      { value: '40+', label: 'Đám cưới' },
    ],
  },
  projects: {
    title: 'Dự án',
    intro: 'Bấm vào album để xem ảnh.',
    viewLabel: 'Xem album',
    chooseHint: 'Chọn thể loại bạn muốn xem',
    emptyCategory: 'Chưa có dự án nào trong thể loại này.',
    emptyAlbum: 'Album này chưa có ảnh.',
    closeLabel: 'Đóng',
    categories: [
      {
        name: 'Tốt nghiệp',
        groups: [
          {
            name: 'Lễ tốt nghiệp',
            albums: [
              { title: 'UMP', date: '11-05-2025', cover: '', images: [] },
              { title: 'UEH', date: '20-06-2025', cover: '', images: [] },
            ],
          },
          { name: 'Pre-graduation', albums: [{ title: 'HCMUS', date: '02-04-2025', cover: '', images: [] }] },
        ],
      },
      { name: 'Concept', groups: [{ name: 'Chân dung', albums: [{ title: 'Hoàng hôn', date: '2025', cover: '', images: [] }] }] },
      { name: 'Sự kiện', groups: [{ name: 'Doanh nghiệp', albums: [{ title: 'Year End Party', date: '2025', cover: '', images: [] }] }] },
    ],
  },
  pricing: {
    title: 'Bảng giá',
    intro: 'Chọn gói chụp phù hợp với bạn. Có thể tuỳ chỉnh theo nhu cầu.',
    note: 'Giá chưa bao gồm chi phí di chuyển ngoài thành phố.',
    noteInfo: '',
    noteInfoLabel: 'Xem chi tiết',
    categories: [
      {
        name: 'Chân dung',
        plans: [
          {
            name: 'Cơ bản',
            price: '1.500.000đ',
            oldPrice: '',
            unit: '/buổi',
            description: 'Phù hợp chụp chân dung, cá nhân.',
            features: [{ text: '2 giờ chụp', bright: false }, { text: '1 địa điểm', bright: false }, { text: '30 ảnh chỉnh sửa', bright: false }, { text: 'Gửi ảnh online', bright: false }],
            extraTimes: [{ price: '200.000', note: '' }],
            highlighted: false,
                      badge: '',
            buttonLabel: 'Chọn gói',
          },
        ],
      },
      {
        name: 'Couple & gia đình',
        plans: [
          {
            name: 'Tiêu chuẩn',
            price: '3.000.000đ',
            oldPrice: '',
            unit: '/buổi',
            description: 'Phù hợp chụp couple, gia đình, kỷ yếu.',
            features: [{ text: '4 giờ chụp', bright: false }, { text: '2 địa điểm', bright: false }, { text: '80 ảnh chỉnh sửa', bright: false }, { text: 'Gửi ảnh online', bright: false }, { text: 'Hỗ trợ tạo dáng', bright: false }],
            extraTimes: [{ price: '200.000', note: '' }],
            highlighted: true,
                      badge: 'Phổ biến',
            buttonLabel: 'Chọn gói',
          },
        ],
      },
      {
        name: 'Cưới & sự kiện',
        plans: [
          {
            name: 'Cao cấp',
            price: '6.000.000đ',
            oldPrice: '',
            unit: '/ngày',
            description: 'Phù hợp chụp cưới, sự kiện cả ngày.',
            features: [{ text: 'Cả ngày chụp', bright: false }, { text: 'Không giới hạn địa điểm', bright: false }, { text: '200 ảnh chỉnh sửa', bright: false }, { text: 'Album in 30x30', bright: false }, { text: 'Video highlight 1 phút', bright: false }],
            extraTimes: [{ price: '200.000', note: '' }],
            highlighted: false,
                      badge: '',
            buttonLabel: 'Chọn gói',
          },
        ],
      },
    ],
  },
  booking: {
    planLabel: 'Tên gói',
    extraLabel: 'Thêm giờ',
    totalLabel: 'Tổng tiền tạm tính',
    extraTitle: 'Thêm giờ chụp',
    extraUnit: 'đ/30 phút',
    zaloLabel: 'Zalo',
    messengerLabel: 'Messenger',
    copiedNotice: 'Thông tin sẽ được copy vào bộ nhớ tạm sau khi bạn chọn nơi gửi',
    sendViaLabel: 'Đặt qua',
    chosenLabel: 'Chọn gói khác',
    bookNowLabel: 'Đặt lịch ngay',
    zaloUrl: 'https://zalo.me/0900000000',
    messengerUrl: 'https://m.me/',
    messageTemplate: ['Xin chào Draco, mình muốn đặt lịch chụp:', '{service}', '{extra}', 'Tạm tính: {total}'].join(String.fromCharCode(10)),
  },
  hero: {
    exploreLabel: 'Khám phá',
  },
  about: {
    title: 'Giới thiệu',
    bioTab: 'Tiểu sử',
    equipmentTab: 'Thiết bị',
    extraTab: 'Thông tin',
    extraText: '(Điền nội dung ở /admin)',
    locationLabel: 'Địa điểm:',
    emailLabel: 'Email:',
    phoneLabel: 'Điện thoại:',
    copiedLabel: 'Đã sao chép vào bộ nhớ tạm',
    moreLabel: 'Xem thêm',
  },
  site: {
    title: 'Draco Nguyen | Photographer',
    favicon: '',
    shareImage: '',
    shareJpg: '',
    shareJpgOf: '',
    logo: '/logo.png',
    updateMessage: 'Đã có bản cập nhật mới',
    updateButton: 'Tải lại trang',
    driveRefreshMinutes: 5,
  },
  gallery: {
    title: 'Ảnh của bạn',
    intro: 'Nhập mã khách hàng mà Draco đã gửi cho bạn để xem kho ảnh buổi chụp.',
    codeLabel: 'Mã khách hàng',
    codePlaceholder: 'Ví dụ: DN2026-001',
    submitLabel: 'Xem ảnh',
    emptyError: 'Bạn chưa nhập mã khách hàng.',
    backLabel: 'Nhập mã khác',
    loading: 'Đang tải...',
    notFound: 'Không tìm thấy mã khách hàng này. Bạn kiểm tra lại mã hoặc liên hệ Draco nhé.',
    emptyFolder: 'Thư mục này chưa có ảnh.',
    driveError: 'Chưa tải được ảnh, bạn thử tải lại trang sau ít phút nhé.',
    retryLabel: 'Thử lại',
    upLabel: 'Quay lại',
    photosLabel: 'ảnh',
    videosLabel: 'video',
    closeLabel: 'Đóng',
    selectHint: 'Bấm để chọn, bấm đúp để xem. Giữ Ctrl / Shift để chọn nhiều. Tick ảnh để tải về hoặc gắn cờ.',
    selectedLabel: 'đã chọn',
    selectAllLabel: 'Chọn tất cả',
    clearLabel: 'Bỏ chọn',
    tickLabel: 'Tick tất cả',
    untickLabel: 'Bỏ tick',
    resetLabel: 'Huỷ',
    tickedLabel: 'đã tick',
    flagIcon: '',
    downloadLabel: 'Tải về',
    zippingLabel: 'Đang tải {done}/{total}...',
    cancelLabel: 'Huỷ',
    dlTitle: 'Tải về',
    dlQueuedLabel: 'Đang chờ',
    dlZipLabel: 'Đang nén {done}/{total} file',
    dlSavingLabel: 'Đang lưu file zip...',
    dlDoneLabel: 'Đã tải xong {total} file',
    dlErrorLabel: 'Tải không thành công',
    dlCancelledLabel: 'Đã huỷ',
    dlFailedLabel: '{n} file tải riêng (không nén được)',
    dlCollapseLabel: 'Thu nhỏ',
    dlExpandLabel: 'Mở rộng',
    downloadError: 'Chưa tải được, bạn thử lại sau nhé.',
    flagLabel: 'Gắn cờ',
    unflagLabel: 'Bỏ cờ',
    photosTabLabel: 'Ảnh',
    flaggedLabel: 'Gắn cờ',
    flaggedTitle: 'Ảnh đã gắn cờ',
    flaggedEmpty: 'Bạn chưa gắn cờ ảnh nào. Mở ảnh phóng to rồi bấm biểu tượng cờ để Draco biết ảnh bạn muốn retouch.',
    notePlaceholder: 'Ghi chú cho Draco (không bắt buộc)',
    noteButtonLabel: 'Ghi chú',
    saveNoteLabel: 'Lưu',
    noteIcon: '',
    noteIconFilled: '',
    removeFlagLabel: 'Gỡ cờ',
    toTopLabel: 'Lên đầu trang',
    videoDownloadLabel: 'Tải về để xem',
    iosPreparingLabel: 'Đang chuẩn bị {done}/{total}...',
    iosReadyLabel: '{n} file đã sẵn sàng. Bấm Lưu, rồi chọn "Lưu hình ảnh".',
    iosSaveLabel: 'Lưu vào máy',
    iosFailedLabel: '{n} file chưa tải được.',
    iosRetryLabel: 'Thử lại',
    iosUnsupported: 'Trình duyệt này không tải được. Bạn bấm ••• rồi chọn "Mở bằng Safari" nhé.',
    hintZoomPc: 'Nhấn đúp vào ảnh để phóng to',
    hintZoomTouch: 'Bấm vào ảnh để phóng to',
    hintPick: 'Giữ lâu để chọn nhiều ảnh cùng lúc',
    hintActions: 'Bấm vào icon để gắn cờ hoặc tải ảnh',
    hintFlagTab: 'Bấm vào **Gắn cờ** để xem các ảnh đã được gắn cờ',
    hintNote: 'Bấm vào ảnh để thêm ghi chú cho Draco',
    flagError: 'Chưa lưu được, bạn thử lại nhé.',
    videoError: 'Trình duyệt không phát được video này, bạn bấm "Tải về" để xem nhé.',
    playLabel: 'Phát',
    pauseLabel: 'Dừng',
  },
  clients: { items: [] },
  footer: {
    text: '© {year} Draco Nguyen Photography',
    socials: [
      { label: 'Facebook', url: 'https://facebook.com/', icon: '' },
      { label: 'Instagram', url: 'https://instagram.com/', icon: '' },
      { label: 'TikTok', url: 'https://tiktok.com/', icon: '' },
    ],
  },
  chatbot: {
    enabled: true,
    launcherLabel: 'Chat với Draco',
    title: 'Draco',
    subtitle: '',
    botOff: false,
    avatar: '',
    /** Lời chào (cố định, 1 tin): {messenger} / {zalo} = link tím tới Messenger / Zalo của booking. */
    greeting: 'Xin chào! Mình là trợ lý của Draco. Nếu cần Draco phản hồi sớm hơn, bạn có thể nhắn trực tiếp qua {messenger} hoặc {zalo} nhé.\nBạn muốn tìm hiểu thêm về các gói chụp, bảng giá hay những dự án Draco đã thực hiện?',
    suggestions: ['Có những gói chụp nào?', 'Làm sao để đặt lịch?', 'Mình muốn nhắn trực tiếp với Draco'],
    placeholder: 'Nhập câu hỏi...',
    sendLabel: 'Gửi',
    closeLabel: 'Đóng',
    typingText: 'Đang trả lời...',
    errorMessage: 'Xin lỗi, trợ lý đang bận. Bạn thử lại sau hoặc nhắn Draco qua Messenger / Zalo (link ở lời chào phía trên) nhé.',
    ownerBadge: 'Trả lời trực tiếp',
    pausedNotice: 'Tin nhắn đã được gửi tới Draco. Bạn chờ chút nhé, mình sẽ trả lời ngay tại đây.',
    namePrompt: 'Xin chào, mình gọi bạn là:',
    namePlaceholder: 'Tên của bạn',
    nameButton: 'Xác nhận',
  },
  chatbotRules: {
    content: [
      'Bạn là trợ lý ảo trên trang portfolio của nhiếp ảnh gia Draco Nguyen.',
      'Luôn trả lời bằng ngôn ngữ khách dùng (mặc định tiếng Việt), thân thiện, ngắn gọn 2-5 câu.',
      'Xưng "mình", gọi khách là "bạn".',
      'Chỉ trả lời dựa trên thông tin được cung cấp. Không bịa giá, ngày trống hay thông tin không có.',
      'Nếu không biết, hãy mời khách nhắn trực tiếp với Draco ngay trong khung chat này hoặc qua Messenger / Zalo.',
      'Khi khách hỏi giá, nêu đúng tên gói và giá trong bảng giá.',
      'Không trả lời các chủ đề không liên quan tới nhiếp ảnh và dịch vụ của Draco.',
    ].join('\n'),
    knowledge: [
      'Phong cách chụp: tự nhiên, ánh sáng mềm, tông màu ấm.',
      'Thiết bị: (điền máy ảnh, ống kính bạn dùng)',
      'Khu vực nhận chụp: (điền khu vực)',
      'Thời gian phản hồi tin nhắn: trong vòng 24 giờ.',
      'Đặt cọc: (điền chính sách đặt cọc, huỷ lịch)',
      'Thời gian giao ảnh: (vd: 7-14 ngày sau buổi chụp)',
    ].join('\n'),
  },
};

/** Ghép dữ liệu đã lưu với mặc định để trường mới thêm sau này luôn có giá trị. */
/**
 * Thiết bị: bản cũ là danh sách dòng "Máy ảnh: Canon..." → mỗi dòng có "Nhãn:" thành 1 mục,
 * dòng không có nhãn nối thêm vào mục phía trên (xuống dòng).
 */
function gearItems(v: unknown): GearItem[] {
  if (!Array.isArray(v)) return [];
  const out: GearItem[] = [];
  for (const it of v) {
    if (it && typeof it === 'object') {
      out.push({ label: String((it as any).label ?? ''), text: String((it as any).text ?? '') });
      continue;
    }
    if (typeof it !== 'string' || !it.trim()) continue;
    const i = it.indexOf(':');
    if (i > 0 && i < 40) out.push({ label: it.slice(0, i).trim(), text: it.slice(i + 1).trim() });
    else if (out.length) out[out.length - 1].text += `\n${it.trim()}`;
    else out.push({ label: '', text: it.trim() });
  }
  return out;
}

/**
 * Chữ CỐ ĐỊNH của giao diện (tiêu đề, nhãn, chữ nút, thông báo...): KHÔNG sửa ở /admin, luôn lấy theo mặc định ở trên
 * (bỏ qua bản đã lưu cũ). '*' = cả mục. Chỉ nội dung thật (tiểu sử, thiết bị, gói, album...) mới sửa được.
 */
const FIXED: Partial<Record<keyof PortfolioData, readonly string[] | '*'>> = {
  profile: ['name', 'role'],
  hero: '*',
  about: ['title', 'bioTab', 'equipmentTab', 'extraTab', 'locationLabel', 'emailLabel', 'phoneLabel', 'copiedLabel', 'moreLabel'],
  experience: ['title', 'yearsLabel'],
  projects: ['title', 'intro', 'viewLabel', 'chooseHint', 'emptyCategory', 'emptyAlbum', 'closeLabel'],
  pricing: ['title', 'noteInfoLabel'],
  booking: ['planLabel', 'extraLabel', 'totalLabel', 'extraTitle', 'extraUnit', 'zaloLabel', 'messengerLabel', 'copiedNotice', 'sendViaLabel', 'chosenLabel', 'bookNowLabel'],
  gallery: '*',
  site: ['updateMessage', 'updateButton'],
  footer: ['text'],
  chatbot: ['launcherLabel', 'title', 'subtitle', 'placeholder', 'sendLabel', 'closeLabel', 'typingText', 'errorMessage', 'ownerBadge', 'pausedNotice', 'greeting', 'namePrompt', 'namePlaceholder', 'nameButton'],
};

function applyFixed(merged: PortfolioData): void {
  for (const [section, keys] of Object.entries(FIXED) as [keyof PortfolioData, readonly string[] | '*'][]) {
    const def = structuredClone((DEFAULT_DATA as any)[section]);
    if (keys === '*') (merged as any)[section] = def;
    else for (const k of keys) (merged as any)[section][k] = def[k];
  }
  // chữ nút "Chọn gói" của từng gói cũng cố định
  const button = newPlan().buttonLabel;
  for (const c of merged.pricing.categories) for (const p of c.plans) p.buttonLabel = button;
}

export function mergeWithDefaults(saved: unknown): PortfolioData {
  const merged = deepMerge(structuredClone(DEFAULT_DATA), migrateLegacy(saved)) as PortfolioData;
  // "Thông tin của tôi" (chatbotKnowledge) đã gộp vào chung tab với "Yêu cầu khi trả lời" (chatbotRules.knowledge)
  const old = (saved as any)?.chatbotKnowledge?.content;
  if (typeof old === 'string' && typeof (saved as any)?.chatbotRules?.knowledge !== 'string') merged.chatbotRules.knowledge = old;
  delete (merged as any).chatbotKnowledge;
  // Đã bỏ thông báo Telegram: xoá token / chat id cũ (lần lưu sau sẽ mất hẳn khỏi database)
  delete (merged as any).notify;
  // Đã xoá vĩnh viễn: mục Liên hệ + nút "Bảng giá" ở menu → bỏ khỏi dữ liệu cũ (lần lưu sau sẽ mất hẳn).
  delete (merged as any).contact;
  delete (merged as any).projects?.photosLabel;
  // Thẻ đặt lịch mới (không còn tên / giờ bắt đầu → kết thúc / hộp thoại xem lại): bỏ các chữ cũ
  for (const k of ['formTitle', 'formIntro', 'nameLabel', 'namePlaceholder', 'serviceLabel', 'servicePlaceholder', 'timeLabel', 'startLabel', 'endLabel',
    'submitLabel', 'invalidMessage', 'dialogTitle', 'backLabel', 'otherPlanLabel']) delete (merged.booking as any)[k];
  // mẫu tin nhắn kiểu cũ ({name}, {start}, {end}) → dùng mẫu mới
  // (cả mẫu mặc định của bản trước "- Gói: {service}…")
  if (/\{(name|start|end)\}|- Gói: \{service\}/.test(merged.booking.messageTemplate)) merged.booking.messageTemplate = DEFAULT_DATA.booking.messageTemplate;
  merged.layout = { moves: cleanMoves(merged.layout?.moves) };
  merged.experience.highlights = merged.experience.highlights.map((h) => ({ ...newHighlight(), ...h }));
  merged.projects.categories = objectArray(merged.projects.categories).map((c: any) => ({
    ...newCategory(),
    ...c,
    groups: objectArray(c.groups).map((g: any) => ({
      ...newGroup(),
      ...g,
      albums: objectArray(g.albums).map((a: any) => {
        // đã bỏ Địa điểm + Mô tả + link Drive của album
        const { location: _l, description: _d, driveFolder: _f, ...rest } = a;
        return { ...newProject(), ...rest, images: stringArray(a.images) };
      }),
    })),
  }));
  merged.pricing.categories = objectArray(merged.pricing.categories).map((c: any) => ({
    ...newPricingCategory(),
    ...c,
    plans: objectArray(c.plans).map((p: any) => {
      // đã bỏ "chú thích dưới quyền lợi" (footnote) → thay bằng danh sách thêm giờ chụp
      const { category, brightTicks, footnote: _fn, ...rest } = p;
      // bản trước: quyền lợi là chuỗi (+ ô brightTicks cho cả gói) → mỗi dòng 1 mục { text, bright }
      const features = (Array.isArray(p.features) ? p.features : [])
        .map((f: any) => (typeof f === 'string' ? { text: f, bright: !!brightTicks } : f && typeof f === 'object' ? { text: String(f.text ?? ''), bright: !!f.bright } : null))
        .filter((f: PlanFeature | null): f is PlanFeature => !!f);
      const extraTimes = objectArray(p.extraTimes).map((x: any) => ({ price: String(x.price ?? ''), note: String(x.note ?? '') }));
      return { ...newPlan(), ...rest, features, extraTimes };
    }),
  }));
  merged.footer.socials = merged.footer.socials.map((s) => ({ ...newSocial(), ...s }));
  merged.profile.bio = stringArray(merged.profile.bio);
  merged.profile.equipment = gearItems(merged.profile.equipment);
  merged.chatbot.suggestions = stringArray(merged.chatbot.suggestions);
  merged.clients.items = objectArray(merged.clients.items).map((c: any) => {
    const { folders, ...rest } = c;
    // bản trước có "dự án con" (folders[]): lấy link Drive của dự án con đầu tiên
    const legacy = objectArray(folders).find((f: any) => typeof f.driveFolder === 'string' && f.driveFolder.trim());
    return { ...newClient(), ...rest, code: String(c.code ?? ''), driveFolder: typeof c.driveFolder === 'string' && c.driveFolder ? c.driveFolder : (legacy?.driveFolder ?? '') };
  });
  applyFixed(merged);
  return merged;
}

/** Chuyển dữ liệu đã lưu từ phiên bản trước (tên ở hero, giới thiệu ở about...) sang cấu trúc mới. */
function migrateLegacy(saved: unknown): unknown {
  if (!saved || typeof saved !== 'object') return saved;
  const s: any = structuredClone(saved);
  // bản trước: icon nút mở chat là ô riêng → gộp vào ảnh đại diện trợ lý
  if (s.chatbot?.launcherIcon && !s.chatbot.avatar) s.chatbot.avatar = s.chatbot.launcherIcon;
  // bản trước: pricing.items phẳng, mỗi gói có ô "category" → gom thành Loại gói → Gói
  if (s.pricing && Array.isArray(s.pricing.items) && !Array.isArray(s.pricing.categories)) {
    const cats: { name: string; plans: any[] }[] = [];
    for (const p of s.pricing.items) {
      if (!p || typeof p !== 'object') continue;
      const name = String(p.category ?? '').trim();
      let c = cats.find((x) => x.name === name);
      if (!c) cats.push((c = { name, plans: [] }));
      c.plans.push(p);
    }
    s.pricing.categories = cats;
    delete s.pricing.items;
  }
  if (!s.profile) {
    s.profile = {
      name: s.hero?.name,
      role: s.hero?.role,
      bio: s.about?.paragraphs,
      location: s.about?.location,
      email: s.about?.email,
    };
  }
  // Dự án cũ: danh sách phẳng "items" (mỗi album tự ghi category + group) → Thể loại → Thể loại con → Album.
  if (Array.isArray(s.projects?.items)) {
    const cats: any[] = objectArray(s.projects.categories).map((c: any) => ({ name: c.name ?? '', groups: objectArray(c.groups) }));
    for (const raw of objectArray(s.projects.items)) {
      const { category, group, image, ...album } = raw;
      if (image && !album.cover) album.cover = image; // bản rất cũ: "image" → "cover"
      const catName = typeof category === 'string' && category.trim() ? category.trim() : 'Khác';
      let cat = cats.find((c) => c.name.trim() === catName);
      if (!cat) cats.push((cat = { name: catName, groups: [] }));
      const groupName = typeof group === 'string' ? group.trim() : '';
      let g = cat.groups.find((x: any) => (x.name ?? '').trim() === groupName);
      if (!g) cat.groups.push((g = { name: groupName, albums: [] }));
      (g.albums ??= []).push(album);
    }
    s.projects.categories = cats;
    delete s.projects.items;
  }
  return s;
}

function objectArray(value: unknown): any[] {
  return Array.isArray(value) ? value.filter((v) => v && typeof v === 'object' && !Array.isArray(v)) : [];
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
