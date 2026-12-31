import { Component, DestroyRef, ElementRef, HostListener, computed, effect, inject, signal, viewChild } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PortfolioData } from '../../data/portfolio.data';
import { vnd } from '../../shared/money';
import { PortfolioService } from '../../services/portfolio.service';
import { merge3, same } from '../../shared/merge';
import { UpdateService } from '../../services/update.service';
import { AdminApiService, LibraryImage, UsageReport, VercelDeployment } from '../../services/admin-api.service';
import { CHATS_TAB, FieldDef, IPS_TAB, LIBRARY_TAB, ListDef, SECTIONS, STORAGE_TAB, VISITS_TAB, buildMenu } from './admin-schema';
import { VisitStatsComponent } from './visit-stats.component';
import { Crumb, DrawerBlock, pathCrumbs, resolveList, resolveTarget, withIndex } from './visual-edit';
import type { EditOption, FromPreview } from '../../shared/edit-mode';
import { MoneyInputDirective } from './money-input.directive';
import { ChatInboxComponent } from './chat-inbox.component';
import { IpRulesComponent } from './ip-rules.component';
import { ClientFlagsComponent } from './client-flags.component';
import { AdminMobileComponent } from './admin-mobile.component';
import { AdminGateComponent } from './admin-gate.component';
import { ClientCodeComponent } from './client-code.component';
import { EditorResult, ImageEditorComponent } from './image-editor.component';
import { buildBreakdown, collectImageRefs } from './storage-usage';
import { ImageEdit, baseImageUrl, parseImage, withEdit } from '../../shared/image-edit';
import { EditedImgComponent } from '../../shared/edited-img.component';
import { LayoutMove, validMoveKey } from '../../shared/layout-moves';

export interface ConfirmDialog {
  title: string;
  message: string;
  details?: string[];
  confirmLabel: string;
  /** Nút thứ 3 (vd: "Không lưu"), nằm giữa "Huỷ" và nút chính. */
  altLabel?: string;
  danger: boolean;
  resolve: (choice: DialogChoice) => void;
}

export type DialogChoice = 'ok' | 'alt' | 'cancel';
type DialogOptions = Omit<ConfirmDialog, 'resolve' | 'confirmLabel' | 'danger'> & Partial<Pick<ConfirmDialog, 'confirmLabel' | 'danger'>>;

/** Phím tắt định dạng chữ → ký hiệu (xem shared/rich-text.ts). */
const FORMAT_KEYS: Record<string, string> = { KeyB: '**', KeyI: '*', KeyU: '__' };

/** Tên dễ hiểu cho các mục nội dung (khoá gốc trong PortfolioData). */
const SECTION_NAMES: Record<string, string> = {
  experience: 'Kinh nghiệm',
  chatbot: 'Chatbot',
  chatbotRules: 'Chatbot',
  clients: 'Khách hàng',
  pricing: 'Bảng giá',
  projects: 'Dự án',
  about: 'Giới thiệu',
  hero: 'Mở đầu',
  site: 'Cài đặt trang',
  layout: 'Vị trí đã kéo lệch',
};

/** Tên dễ hiểu cho các bảng trong database. */
const TABLE_LABELS: Record<string, string> = {
  'public.portfolio': 'Nội dung portfolio (chữ, link ảnh)',
  'storage.objects': 'Danh mục file ảnh',
  'storage.buckets': 'Danh sách kho ảnh',
  'public.rate_limits': 'Bộ đếm chống spam / dò mật khẩu',
  'public.chat_messages': 'Tin nhắn',
  'public.chat_conversations': 'Danh sách cuộc trò chuyện',
  'public.keepalive': 'Nhật ký giữ Supabase hoạt động',
};

/** Kiểu ô 1 dòng: nhãn nằm cạnh ô (không đứng riêng 1 hàng phía trên). */
const SHORT_TYPES = new Set<FieldDef['type']>(['text', 'email', 'url', 'number', 'select', 'checkbox', 'image', 'tags']);

@Component({
  selector: 'app-admin',
  imports: [MoneyInputDirective, FormsModule, NgTemplateOutlet, ChatInboxComponent, IpRulesComponent, VisitStatsComponent, ClientFlagsComponent, AdminMobileComponent, AdminGateComponent, ClientCodeComponent, ImageEditorComponent, EditedImgComponent],
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.css',
})
export class AdminComponent {
  readonly api = inject(AdminApiService);
  readonly updates = inject(UpdateService);
  private readonly portfolio = inject(PortfolioService);

  readonly sections = SECTIONS;
  readonly menu = buildMenu();
  readonly libraryTab = LIBRARY_TAB;
  readonly storageTab = STORAGE_TAB;
  readonly chatsTab = CHATS_TAB;
  readonly ipsTab = IPS_TAB;
  readonly visitsTab = VISITS_TAB;
  /** Truyền cho hộp thư trò chuyện: dùng chung hộp xác nhận + thông báo của trang admin. */
  /** Màn điện thoại (≤ 760px): admin đơn giản (admin-mobile). */
  readonly phone = signal(typeof matchMedia !== 'undefined' && matchMedia('(max-width: 760px)').matches);
  private readonly phoneMq = (() => {
    if (typeof matchMedia === 'undefined') return;
    const mq = matchMedia('(max-width: 760px)');
    const on = () => this.phone.set(mq.matches);
    mq.addEventListener('change', on);
    inject(DestroyRef).onDestroy(() => mq.removeEventListener('change', on));
  })();
  readonly askFn = (o: { title: string; message: string; confirmLabel?: string }) => this.ask(o);
  readonly notifyFn = (text: string, error = false) => this.showToast(text, error);
  private unreadTimer?: ReturnType<typeof setInterval>;
  readonly tab = signal<string>(this.menu[0].items[0].id);
  readonly tabLabel = computed(() => {
    for (const g of this.menu) {
      const item = g.items.find((i) => i.id === this.tab());
      if (item) return { group: g.items.length > 1 ? g.label : '', label: item.label };
    }
    return { group: '', label: '' };
  });
  /** Accordion: mỗi lần chỉ mở 1 nhóm lớn. */
  readonly openGroup = signal<string | null>(this.menu[0].items.length > 1 ? this.menu[0].label : null);
  /** Mục đang chọn ở tab "Cài đặt khác" (nếu là mục nội dung): các ô cần hiện. */
  readonly settingsView = computed(() => {
    let item = null;
    for (const g of this.menu) item ??= g.items.find((i) => i.id === this.tab());
    const section = item?.section ? SECTIONS.find((s) => s.id === item!.section) : undefined;
    if (!item || !section) return null;
    const only = item.fields;
    return { section, fields: only ? section.fields.filter((f) => only.includes(f.key)) : section.fields, lists: only ? [] : (section.lists ?? []) };
  });

  // ---------- Tab "Trên trang web": trang thật trong khung xem trước + khung sửa ----------
  /** 'visual' = sửa trực tiếp trên khung web; 'settings' = những thứ không nằm trên trang. */
  readonly mode = signal<'visual' | 'settings'>('visual');
  readonly device = signal<'desktop' | 'mobile'>('desktop');
  readonly pages = [
    { url: '/', label: 'Home' },
    { url: '/anh-cua-ban', label: 'Ảnh của bạn' },
  ];
  /** Trang đang xem trong khung (trang tự báo lên khi chuyển trang). */
  readonly previewPath = signal('/');
  /** Địa chỉ cố định của khung xem trước (cùng web, có ?edit). */
  readonly previewSrc = inject(DomSanitizer).bypassSecurityTrustResourceUrl('/?edit');
  private readonly frame = viewChild<ElementRef<HTMLIFrameElement>>('previewFrame');
  /**
   * Bảng công cụ bên phải (null = đóng): vùng đang sửa (target) + các nút "+ Thêm" + các vùng chứa chỗ được bấm
   * trên trang (chain, ngoài → trong) để dựng đường dẫn các cấp.
   */
  readonly drawer = signal<{ target: string; adds: EditOption[]; chain: EditOption[] } | null>(null);
  /** Đường dẫn các cấp (Dự án / Tốt nghiệp / Lễ tốt nghiệp / UMP), bấm 1 nấc để sửa cấp đó. */
  readonly drawerCrumbs = computed<Crumb[]>(() => {
    this.draftTick();
    const d = this.drawer();
    if (!d) return [];
    const all = [...d.chain, { target: d.target, label: '' }].flatMap((o) => pathCrumbs(this.draft, o.target, o.label));
    const seenT = new Set<string>();
    const seenL = new Set<string>();
    return all.filter((c) => {
      const label = c.label.toLocaleLowerCase('vi').replace(/^mục\s+/, '');
      if (seenT.has(c.target) || (seenL.has(label) && c.target !== d.target)) return false;
      seenT.add(c.target);
      seenL.add(label);
      return true;
    });
  });
  readonly drawerBlocks = computed<DrawerBlock[]>(() => {
    this.draftTick();
    const target = this.drawer()?.target;
    return target ? this.editableBlocks(target) : [];
  });
  /** Nút "+ Thêm …" trên đầu bảng: bỏ những cái đã có nút [+] cạnh tiêu đề (danh sách đang hiện / danh sách của mục đang mở). */
  readonly drawerAdds = computed<EditOption[]>(() => {
    const d = this.drawer();
    if (!d) return [];
    const shown = new Set<string>();
    for (const b of this.drawerBlocks()) {
      if (b.kind === 'section') for (const l of b.lists) shown.add(`${b.section.id}/${l.key}`);
      if (b.kind === 'item') shown.add(this.parentList(b.target));
    }
    return d.adds.filter((a) => !shown.has(a.target));
  });
  private previewRaf = 0;
  /** Chế độ "Di chuyển" của khung xem trước: kéo để dời chi tiết / đổi thứ tự mục. */
  readonly moveMode = signal(false);
  /** Số chi tiết đã dời (để hiện nút "Đặt lại vị trí"). */
  readonly moveCount = computed(() => {
    this.draftTick();
    return this.draft?.layout?.moves?.length ?? 0;
  });

  readonly usage = signal<UsageReport | null>(null);
  readonly usageLoading = signal(false);

  readonly busy = signal(false);
  readonly toast = signal<{ text: string; error: boolean } | null>(null);
  readonly images = signal<LibraryImage[]>([]);
  readonly libraryLoading = signal(false);
  /** Thư viện ảnh: cách xếp (ngày tải lên mới / cũ trước, ảnh đang dùng / không dùng trước). */
  readonly libSort = signal<'new' | 'old' | 'used' | 'unused'>('new');
  /** Ảnh thư viện theo cách xếp đang chọn — lưới + chọn dải (Shift) đều dùng thứ tự này. */
  readonly sortedImages = computed(() => {
    const mode = this.libSort();
    const refs = this.imageRefs();
    const time = (i: LibraryImage) => Date.parse(i.createdAt) || 0;
    const list = [...this.images()];
    list.sort((a, b) => {
      if (mode === 'used' || mode === 'unused') {
        const ua = refs.has(a.url) ? 1 : 0;
        const ub = refs.has(b.url) ? 1 : 0;
        if (ua !== ub) return mode === 'used' ? ub - ua : ua - ub;
      }
      return mode === 'old' ? time(a) - time(b) : time(b) - time(a);
    });
    return list;
  });
  readonly usedCount = computed(() => this.images().filter((i) => this.imageRefs().has(i.url)).length);
  readonly uploading = signal(0);
  /** Ảnh đang mở trong hộp "Cắt & chỉnh ảnh" (trước khi tải lên). */
  readonly editing = signal<EditorJob | null>(null);
  /** Hộp chọn ảnh: "set" = gán 1 ảnh rồi đóng; "append" = thêm/bỏ nhiều ảnh vào album. */
  readonly picker = signal<{ obj: any; key: string; mode: 'set' | 'append'; aspect?: string } | null>(null);

  /** Hộp xác nhận (thay cho confirm() của trình duyệt). */
  readonly dialog = signal<ConfirmDialog | null>(null);

  // Dọn dẹp
  readonly cleanImages = signal(true);
  readonly cleanDeployments = signal(true);
  readonly cleanupProgress = signal<string | null>(null);

  draft: PortfolioData = structuredClone(this.portfolio.data());
  dirty = false;
  /** Bản nội dung mà bản nháp đang dựa trên: lúc lưu so với nó để biết mình đã đổi những gì. */
  private base: PortfolioData = structuredClone(this.draft);
  /** Tăng mỗi khi bản nháp thay đổi → các computed bên dưới tự tính lại (không tính trong template). */
  private readonly draftTick = signal(0);
  private libraryLoaded = false;
  private toastTimer?: ReturnType<typeof setTimeout>;

  /** Ảnh nào đang được dùng ở đâu. */
  readonly imageRefs = computed(() => {
    this.draftTick();
    return collectImageRefs(this.draft);
  });
  readonly breakdown = computed(() => buildBreakdown(this.imageRefs(), this.images()));
  readonly keepaliveRunning = signal(false);
  /** Trạng thái giữ Supabase hoạt động: ok / warn / error. */
  readonly keepaliveStatus = computed(() => {
    const k = this.usage()?.keepalive;
    if (!k) return null;
    if (!k.cronConfigured) {
      return { level: 'error', text: 'Chưa có biến CRON_SECRET trên Vercel. Việc chạy tự động mỗi ngày đang TẮT.' };
    }
    if (!k.lastPing) return { level: 'warn', text: 'Chưa chạy lần nào. Bấm "Chạy thử ngay" để kiểm tra.' };
    const hours = (Date.now() - new Date(k.lastPing).getTime()) / 3_600_000;
    if (hours > 48) return { level: 'warn', text: `Lần chạy gần nhất đã ${Math.floor(hours / 24)} ngày trước. Hãy kiểm tra Cron Jobs trên Vercel.` };
    return { level: 'ok', text: 'Đang hoạt động bình thường.' };
  });
  readonly oldDeployments = computed(() => (this.usage()?.vercel.deployments ?? []).filter((d) => !d.protected));
  readonly databaseRows = computed(() => {
    const db = this.usage()?.supabase;
    if (!db?.tables || db.databaseBytes === undefined) return [];
    const rows = db.tables.map((t) => ({
      label: TABLE_LABELS[`${t.schema}.${t.name}`] ?? `${t.schema}.${t.name}`,
      bytes: t.bytes,
    }));
    const listed = rows.reduce((s, r) => s + r.bytes, 0);
    rows.push({ label: 'Hệ thống Supabase (còn lại)', bytes: Math.max(0, db.databaseBytes - listed) });
    return rows;
  });

  constructor() {
    // Khi dữ liệu từ Supabase tải xong (hoặc sau khi lưu), cập nhật bản nháp nếu chưa sửa gì.
    effect(() => {
      const data = this.portfolio.data();
      if (!this.dirty) this.resetDraft(data);
    });
    // Số tin nhắn khách chưa đọc trên menu: kiểm tra khi đăng nhập và mỗi 60 giây (chỉ khi tab đang hiển thị).
    effect(() => {
      clearInterval(this.unreadTimer);
      if (!this.api.loggedIn()) return;
      const check = () => {
        if (document.visibilityState === 'visible' && this.tab() !== CHATS_TAB) this.api.listChats().catch(() => undefined);
      };
      check();
      this.unreadTimer = setInterval(check, 60_000);
    });
    // Bản nháp đổi → gửi sang khung xem trước (gom vào 1 khung hình).
    effect(() => {
      this.draftTick();
      this.schedulePreview();
    });
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(this.previewRaf);
      clearInterval(this.unreadTimer);
      this.endAlbumDrag();
    });
  }

  private resetDraft(data: PortfolioData = this.portfolio.data()): void {
    const old = this.draft;
    this.draft = structuredClone(data);
    this.base = structuredClone(data);
    this.carryOpenState(old, this.draft);
    this.dirty = false;
    this.draftTick.update((n) => n + 1);
  }

  private markDirty(): void {
    this.dirty = true;
    this.draftTick.update((n) => n + 1);
  }

  // ---------- Khung xem trước (iframe) ----------
  private schedulePreview(): void {
    if (this.previewRaf) return;
    this.previewRaf = requestAnimationFrame(() => {
      this.previewRaf = 0;
      this.sendToPreview({ type: 'preview-data', data: this.draft });
    });
  }

  private sendToPreview(msg: unknown): void {
    this.frame()?.nativeElement.contentWindow?.postMessage(msg, location.origin);
  }

  /** Tin nhắn từ trang trong khung xem trước: sẵn sàng / bấm "Sửa" / bấm "+ Thêm" / đã chuyển trang. */
  @HostListener('window:message', ['$event'])
  onPreviewMessage(event: MessageEvent): void {
    const win = this.frame()?.nativeElement.contentWindow;
    if (!win || event.source !== win || event.origin !== location.origin) return;
    const msg = event.data as FromPreview;
    if (msg?.type === 'ready') {
      this.sendToPreview({ type: 'preview-data', data: this.draft });
      this.sendToPreview({ type: 'move-mode', on: this.moveMode() });
    } else if (msg?.type === 'move') this.applyMove(msg);
    else if (msg?.type === 'reorder') this.applyReorder(msg);
    if (msg?.type === 'edit') this.onPreviewEdit(msg);
    else if (msg?.type === 'route') this.previewPath.set(msg.url || '/');
    else if (msg?.type === 'save' && !this.dialog()) {
      if (this.dirty && !this.busy()) this.save();
      else if (!this.dirty) this.showToast('Không có thay đổi nào cần lưu.');
    }
  }

  /** Các khối sửa của 1 đích, bỏ khối không còn ô nào (chữ cố định không sửa ở admin). */
  private editableBlocks(target: string): DrawerBlock[] {
    return resolveTarget(this.draft, target).filter((b) => b.kind !== 'section' || b.fields.length || b.lists.length);
  }

  /** Bấm 1 vùng trên trang → mở bảng công cụ của vùng đó (vùng không còn gì để sửa thì bỏ qua). */
  private onPreviewEdit(msg: Extract<FromPreview, { type: 'edit' }>): void {
    if (!msg.target && !msg.adds?.length) return;
    if (!msg.adds?.length && !this.editableBlocks(msg.target).length) return;
    // các vùng chứa chỗ bấm, ngoài → trong (vùng được bấm ở cuối)
    const chain = [...(msg.parents ?? [])].reverse();
    if (msg.target) chain.push({ target: msg.target, label: msg.label });
    this.drawer.set({ target: msg.target, adds: msg.adds ?? [], chain });
  }

  toggleMoveMode(): void {
    this.moveMode.update((v) => !v);
    this.sendToPreview({ type: 'move-mode', on: this.moveMode() });
    if (this.moveMode()) this.drawer.set(null);
  }

  /** Đã kéo lệch 1 chi tiết trên trang (x = y = 0 → bỏ, về chỗ cũ). */
  private applyMove(msg: Extract<FromPreview, { type: 'move' }>): void {
    if (!validMoveKey(msg.key)) return;
    const layout = ((this.draft as any).layout ??= { moves: [] });
    const moves: LayoutMove[] = (layout.moves ??= []);
    const i = moves.findIndex((m) => m.key === msg.key && m.mobile === !!msg.mobile);
    const x = Math.round(Number(msg.x) || 0);
    const y = Math.round(Number(msg.y) || 0);
    if (!x && !y) {
      if (i < 0) return;
      moves.splice(i, 1);
    } else if (i >= 0) {
      moves[i] = { ...moves[i], x, y };
    } else {
      moves.push({ key: msg.key, x, y, mobile: !!msg.mobile });
    }
    this.markDirty();
  }

  /** Kéo đổi thứ tự 1 mục trong danh sách trên trang. */
  private applyReorder(msg: Extract<FromPreview, { type: 'reorder' }>): void {
    const ref = resolveList(this.draft, msg.list);
    if (!ref || ref.index !== undefined) return;
    const { items } = ref;
    const from = Number(msg.from);
    const to = Number(msg.to);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from === to || !items[from] || to < 0 || to >= items.length) return;
    const [item] = items.splice(from, 1);
    items.splice(to, 0, item);
    this.markDirty();
  }

  /** Đưa mọi chi tiết đã kéo lệch về chỗ cũ (cả máy tính lẫn điện thoại). */
  async resetMoves(): Promise<void> {
    const n = this.moveCount();
    if (!n) return;
    if (!(await this.ask({ title: 'Đặt lại vị trí?', message: `Đưa ${n} chi tiết đã kéo lệch (máy tính + điện thoại) về chỗ cũ.`, confirmLabel: 'Đặt lại' }))) return;
    (this.draft as any).layout = { moves: [] };
    this.markDirty();
  }

  showPage(url: string): void {
    this.previewPath.set(url);
    this.sendToPreview({ type: 'navigate', url });
  }

  /** Chuyển bảng công cụ sang vùng khác (giữ đường dẫn + các nút "+ Thêm"). */
  openDrawer(target: string): void {
    const d = this.drawer();
    this.drawer.set({ target, adds: d?.adds ?? [], chain: d?.chain ?? [] });
  }

  /** "+ Thêm ..." trên trang: thêm mục mới vào đúng danh sách rồi mở khung sửa mục đó. */
  addAt(target: string): void {
    const ref = resolveList(this.draft, target);
    if (!ref || ref.index !== undefined) return;
    this.addItem(ref.items, ref.def);
    this.openDrawer(`${target}/${ref.items.length - 1}`);
    this.showToast(`Đã thêm ${ref.def.itemName} mới.`);
  }

  async removeDrawerItem(block: Extract<DrawerBlock, { kind: 'item' }>): Promise<void> {
    if (await this.removeItem(block.items, block.def, block.index)) this.drawer.set(null);
  }

  setMode(mode: 'visual' | 'settings'): void {
    this.mode.set(mode);
    if (mode === 'settings') this.selectTab(this.tab());
  }

  // ---------- Hộp xác nhận ----------
  ask(options: DialogOptions): Promise<boolean> {
    return this.askChoice(options).then((c) => c === 'ok');
  }

  /** Hộp xác nhận có thể có 3 nút: trả về 'ok' (nút chính), 'alt' (nút thứ 3) hoặc 'cancel'. */
  askChoice(options: DialogOptions): Promise<DialogChoice> {
    return new Promise((resolve) => this.dialog.set({ confirmLabel: 'Xác nhận', danger: true, ...options, resolve }));
  }

  closeDialog(choice: DialogChoice): void {
    const d = this.dialog();
    this.dialog.set(null);
    d?.resolve(choice);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.dialog()) this.closeDialog('cancel');
    else if (!this.picker() && !this.editing()) {
      if (this.albumSel() || this.libSel().size) this.clearSelections();
      else if (this.drawer()) this.drawer.set(null);
    }
  }

  /** Phím Delete: bỏ các ảnh đang chọn khỏi album / xoá ảnh đang chọn trong thư viện (luôn hỏi lại). */
  @HostListener('document:keydown.delete', ['$event'])
  onDeleteKey(event: KeyboardEvent): void {
    if (this.dialog() || this.picker() || this.editing() || isTextField(event.target)) return;
    const album = this.albumSel();
    if (album?.idx.size) this.removeSelectedFromAlbum(album.list);
    else if (this.libSel().size && this.tab() === LIBRARY_TAB) this.deleteSelectedImages();
  }

  /**
   * Còn thay đổi chưa lưu → hỏi "Bạn muốn lưu không?" (Lưu / Không lưu / Huỷ).
   * Trả về true nếu được phép rời đi. Dùng cho Đăng xuất và khi rời trang /admin (canDeactivate).
   */
  async confirmLeave(): Promise<boolean> {
    if (!this.dirty || !this.api.loggedIn()) return true;
    const choice = await this.askChoice({
      title: 'Bạn muốn lưu thay đổi không?',
      message: 'Bạn có thay đổi chưa lưu. Nếu không lưu, các thay đổi này sẽ mất.',
      confirmLabel: 'Lưu',
      altLabel: 'Không lưu',
      danger: false,
    });
    if (choice === 'cancel') return false;
    if (choice === 'ok') {
      await this.save();
      return !this.dirty; // lưu lỗi → ở lại trang
    }
    this.resetDraft();
    return true;
  }

  // ---------- Phím tắt ----------
  /** Ctrl+S: lưu. Ctrl+B / Ctrl+I / Ctrl+U: in đậm / nghiêng / gạch chân chữ đang bôi đen. Ctrl+K: gắn link. */
  @HostListener('document:keydown', ['$event'])
  onShortcut(event: KeyboardEvent): void {
    if (!this.api.loggedIn() || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    if (event.code === 'KeyS') {
      event.preventDefault();
      if (this.dialog()) return;
      if (this.dirty && !this.busy()) this.save();
      else if (!this.dirty) this.showToast('Không có thay đổi nào cần lưu.');
      return;
    }
    const el = event.target;
    if (event.code === 'KeyK' && isTextField(el)) {
      event.preventDefault();
      insertLink(el);
      return;
    }
    const mark = FORMAT_KEYS[event.code];
    if (!mark || !isTextField(el)) return;
    event.preventDefault();
    toggleFormat(el, mark);
  }

  // ---------- Bật/tắt chatbot nhanh ----------
  /** Trạng thái chatbot ĐÃ LƯU (đang áp dụng trên trang). */
  readonly chatbotOn = computed(() => this.portfolio.data().chatbot.enabled);

  /** Bot AI có đang trả lời không (ĐÃ LƯU). Tắt = tắt ở mọi cuộc trò chuyện. */
  readonly botOn = computed(() => !this.portfolio.data().chatbot.botOff);

  /** Bật/tắt chatbot và lưu ngay, không đụng tới các thay đổi khác đang chưa lưu. */
  async toggleChatbot(): Promise<void> {
    const next = !this.chatbotOn();
    await this.saveChatFlag('enabled', next, next ? 'Đã hiện khung chat trên trang.' : 'Đã ẩn khung chat trên trang.');
  }

  async toggleBotAll(): Promise<void> {
    const on = !this.botOn();
    await this.saveChatFlag('botOff', !on, on ? 'Đã bật bot AI.' : 'Đã tắt bot AI cho mọi cuộc trò chuyện.');
  }

  private async saveChatFlag(key: 'enabled' | 'botOff', value: boolean, done: string): Promise<void> {
    const current = this.portfolio.data();
    const mine = structuredClone(current);
    mine.chatbot[key] = value;
    this.busy.set(true);
    try {
      const saved = await this.api.save(current, mine, (s) => this.pickVersion(s));
      if (!saved) return;
      const wasDirty = this.dirty;
      this.portfolio.set(saved); // chưa sửa gì → bản nháp tự cập nhật theo
      if (wasDirty) {
        this.draft.chatbot[key] = value;
        this.base.chatbot[key] = value; // phần khác của bản nháp vẫn dựa trên bản cũ, lúc Lưu sẽ gộp tiếp
        this.draftTick.update((n) => n + 1);
      }
      this.showToast(done);
    } catch (e) {
      this.showToast(errorText(e), true);
    } finally {
      this.busy.set(false);
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  warnUnsaved(event: BeforeUnloadEvent): void {
    if (this.dirty) event.preventDefault();
  }

  // ---------- Đăng nhập (cổng ẩn admin-gate.component.ts) ----------
  onEntered(weakPassword: boolean): void {
    if (weakPassword) {
      this.showToast('Mật khẩu admin đang ngắn hơn 12 ký tự, dễ bị dò. Hãy đổi ADMIN_PASSWORD trên Vercel cho dài và khó đoán hơn.', true);
    }
  }

  async logout(): Promise<void> {
    if (!(await this.confirmLeave())) return;
    this.resetDraft();
    this.api.logout();
  }

  // ---------- Lưu ----------
  async save(): Promise<void> {
    this.busy.set(true);
    try {
      await this.syncShareJpg();
      const sent = structuredClone(this.draft);
      const saved = await this.api.save(this.base, sent, (s) => this.pickVersion(s));
      if (!saved) return;
      this.portfolio.set(saved);
      if (same(this.draft, sent)) {
        this.resetDraft(saved);
      } else {
        // gõ thêm trong lúc đang lưu: giữ phần đó trên bản vừa lưu, vẫn tính là chưa lưu
        const old = this.draft;
        this.draft = merge3(sent, old, saved).value;
        this.base = structuredClone(saved);
        this.carryOpenState(old, this.draft);
        this.draftTick.update((n) => n + 1);
      }
      this.showToast('Đã lưu! Trang portfolio đã được cập nhật.');
    } catch (e) {
      this.showToast(errorText(e), true);
    } finally {
      this.busy.set(false);
    }
  }

  /** Máy này và nơi khác (app, máy khác) cùng sửa 1 mục → hỏi giữ bản nào. */
  private async pickVersion(sections: string[]): Promise<'mine' | 'theirs' | null> {
    const choice = await this.askChoice({
      title: 'Mục này vừa được sửa ở nơi khác',
      message: 'App hoặc máy khác đã sửa cùng mục bạn đang sửa. Giữ bản nào? (Bấm Huỷ thì chưa lưu gì.)',
      details: sections.map((s) => SECTION_NAMES[s] ?? s),
      confirmLabel: 'Giữ của tôi',
      altLabel: 'Lấy bản kia',
      danger: false,
    });
    return choice === 'ok' ? 'mine' : choice === 'alt' ? 'theirs' : null;
  }

  /** Ảnh chia sẻ link đổi → tạo lại bản JPEG (Messenger / Zalo không đọc WebP); bỏ ảnh → bỏ luôn bản JPEG. */
  private async syncShareJpg(): Promise<void> {
    const site = this.draft.site;
    const src = (site.shareImage || '').split('#')[0];
    if (!src) {
      site.shareJpg = site.shareJpgOf = '';
      return;
    }
    if (site.shareJpgOf === src && site.shareJpg) return;
    try {
      site.shareJpg = await this.api.shareJpeg(src);
      site.shareJpgOf = src;
    } catch (e) {
      // không tạo được JPEG thì vẫn lưu (link dùng ảnh gốc), chỉ báo lỗi
      this.showToast(`Không tạo được ảnh chia sẻ JPEG: ${errorText(e)}`, true);
    }
  }

  async undo(): Promise<void> {
    if (!(await this.ask({ title: 'Hoàn tác?', message: 'Bỏ tất cả thay đổi chưa lưu?', confirmLabel: 'Hoàn tác' }))) return;
    this.resetDraft();
  }

  // ---------- Sửa dữ liệu ----------
  group(id: string): any {
    return (this.draft as any)[id];
  }

  list(id: string, key: string): any[] {
    return this.group(id)[key];
  }

  update(obj: any, key: string, value: unknown): void {
    obj[key] = value;
    this.markDirty();
  }

  /** Rời ô giá tiền: tự thêm dấu chấm + đơn vị (1800000 → 1.800.000đ). */
  tidyMoney(obj: any, key: string, unit = 'đ'): void {
    const text = vnd(obj[key], unit);
    if (text !== (obj[key] ?? '')) this.update(obj, key, text);
  }

  updateNumber(obj: any, f: FieldDef, value: unknown): void {
    let n = Math.round(Number(value));
    if (!Number.isFinite(n)) n = 0;
    if (f.min !== undefined) n = Math.max(f.min, n);
    if (f.max !== undefined) n = Math.min(f.max, n);
    this.update(obj, f.key, n);
  }

  /** Nút − / + của ô số. Bấm kèm Shift thì bước gấp 10. */
  stepNumber(obj: any, f: FieldDef, dir: 1 | -1, e: MouseEvent): void {
    const step = (f.step ?? 1) * (e.shiftKey ? 10 : 1);
    this.updateNumber(obj, f, (Number(obj[f.key]) || 0) + dir * step);
  }

  /** Nút − / + của ô chữ có con số (vd: "300+" → "301+"): chỉ đổi con số, giữ chữ trước/sau. */
  stepText(obj: any, f: FieldDef, dir: 1 | -1, e: MouseEvent): void {
    const step = (f.step ?? 1) * (e.shiftKey ? 10 : 1);
    const text = String(obj[f.key] ?? '');
    const m = text.match(/^(\D*)(\d+)(.*)$/);
    const next = m ? `${m[1]}${Math.max(0, Number(m[2]) + dir * step)}${m[3]}` : String(Math.max(0, dir * step)) + text;
    this.update(obj, f.key, next);
  }

  /** Lựa chọn của ô 'select'. Giá trị hiện tại không còn trong danh sách thì vẫn giữ để không mất dữ liệu. */
  optionsFor(f: FieldDef, current: string): { value: string; label: string }[] {
    const list = [...new Set(f.options?.(this.draft) ?? [])].map((v) => ({ value: v, label: v }));
    if (current && !list.some((o) => o.value === current)) list.push({ value: current, label: `${current} (không còn trong danh sách)` });
    return list;
  }

  joinLines(lines: string[]): string {
    return (lines ?? []).join('\n');
  }

  splitLines(text: string): string[] {
    return text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
  }

  // ---------- Album ảnh ----------
  removeImageAt(obj: any, key: string, index: number): void {
    const list = obj[key] as string[];
    list.splice(index, 1);
    if (this.albumSel()?.list === list) this.albumSel.set(null);
    this.markDirty();
  }

  // ---------- Chọn nhiều ảnh: Ctrl + bấm (thêm / bỏ từng ảnh), Shift + bấm (chọn cả dải) ----------
  /** Ảnh đang chọn trong 1 album (theo vị trí trong album). */
  readonly albumSel = signal<{ list: string[]; idx: Set<number> } | null>(null);
  private albumAnchor = -1;
  /** Ảnh đang chọn trong Thư viện ảnh (theo path). */
  readonly libSel = signal<Set<string>>(new Set());
  private libAnchor = -1;
  private pickAnchor = -1;
  /** Vừa kéo thả xong → bỏ qua cú click ngay sau đó. */
  private suppressClick = false;

  clearSelections(): void {
    this.albumSel.set(null);
    this.libSel.set(new Set());
  }

  albumSelected(list: string[], index: number): boolean {
    const s = this.albumSel();
    return !!s && s.list === list && s.idx.has(index);
  }

  albumSelCount(list: string[]): number {
    const s = this.albumSel();
    return s && s.list === list ? s.idx.size : 0;
  }

  albumClick(event: MouseEvent, list: string[], index: number): void {
    if (this.suppressClick || (event.target as HTMLElement).closest('button')) return;
    const cur = this.albumSel();
    const current = cur?.list === list ? cur.idx : new Set<number>();
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey) {
      // Bấm thường: chỉ bỏ chọn (bấm thường vào ảnh album không chọn gì).
      if (current.size) this.albumSel.set(null);
      this.albumAnchor = index;
      return;
    }
    if (cur?.list !== list) this.albumAnchor = -1;
    const keys = list.map((_, i) => i);
    const r = clickSelect(event, keys, index, current, this.albumAnchor);
    this.albumAnchor = r.anchor;
    this.albumSel.set(r.set.size ? { list, idx: r.set } : null);
    this.libSel.set(new Set());
  }

  async removeSelectedFromAlbum(list: string[]): Promise<void> {
    const s = this.albumSel();
    if (!s || s.list !== list || !s.idx.size) return;
    const ok = await this.ask({
      title: `Bỏ ${s.idx.size} ảnh khỏi album?`,
      message: 'Ảnh vẫn còn trong thư viện. Thay đổi chỉ áp dụng sau khi bấm "Lưu thay đổi".',
      confirmLabel: 'Bỏ khỏi album',
    });
    if (!ok) return;
    const keep = list.filter((_, i) => !s.idx.has(i));
    list.splice(0, list.length, ...keep);
    this.albumSel.set(null);
    this.markDirty();
  }

  libSelected(path: string): boolean {
    return this.libSel().has(path);
  }

  /** Thư viện ảnh: bấm thường chọn 1 ảnh, Ctrl thêm / bỏ, Shift chọn cả dải. */
  libraryClick(event: MouseEvent, index: number): void {
    if ((event.target as HTMLElement).closest('button')) return;
    const keys = this.sortedImages().map((i) => i.path);
    const r = clickSelect(event, keys, index, this.libSel(), this.libAnchor, true);
    this.libAnchor = r.anchor;
    this.libSel.set(r.set);
    this.albumSel.set(null);
  }

  selectAllImages(): void {
    this.libSel.set(new Set(this.images().map((i) => i.path)));
  }

  async copySelectedUrls(): Promise<void> {
    const urls = this.images()
      .filter((i) => this.libSel().has(i.path))
      .map((i) => i.url);
    await navigator.clipboard.writeText(urls.join('\n'));
    this.showToast(`Đã copy ${urls.length} link ảnh.`);
  }

  async deleteSelectedImages(): Promise<void> {
    const chosen = this.images().filter((i) => this.libSel().has(i.path));
    if (!chosen.length) return;
    const used = chosen.filter((i) => this.isUsed(i.url));
    const total = chosen.reduce((n, i) => n + (i.size ?? 0), 0);
    const ok = await this.ask({
      title: `Xoá ${chosen.length} ảnh khỏi thư viện?`,
      message: used.length
        ? `Có ${used.length} ảnh ĐANG ĐƯỢC DÙNG trên trang, xoá sẽ làm những chỗ đó mất ảnh. Xoá vĩnh viễn, không thể khôi phục.`
        : `Xoá vĩnh viễn ${chosen.length} ảnh (${this.formatSize(total)}). Không thể khôi phục.`,
      details: chosen.map((i) => (this.isUsed(i.url) ? `${i.name} (đang dùng: ${this.usedWhere(i.url).replace(/\n/g, '; ')})` : i.name)),
      confirmLabel: `Xoá ${chosen.length} ảnh`,
    });
    if (!ok) return;
    let done = 0;
    for (const image of chosen) {
      try {
        await this.api.deleteImage(image.path);
        done++;
        this.images.update((list) => list.filter((i) => i.path !== image.path));
      } catch (e) {
        this.showToast(errorText(e), true);
        break;
      }
    }
    this.libSel.set(new Set());
    if (done) this.showToast(`Đã xoá ${done} ảnh.`);
  }

  /** Bấm ảnh trong hộp chọn: album thì Shift + bấm thêm cả dải ảnh. */
  pickClick(event: MouseEvent, url: string, index: number): void {
    const p = this.picker();
    if (p?.mode === 'append' && event.shiftKey && this.pickAnchor >= 0) {
      const list = p.obj[p.key] as string[];
      const imgs = this.sortedImages();
      const [a, b] = this.pickAnchor < index ? [this.pickAnchor, index] : [index, this.pickAnchor];
      for (let j = a; j <= b && j < imgs.length; j++) {
        if (!list.some((v) => baseImageUrl(v) === imgs[j].url)) list.push(imgs[j].url);
      }
      this.pickAnchor = index;
      this.markDirty();
      return;
    }
    this.pickAnchor = index;
    this.choose(url);
  }

  // Kéo thả để đổi thứ tự ảnh trong album (chuột: kéo luôn; cảm ứng: giữ ~0.25s rồi kéo).
  private albumDrag: {
    list: string[];
    index: number;
    pointerId: number;
    x: number;
    y: number;
    active: boolean;
    container: HTMLElement;
    timer?: ReturnType<typeof setTimeout>;
  } | null = null;
  /** Ảnh đang được kéo (để tô sáng). */
  readonly dragging = signal<{ list: string[]; index: number } | null>(null);

  isDragging(list: string[], index: number): boolean {
    const d = this.dragging();
    return !!d && d.list === list && d.index === index;
  }

  albumPointerDown(ev: PointerEvent, obj: any, key: string, index: number): void {
    if (ev.button !== 0 || this.albumDrag || ev.ctrlKey || ev.metaKey || ev.shiftKey || (ev.target as HTMLElement).closest('button')) return;
    const list = obj[key] as string[];
    if (!Array.isArray(list) || list.length < 2) return;
    const item = ev.currentTarget as HTMLElement;
    this.albumDrag = { list, index, pointerId: ev.pointerId, x: ev.clientX, y: ev.clientY, active: false, container: item.parentElement! };
    if (ev.pointerType === 'touch') this.albumDrag.timer = setTimeout(() => this.startAlbumDrag(), 250);
    window.addEventListener('pointermove', this.onAlbumMove, { passive: true });
    window.addEventListener('pointerup', this.endAlbumDrag);
    window.addEventListener('pointercancel', this.endAlbumDrag);
    window.addEventListener('touchmove', this.blockTouchScroll, { passive: false });
    window.addEventListener('contextmenu', this.blockContextMenu);
  }

  private startAlbumDrag(): void {
    const s = this.albumDrag;
    if (!s) return;
    s.active = true;
    // Kéo 1 ảnh đang được chọn (cùng nhiều ảnh khác) → kéo cả nhóm; kéo ảnh khác → bỏ chọn.
    if (!(this.albumSelected(s.list, s.index) && this.albumSelCount(s.list) > 1) && this.albumSel()?.list === s.list) this.albumSel.set(null);
    this.dragging.set({ list: s.list, index: s.index });
  }

  private readonly onAlbumMove = (ev: PointerEvent): void => {
    const s = this.albumDrag;
    if (!s || ev.pointerId !== s.pointerId) return;
    if (!s.active) {
      const dist = Math.hypot(ev.clientX - s.x, ev.clientY - s.y);
      if (ev.pointerType === 'touch') {
        if (dist > 8) this.endAlbumDrag(); // vuốt trước khi giữ đủ lâu → cuộn trang bình thường
        return;
      }
      if (dist < 5) return;
      this.startAlbumDrag();
    }
    const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.album-item');
    if (!over || over.parentElement !== s.container) return;
    const target = Array.from(s.container.querySelectorAll(':scope > .album-item')).indexOf(over);
    if (target < 0 || target === s.index) return;
    const sel = this.albumSel();
    if (sel?.list === s.list && sel.idx.size > 1 && sel.idx.has(s.index)) {
      // Kéo cả nhóm ảnh đã chọn: giữ thứ tự trong nhóm, đặt nhóm sao cho ảnh đang kéo nằm ở ô đích.
      if (sel.idx.has(target)) return;
      const order = [...sel.idx].sort((a, b) => a - b);
      const block = order.map((i) => s.list[i]);
      const rest = s.list.filter((_, i) => !sel.idx.has(i));
      const offset = order.indexOf(s.index);
      const start = Math.min(Math.max(target - offset, 0), rest.length);
      s.list.splice(0, s.list.length, ...rest.slice(0, start), ...block, ...rest.slice(start));
      s.index = start + offset;
      this.albumSel.set({ list: s.list, idx: new Set(block.map((_, k) => start + k)) });
    } else {
      const [moved] = s.list.splice(s.index, 1);
      s.list.splice(target, 0, moved);
      s.index = target;
    }
    this.dragging.set({ list: s.list, index: s.index });
    this.markDirty();
  };

  private readonly blockTouchScroll = (ev: TouchEvent): void => {
    if (this.albumDrag?.active) ev.preventDefault();
  };

  private readonly blockContextMenu = (ev: Event): void => {
    if (this.albumDrag) ev.preventDefault();
  };

  private readonly endAlbumDrag = (): void => {
    if (this.albumDrag?.timer) clearTimeout(this.albumDrag.timer);
    if (this.albumDrag?.active) {
      this.suppressClick = true;
      setTimeout(() => (this.suppressClick = false));
    }
    this.albumDrag = null;
    this.dragging.set(null);
    window.removeEventListener('pointermove', this.onAlbumMove);
    window.removeEventListener('pointerup', this.endAlbumDrag);
    window.removeEventListener('pointercancel', this.endAlbumDrag);
    window.removeEventListener('touchmove', this.blockTouchScroll);
    window.removeEventListener('contextmenu', this.blockContextMenu);
  };

  // ---------- Menu accordion ----------
  toggleGroup(label: string): void {
    const g = this.menu.find((x) => x.label === label);
    // nhóm chỉ có 1 mục: bấm là mở mục đó luôn (không xổ xuống), nhóm đang mở thu lại
    if (g?.items.length === 1) {
      this.openGroup.set(null);
      this.selectTab(g.items[0].id);
      return;
    }
    this.openGroup.set(this.openGroup() === label ? null : label);
  }

  joinTags(tags: string[]): string {
    return (tags ?? []).join(', ');
  }

  splitTags(text: string): string[] {
    return text
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
  }

  joinParagraphs(paragraphs: string[]): string {
    return (paragraphs ?? []).join('\n\n');
  }

  splitParagraphs(text: string): string[] {
    return text
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
  }

  valueOf(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  addItem(items: any[], def: ListDef): void {
    const item = def.create();
    items.push(item);
    if (def.collapsible) {
      if (def.accordion) for (const other of items) this.openItems.delete(other);
      this.openItems.add(item); // mục mới mở sẵn để điền luôn
    }
    if (def.searchKeys) this.listSearch.delete(items); // bỏ lọc để thấy mục vừa thêm
    this.markDirty();
  }

  async removeItem(items: any[], def: ListDef, index: number): Promise<boolean> {
    const item = items[index];
    const name = item?.[def.titleKey] || def.itemName;
    const counts = new Map<string, number>();
    countDeep(item, def, counts);
    const inside = [...counts].filter(([, n]) => n).map(([name, n]) => `${n} ${name}`);
    const extra = inside.length ? ` Mọi thứ bên trong (${inside.join(', ')}) cũng bị xoá.` : '';
    if (
      !(await this.ask({
        title: `Xoá ${def.itemName}?`,
        message: `Xoá "${name}" khỏi trang.${extra} Ảnh vẫn còn trong thư viện. Thay đổi chỉ áp dụng sau khi bấm "Lưu thay đổi".`,
        confirmLabel: 'Xoá',
      }))
    )
      return false;
    items.splice(index, 1);
    this.markDirty();
    return true;
  }

  /** "Chuyển sang…": dời mục sang cuối danh sách khác (vd album → thể loại con khác); trong khung sửa thì mở lại đúng chỗ mới. */
  moveToList(def: ListDef, items: any[], index: number, path: string, block: Extract<DrawerBlock, { kind: 'item' }> | null): void {
    const dest = def.moveTargets?.(this.draft).find((t) => t.path === path);
    const item = items[index];
    if (!dest || dest.items === items || !item) return;
    items.splice(index, 1);
    dest.items.push(item);
    this.markDirty();
    this.showToast(`Đã chuyển ${def.itemName} sang "${dest.label}".`);
    if (block) this.openDrawer(`${path}/${dest.items.length - 1}`);
  }

  moveItem(items: any[], index: number, delta: number): void {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    [items[index], items[target]] = [items[target], items[index]];
    this.markDirty();
  }

  /** Nút [+] cạnh tiêu đề danh sách: thêm mục; trong bảng công cụ (có base) mục có cấp con thì mở luôn trang của mục mới. */
  addList(items: any[], def: ListDef, base: string | null): void {
    if (def.compact) return;
    this.addItem(items, def);
    if (base && def.collapsible) this.openDrawer(`${base}/${items.length - 1}`);
  }

  /** "pricing/categories/0" → "pricing/categories" (danh sách chứa mục). */
  parentList(target: string): string {
    return target.split('/').slice(0, -1).join('/');
  }

  // ---------- Danh sách gọn (ListDef.compact, vd Quyền lợi) ----------
  /** "+": thêm 1 dòng trống ở cuối rồi đặt con trỏ vào đó (bỏ trống rồi rời ô thì dòng tự mất). */
  addCompact(items: any[], def: ListDef, event: Event): void {
    const item: any = def.create();
    item[def.titleKey] = '';
    items.push(item);
    this.markDirty();
    const list = (event.currentTarget as HTMLElement).closest('.compact-list');
    setTimeout(() => list?.querySelector<HTMLInputElement>('.compact-row:last-child input[type=text]')?.focus());
  }

  /** Rời ô khi đã xoá hết chữ = xoá dòng đó (không hỏi lại vì dòng trống). */
  dropIfEmpty(items: any[], def: ListDef, item: any, event: FocusEvent): void {
    // chỉ khi rời hẳn dòng (chuyển giữa các ô trong cùng dòng thì bỏ qua)
    if ((event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) return;
    if (String(item[def.titleKey] ?? '').trim()) return;
    const i = items.indexOf(item);
    if (i < 0) return;
    items.splice(i, 1);
    this.markDirty();
  }

  /** Ô ngắn (1 dòng) → nhãn + ô nằm cùng 1 hàng. */
  isShort(f: FieldDef): boolean {
    return !f.toggle && !f.before && (SHORT_TYPES.has(f.type) || !!f.stepper);
  }

  /** Nhãn ô tên của danh sách (làm chữ mờ trong ô tên trên hàng tiêu đề). */
  titleLabel(l: ListDef): string {
    return l.fields.find((f) => f.key === l.titleKey)?.label ?? l.itemName;
  }

  /**
   * Nhấn giữ 1 dòng / 1 mục ~0.3 giây (không xê dịch) → nhấc lên, kéo lên / xuống để đổi chỗ, thả ra là xong (thay cho nút ↑ ↓).
   * Nhấn rồi kéo ngay = bôi đen chữ như thường. Dùng cho danh sách gọn (.compact-row) và mục của danh sách (.panel.item).
   */
  pressSort(items: any[], item: any, event: PointerEvent): void {
    const target = event.target as HTMLElement;
    if (event.button !== 0 || target.matches('input[type=checkbox]') || target.closest('button:not(.item-toggle)')) return;
    const row = (event.currentTarget as HTMLElement).closest<HTMLElement>('.compact-row, .panel.item');
    const list = row?.parentElement;
    if (!row || !list || items.length < 2) return;
    const x0 = event.clientX;
    const y0 = event.clientY;
    let dragging = false;
    const timer = setTimeout(() => {
      dragging = true;
      (document.activeElement as HTMLElement | null)?.blur?.();
      getSelection()?.removeAllRanges();
      row.classList.add('dragging');
      list.classList.add('sorting');
    }, 300);
    const move = (e: PointerEvent) => {
      if (!dragging) {
        if (Math.hypot(e.clientX - x0, e.clientY - y0) > 5) stop();
        return;
      }
      e.preventDefault();
      const from = items.indexOf(item);
      if (from < 0) return stop();
      const rows = [...list.children].filter((el) => el.matches('.compact-row, .panel.item'));
      const above = rows[from - 1]?.getBoundingClientRect();
      const below = rows[from + 1]?.getBoundingClientRect();
      if (above && e.clientY < above.top + above.height / 2) this.moveItem(items, from, -1);
      else if (below && e.clientY > below.top + below.height / 2) this.moveItem(items, from, 1);
    };
    const stop = () => {
      clearTimeout(timer);
      row.classList.remove('dragging');
      list.classList.remove('sorting');
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', stop);
      removeEventListener('pointercancel', stop);
      // vừa kéo xong: nuốt cú bấm theo sau (không mở mục)
      if (dragging) {
        const swallow = (e: Event) => (e.stopPropagation(), e.preventDefault());
        addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => removeEventListener('click', swallow, { capture: true }), 50);
      }
    };
    addEventListener('pointermove', move, { passive: false });
    addEventListener('pointerup', stop);
    addEventListener('pointercancel', stop);
  }

  // ---------- Mở / thu gọn mục trong danh sách phân cấp ----------
  /** Mục đang mở (theo chính object trong bản nháp). */
  private openItems = new WeakSet<object>();

  /** Mục đang mở danh sách "Chuyển sang…" (nút → cạnh ô tên). */
  readonly moveMenu = signal<object | null>(null);

  isOpen(item: object): boolean {
    return this.openItems.has(item);
  }

  toggleOpen(item: object, def?: ListDef, items?: any[]): void {
    if (this.openItems.has(item)) return void this.openItems.delete(item);
    if (def?.accordion) for (const other of items ?? []) this.openItems.delete(other);
    this.openItems.add(item);
  }

  // ---------- Thanh tìm kiếm của danh sách (ListDef.searchKeys) ----------
  private listSearch = new Map<any[], string>();

  searchOf(items: any[]): string {
    return this.listSearch.get(items) ?? '';
  }

  setSearch(items: any[], value: string): void {
    if (value.trim()) this.listSearch.set(items, value);
    else this.listSearch.delete(items);
  }

  /** Mục có khớp từ khoá không (không phân biệt hoa thường, bỏ dấu tiếng Việt). */
  matchesSearch(def: ListDef, items: any[], item: any): boolean {
    const q = foldText(this.searchOf(items));
    if (!q || !def.searchKeys) return true;
    return def.searchKeys.some((k) => foldText(String(item?.[k] ?? '')).includes(q));
  }

  searchCount(def: ListDef, items: any[]): number {
    return items.filter((it) => this.matchesSearch(def, items, it)).length;
  }

  /** Bản nháp được tạo lại (sau khi lưu / hoàn tác): mục nào đang mở ở vị trí nào thì vẫn mở ở vị trí đó. */
  private carryOpenState(from: any, to: any): void {
    if (!from || from === to) return;
    const walk = (a: any[], b: any[], def: ListDef) => {
      (a ?? []).forEach((item, i) => {
        const next = b?.[i];
        if (!next) return;
        if (this.openItems.has(item)) this.openItems.add(next);
        for (const sub of def.lists ?? []) walk(item?.[sub.key], next[sub.key], sub);
      });
    };
    for (const sec of SECTIONS) for (const l of sec.lists ?? []) walk(from[sec.id]?.[l.key], to[sec.id]?.[l.key], l);
  }

  hasNested(def: ListDef): boolean {
    return !!def.lists?.length;
  }

  /** Mở / thu gọn toàn bộ cây bên dưới danh sách này. */
  expandAll(items: any[], def: ListDef, open: boolean): void {
    for (const item of items ?? []) {
      if (def.collapsible) open ? this.openItems.add(item) : this.openItems.delete(item);
      for (const sub of def.lists ?? []) this.expandAll(item[sub.key], sub, open);
    }
  }

  thumbOf(def: ListDef, item: any): string {
    return (def.thumbKey && item[def.thumbKey]) || (def.imagesKey && item[def.imagesKey]?.[0]) || '';
  }


  // ---------- Điều hướng ----------
  selectTab(id: string): void {
    this.tab.set(id);
    if (id === LIBRARY_TAB) this.loadLibrary();
    if (id === STORAGE_TAB) {
      this.loadLibrary();
      if (!this.usage()) this.loadUsage();
    }
  }

  // ---------- Lưu trữ & dung lượng ----------
  async loadUsage(): Promise<void> {
    this.usageLoading.set(true);
    try {
      this.usage.set(await this.api.getUsage());
    } catch (e) {
      this.showToast(errorText(e), true);
    } finally {
      this.usageLoading.set(false);
    }
  }

  async runKeepalive(): Promise<void> {
    this.keepaliveRunning.set(true);
    try {
      const r = await this.api.runKeepalive();
      this.showToast(r.warning ?? `Supabase đã nhận tín hiệu hoạt động (${r.ms} ms).`, !!r.warning);
      this.usage.update((u) =>
        u?.keepalive ? { ...u, keepalive: { ...u.keepalive, lastPing: r.pingedAt, source: 'admin' } } : u,
      );
    } catch (e) {
      this.showToast(errorText(e), true);
    } finally {
      this.keepaliveRunning.set(false);
    }
  }

  refreshStorage(): void {
    this.loadUsage();
    this.loadLibrary(true);
  }

  percent(used: number | undefined, limit: number): number {
    return limit > 0 && used ? Math.min(100, (used / limit) * 100) : 0;
  }

  /** Nơi một ảnh đang được dùng, dạng "Dự án đã làm › 1. Ảnh cưới › Album ảnh". */
  usedWhere(url: string): string {
    return (this.imageRefs().get(url) ?? [])
      .map((r) => [r.section, r.item, r.field].filter(Boolean).join(' › '))
      .join('\n');
  }

  cleanupCount(): number {
    return (this.cleanImages() ? this.breakdown().unused.length : 0) + (this.cleanDeployments() ? this.oldDeployments().length : 0);
  }

  /** Dọn bộ nhớ không cần dùng: ảnh không dùng (Supabase) + deployment cũ (Vercel). Luôn hỏi xác nhận. */
  async runCleanup(): Promise<void> {
    if (this.dirty) {
      this.showToast('Hãy bấm "Lưu thay đổi" trước, để không xoá nhầm ảnh vừa gán mà chưa lưu.', true);
      return;
    }
    const images = this.cleanImages() ? this.breakdown().unused : [];
    const deployments = this.cleanDeployments() ? this.oldDeployments() : [];
    if (!images.length && !deployments.length) return;

    const details: string[] = [];
    if (images.length) {
      details.push(`${images.length} ảnh không dùng trong thư viện — giải phóng ${this.formatSize(this.breakdown().unusedBytes)} trên Supabase:`);
      details.push(...images.slice(0, 8).map((i) => `   • ${i.name} (${this.formatSize(i.size)})`));
      if (images.length > 8) details.push(`   • ... và ${images.length - 8} ảnh khác`);
    }
    if (deployments.length) {
      details.push(`${deployments.length} bản deploy cũ trên Vercel (giữ lại bản đang chạy).`);
    }
    const ok = await this.ask({
      title: 'Xác nhận dọn dẹp bộ nhớ',
      message: 'Những thứ dưới đây sẽ bị XOÁ VĨNH VIỄN và không thể khôi phục:',
      details,
      confirmLabel: `Xác nhận xoá ${images.length + deployments.length} mục`,
    });
    if (!ok) return;

    this.busy.set(true);
    const total = images.length + deployments.length;
    let done = 0;
    let failed = 0;
    for (const img of images) {
      this.cleanupProgress.set(`Đang xoá ${++done}/${total}...`);
      try {
        await this.api.deleteImage(img.path);
        this.images.update((list) => list.filter((i) => i.path !== img.path));
      } catch {
        failed++;
      }
    }
    for (const d of deployments) {
      this.cleanupProgress.set(`Đang xoá ${++done}/${total}...`);
      try {
        await this.api.deleteDeployment(d.id);
      } catch {
        failed++;
      }
    }
    this.cleanupProgress.set(null);
    this.busy.set(false);
    this.showToast(
      failed ? `Đã dọn ${total - failed}/${total} mục. ${failed} mục bị lỗi, hãy thử lại.` : `Đã dọn xong ${total} mục.`,
      failed > 0,
    );
    this.loadUsage();
  }

  async deleteDeployment(d: VercelDeployment): Promise<void> {
    const ok = await this.ask({
      title: 'Xoá bản deploy?',
      message: `Xoá vĩnh viễn bản deploy ${d.url} (${this.formatDate(d.createdAt)}). Không thể hoàn tác.`,
      confirmLabel: 'Xoá bản deploy',
    });
    if (!ok) return;
    try {
      await this.api.deleteDeployment(d.id);
      this.usage.update((u) =>
        u ? { ...u, vercel: { ...u.vercel, deployments: u.vercel.deployments?.filter((x) => x.id !== d.id) } } : u,
      );
      this.showToast('Đã xoá deployment.');
    } catch (e) {
      this.showToast(errorText(e), true);
    }
  }

  // ---------- Thư viện ảnh ----------

  /**
   * Bấm vào ô ảnh → mở hộp chọn: ảnh có sẵn trong thư viện + nút tải ảnh mới.
   * aspect: tỉ lệ khung bắt buộc của ô (vd "4:5") → chọn xong mở hộp kéo / thu phóng để căn ảnh.
   */
  openPicker(obj: any, key: string, mode: 'set' | 'append' = 'set', aspect?: string): void {
    this.picker.set({ obj, key, mode, aspect });
    this.pickAnchor = -1;
    this.loadLibrary();
  }

  async choose(url: string): Promise<void> {
    const p = this.picker();
    if (!p) return;
    if (p.mode === 'append') {
      const list = p.obj[p.key] as string[];
      const i = list.findIndex((v) => baseImageUrl(v) === url);
      if (i >= 0) list.splice(i, 1);
      else list.push(url);
      this.markDirty();
      return;
    }
    this.picker.set(null);
    if (!p.aspect) {
      this.update(p.obj, p.key, url);
      return;
    }
    // Chọn lại đúng ảnh đang dùng → mở với khung đang áp dụng.
    const current = parseImage(p.obj[p.key]);
    const next = await this.frameImage(url, p.aspect, current.url === url ? current.edit : null);
    if (next !== null) this.update(p.obj, p.key, next);
  }

  /**
   * Bấm vào ô ảnh: ô có khung bắt buộc + đang có ảnh → mở NGAY hộp căn khung (trong đó có "Chọn ảnh khác" / "Bỏ ảnh");
   * còn lại → hộp chọn ảnh (có "Bỏ ảnh" khi ô đang có ảnh). Không còn nút nào bên ngoài ô ảnh.
   */
  async clickImage(obj: any, key: string, aspect?: string): Promise<void> {
    const { url, edit } = parseImage(obj[key] || '');
    if (!aspect || !url) {
      this.openPicker(obj, key, 'set', aspect);
      return;
    }
    const result = await new Promise<EditorResult>((resolve) => this.editing.set({ source: url, aspect, initial: edit, extra: true, resolve }));
    if (result === 'cancel') return;
    if (result === 'other') this.openPicker(obj, key, 'set', aspect);
    else if (result === 'remove') this.update(obj, key, '');
    else {
      const next = withEdit(url, result.edit);
      if (next !== obj[key]) this.update(obj, key, next);
    }
  }

  /** Bỏ ảnh của ô đang chọn trong hộp chọn ảnh. */
  clearPicked(): void {
    const p = this.picker();
    if (!p) return;
    this.picker.set(null);
    this.update(p.obj, p.key, '');
  }

  /** Mở hộp căn khung → trả về "link-gốc#e=..." (null nếu huỷ). Không tạo file mới. */
  private async frameImage(url: string, aspect: string, initial: ImageEdit | null): Promise<string | null> {
    const result = await new Promise<EditorResult>((resolve) => this.editing.set({ source: url, aspect, initial, resolve }));
    return typeof result === 'string' ? null : withEdit(url, result.edit);
  }

  /** Tải ảnh mới ngay trong hộp chọn: vào thư viện trước, rồi gán vào ô / thêm vào album. */
  async uploadInPicker(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    await this.uploadPicked(files);
  }

  /** Đang kéo file từ ngoài vào hộp chọn ảnh → hiện lớp "Thả ảnh vào để tải lên". */
  readonly pickDrag = signal(false);

  private hasFiles(e: DragEvent): boolean {
    return Array.from(e.dataTransfer?.types ?? []).includes('Files');
  }

  pickDragOver(e: DragEvent): void {
    if (!this.hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    if (!this.pickDrag()) this.pickDrag.set(true);
  }

  pickDragLeave(e: DragEvent): void {
    const box = e.currentTarget as HTMLElement;
    const to = e.relatedTarget as Node | null;
    if (to && box.contains(to)) return;
    this.pickDrag.set(false);
  }

  /** Thả file ngoài vùng hộp chọn: chặn trình duyệt mở ảnh thay cho trang admin. */
  blockFileDrop(e: DragEvent): void {
    if (!this.hasFiles(e)) return;
    e.preventDefault();
    if (e.type === 'dragover' && e.dataTransfer) e.dataTransfer.dropEffect = 'none';
  }

  pickDrop(e: DragEvent): void {
    if (!this.hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    this.pickDrag.set(false);
    const files = Array.from(e.dataTransfer?.files ?? []).filter((f) => f.type.startsWith('image/'));
    if (!files.length) {
      this.showToast('Chỉ nhận file ảnh.', true);
      return;
    }
    const p = this.picker();
    void this.uploadPicked(p?.mode === 'append' ? files : files.slice(0, 1));
  }

  private async uploadPicked(files: File[]): Promise<void> {
    const p = this.picker();
    const images = await this.uploadFiles(files);
    if (!p || this.picker() !== p || !images.length) return;
    if (p.mode === 'append') {
      (p.obj[p.key] as string[]).push(...images.map((i) => i.url));
      this.markDirty();
    } else {
      await this.choose(images[0].url);
    }
  }

  isPicked(url: string): boolean {
    const p = this.picker();
    if (!p) return false;
    return p.mode === 'append'
      ? (p.obj[p.key] as string[]).some((v) => baseImageUrl(v) === url)
      : baseImageUrl(p.obj[p.key]) === url;
  }

  async loadLibrary(force = false): Promise<void> {
    if (this.libraryLoaded && !force) return;
    this.libraryLoading.set(true);
    try {
      this.images.set(await this.api.listImages());
      this.libraryLoaded = true;
    } catch (e) {
      this.showToast(errorText(e), true);
    } finally {
      this.libraryLoading.set(false);
    }
  }

  /**
   * Tải ảnh lên thư viện: luôn lưu ẢNH GỐC (chuyển WebP). Cắt / chỉnh làm riêng ở từng ô ảnh
   * và chỉ lưu thông số trong ô đó, nên thư viện không có bản chỉnh thừa. Trả về các ảnh đã tải, đúng thứ tự đã chọn.
   */
  async uploadFiles(files: FileList | File[] | null): Promise<LibraryImage[]> {
    const list = Array.from(files ?? []);
    const done = (await Promise.all(list.map((f) => this.uploadOne(f)))).filter((x): x is LibraryImage => x !== null);
    if (done.length) this.showToast(`Đã thêm ${done.length} ảnh vào thư viện.`);
    return done;
  }

  private async uploadOne(file: File): Promise<LibraryImage | null> {
    this.uploading.update((n) => n + 1);
    try {
      const image = await this.api.uploadImage(file);
      this.images.update((list) => [image, ...list]);
      return image;
    } catch (e) {
      this.showToast(errorText(e), true);
      return null;
    } finally {
      this.uploading.update((n) => n - 1);
    }
  }

  onEditorDone(result: EditorResult): void {
    const job = this.editing();
    this.editing.set(null);
    job?.resolve(result);
  }

  async uploadToLibrary(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    await this.uploadFiles(input.files);
    input.value = '';
  }

  /** Mã của các khách khác (ô mã khách hàng báo trùng). */
  otherClientCodes(client: object): string[] {
    return this.draft.clients.items.filter((c) => c !== client).map((c) => c.code);
  }

  isUsed(url: string): boolean {
    return this.imageRefs().has(url);
  }

  async deleteImage(image: LibraryImage): Promise<void> {
    const used = this.isUsed(image.url);
    const ok = await this.ask({
      title: 'Xoá ảnh khỏi thư viện?',
      message: used
        ? 'Ảnh này ĐANG ĐƯỢC DÙNG trên trang. Xoá sẽ làm những chỗ dưới đây mất ảnh:'
        : `Xoá vĩnh viễn "${image.name}" (${this.formatSize(image.size)}). Không thể khôi phục.`,
      details: used ? this.usedWhere(image.url).split('\n') : undefined,
      confirmLabel: 'Xoá ảnh',
    });
    if (!ok) return;
    try {
      await this.api.deleteImage(image.path);
      this.images.update((list) => list.filter((i) => i.path !== image.path));
      this.showToast('Đã xoá ảnh.');
    } catch (e) {
      this.showToast(errorText(e), true);
    }
  }

  async copyUrl(url: string): Promise<void> {
    await navigator.clipboard.writeText(url);
    this.showToast('Đã copy link ảnh.');
  }

  formatSize(bytes: number | undefined): string {
    const b = bytes ?? 0;
    if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(2)} GB`;
    if (b >= 1024 ** 2) return `${(b / 1024 ** 2).toFixed(1)} MB`;
    return `${b ? Math.max(1, Math.round(b / 1024)) : 0} KB`;
  }

  formatDate(value: number | string | null): string {
    return value ? new Date(value).toLocaleString('vi-VN') : '';
  }

  showToast(text: string, error = false): void {
    clearTimeout(this.toastTimer);
    this.toast.set({ text, error });
    this.toastTimer = setTimeout(() => this.toast.set(null), error ? 7000 : 3500);
  }
}

interface EditorJob {
  source: string;
  aspect: string;
  initial: ImageEdit | null;
  extra?: boolean;
  resolve: (result: EditorResult) => void;
}

/**
 * Chọn nhiều kiểu máy tính: Shift + bấm chọn cả dải từ ảnh bấm trước (giữ thêm Ctrl để cộng vào chọn cũ),
 * Ctrl/⌘ + bấm thêm / bỏ 1 ảnh, bấm thường (khi plainSelects) chỉ chọn ảnh đó (bấm lại thì bỏ chọn).
 */
function clickSelect<K>(event: MouseEvent, keys: K[], index: number, current: Set<K>, anchor: number, plainSelects = false): { set: Set<K>; anchor: number } {
  const key = keys[index];
  const ctrl = event.ctrlKey || event.metaKey;
  if (event.shiftKey && anchor >= 0 && anchor < keys.length) {
    const [a, b] = anchor < index ? [anchor, index] : [index, anchor];
    const set = ctrl ? new Set(current) : new Set<K>();
    for (let j = a; j <= b; j++) set.add(keys[j]);
    return { set, anchor };
  }
  if (ctrl || event.shiftKey || !plainSelects) {
    const set = new Set(current);
    if (set.has(key)) set.delete(key);
    else set.add(key);
    return { set, anchor: index };
  }
  return { set: current.size === 1 && current.has(key) ? new Set() : new Set([key]), anchor: index };
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : 'Đã có lỗi xảy ra.';
}

// ---------- Định dạng chữ bằng phím tắt ----------
type TextField = HTMLInputElement | HTMLTextAreaElement;

function isTextField(el: EventTarget | null): el is TextField {
  if (el instanceof HTMLTextAreaElement) return !el.readOnly;
  return el instanceof HTMLInputElement && (el.type === 'text' || el.type === 'search') && !el.readOnly;
}

/** Số dấu * liên tiếp ở đầu (fromEnd = false) hoặc cuối chuỗi. */
/** Đếm số mục ở mọi cấp bên dưới 1 mục, vd: 1 thể loại → "2 thể loại con, 5 album". */
function countDeep(item: any, def: ListDef, acc: Map<string, number>): void {
  for (const sub of def.lists ?? []) {
    const children: any[] = item?.[sub.key] ?? [];
    acc.set(sub.itemName, (acc.get(sub.itemName) ?? 0) + children.length);
    for (const child of children) countDeep(child, sub, acc);
  }
}

function starRun(text: string, fromEnd: boolean): number {
  const m = fromEnd ? text.match(/\*+$/) : text.match(/^\*+/);
  return m ? m[0].length : 0;
}

/** Chữ có đang được bọc bởi ký hiệu mark không (left = phần trước, right = phần sau). */
function isWrapped(left: string, right: string, mark: string): boolean {
  if (mark === '__') return left.endsWith('__') && right.startsWith('__');
  const l = starRun(left, true);
  const r = starRun(right, false);
  return mark === '*' ? l % 2 === 1 && r % 2 === 1 : l >= 2 && r >= 2;
}

/**
 * Bôi đen chữ rồi bấm phím tắt: thêm ký hiệu định dạng; bấm lần nữa: bỏ định dạng.
 * Chọn nhiều dòng thì định dạng từng dòng (vì mỗi dòng/đoạn hiển thị riêng).
 */
/**
 * Ctrl+K: chữ đang bôi đen → [chữ](https://), con trỏ chọn sẵn "https://" để dán link vào.
 * Chưa bôi đen thì chèn [chữ](https://) và chọn sẵn chữ "chữ".
 */
function insertLink(el: TextField): void {
  const start = el.selectionStart ?? 0;
  const end = el.selectionEnd ?? start;
  const selected = el.value.slice(start, end).replace(/\n/g, ' ') || 'chữ';
  const text = `[${selected}](https://)`;
  const urlAt = start + selected.length + 3;
  if (el.selectionStart === el.selectionEnd) replaceRange(el, start, end, text, start + 1, start + 1 + selected.length);
  else replaceRange(el, start, end, text, urlAt, urlAt + 'https://'.length);
}

function toggleFormat(el: TextField, mark: string): void {
  const start = el.selectionStart ?? 0;
  const end = el.selectionEnd ?? start;
  const value = el.value;
  const n = mark.length;
  const selected = value.slice(start, end);

  // 1) Ký hiệu nằm ngay ngoài vùng chọn: **[chữ]** → bỏ.
  if (selected && isWrapped(value.slice(0, start), value.slice(end), mark)) {
    replaceRange(el, start - n, end + n, selected, start - n, end - n);
    return;
  }
  // 2) Vùng chọn gồm cả ký hiệu: [**chữ**] → bỏ.
  if (selected.length > 2 * n && !selected.includes('\n') && isWrapped(selected.slice(0, n * 2), selected.slice(-n * 2), mark)) {
    const inner = selected.slice(n, -n);
    replaceRange(el, start, end, inner, start, start + inner.length);
    return;
  }
  // 3) Chưa chọn gì: chèn cặp ký hiệu, con trỏ nằm giữa.
  if (!selected) {
    replaceRange(el, start, end, mark + mark, start + n, start + n);
    return;
  }
  // 4) Bọc vùng chọn (từng dòng nếu nhiều dòng; khoảng trắng đầu/cuối để ngoài ký hiệu).
  const wrapped = selected
    .split('\n')
    .map((line) => {
      const m = line.match(/^(\s*)(.*?)(\s*)$/)!;
      return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : line;
    })
    .join('\n');
  replaceRange(el, start, end, wrapped, start, start + wrapped.length);
}

/** Thay chữ trong ô nhập, giữ được Ctrl+Z, rồi báo cho Angular biết giá trị đã đổi. */
function replaceRange(el: TextField, from: number, to: number, text: string, selStart: number, selEnd: number): void {
  el.focus();
  el.setSelectionRange(from, to);
  // execCommand giữ lịch sử Ctrl+Z; trình duyệt không hỗ trợ thì dùng setRangeText.
  const ok = typeof document.execCommand === 'function' && document.execCommand('insertText', false, text);
  if (!ok) {
    el.setRangeText(text, from, to);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.setSelectionRange(selStart, selEnd);
  // Ô dạng "mỗi dòng 1 mục" được Angular vẽ lại sau sự kiện change → chọn lại vùng chữ.
  setTimeout(() => {
    if (document.activeElement === el) el.setSelectionRange(selStart, selEnd);
  });
}

/** Chữ thường, bỏ dấu tiếng Việt, gọn khoảng trắng: để tìm kiếm "khach hang" vẫn ra "Khách hàng". */
function foldText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
