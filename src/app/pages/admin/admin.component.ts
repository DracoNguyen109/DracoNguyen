import { Component, HostListener, computed, effect, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PortfolioData } from '../../data/portfolio.data';
import { PortfolioService } from '../../services/portfolio.service';
import { AdminApiService, LibraryImage, UsageReport, VercelDeployment } from '../../services/admin-api.service';
import { FieldDef, LIBRARY_TAB, ListDef, SECTIONS, STORAGE_TAB, buildMenu } from './admin-schema';

@Component({
  selector: 'app-admin',
  imports: [FormsModule, RouterLink, NgTemplateOutlet],
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.css',
})
export class AdminComponent {
  readonly api = inject(AdminApiService);
  private readonly portfolio = inject(PortfolioService);

  readonly sections = SECTIONS;
  readonly menu = buildMenu();
  readonly libraryTab = LIBRARY_TAB;
  readonly storageTab = STORAGE_TAB;
  readonly tab = signal<string>(this.menu[0].items[0].id);
  readonly tabLabel = computed(() => {
    for (const g of this.menu) {
      const item = g.items.find((i) => i.id === this.tab());
      if (item) return { group: g.label, label: item.label };
    }
    return { group: '', label: '' };
  });
  /** Accordion: mỗi lần chỉ mở 1 nhóm lớn. */
  readonly openGroup = signal<string | null>(this.menu[0].label);

  readonly usage = signal<UsageReport | null>(null);
  readonly usageLoading = signal(false);

  readonly busy = signal(false);
  readonly loginError = signal('');
  readonly toast = signal<{ text: string; error: boolean } | null>(null);
  readonly images = signal<LibraryImage[]>([]);
  readonly libraryLoading = signal(false);
  readonly uploading = signal(0);
  /** Hộp chọn ảnh: "set" = gán 1 ảnh rồi đóng; "append" = thêm/bỏ nhiều ảnh vào album. */
  readonly picker = signal<{ obj: any; key: string; mode: 'set' | 'append' } | null>(null);

  password = '';
  draft: PortfolioData = structuredClone(this.portfolio.data());
  dirty = false;
  private libraryLoaded = false;
  private toastTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    // Khi dữ liệu từ Supabase tải xong (hoặc sau khi lưu), cập nhật bản nháp nếu chưa sửa gì.
    effect(() => {
      const data = this.portfolio.data();
      if (!this.dirty) this.draft = structuredClone(data);
    });
  }

  @HostListener('window:beforeunload', ['$event'])
  warnUnsaved(event: BeforeUnloadEvent): void {
    if (this.dirty) event.preventDefault();
  }

  // ---------- Đăng nhập ----------
  async login(): Promise<void> {
    if (!this.password) return;
    this.busy.set(true);
    this.loginError.set('');
    try {
      await this.api.login(this.password);
      this.password = '';
    } catch (e) {
      this.loginError.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }

  logout(): void {
    if (this.dirty && !confirm('Bạn có thay đổi chưa lưu. Vẫn đăng xuất?')) return;
    this.dirty = false;
    this.draft = structuredClone(this.portfolio.data());
    this.api.logout();
  }

  // ---------- Lưu ----------
  async save(): Promise<void> {
    this.busy.set(true);
    try {
      await this.api.save(this.draft);
      this.dirty = false;
      this.portfolio.set(this.draft);
      this.showToast('Đã lưu! Trang portfolio đã được cập nhật.');
    } catch (e) {
      this.showToast(errorText(e), true);
    } finally {
      this.busy.set(false);
    }
  }

  undo(): void {
    if (!confirm('Bỏ tất cả thay đổi chưa lưu?')) return;
    this.dirty = false;
    this.draft = structuredClone(this.portfolio.data());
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
    this.dirty = true;
  }

  updateNumber(obj: any, f: FieldDef, value: unknown): void {
    let n = Math.round(Number(value));
    if (!Number.isFinite(n)) n = 0;
    if (f.min !== undefined) n = Math.max(f.min, n);
    if (f.max !== undefined) n = Math.min(f.max, n);
    this.update(obj, f.key, n);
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
    (obj[key] as string[]).splice(index, 1);
    this.dirty = true;
  }

  moveImage(obj: any, key: string, index: number, delta: number): void {
    const list = obj[key] as string[];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    this.dirty = true;
  }

  // ---------- Menu accordion ----------
  toggleGroup(label: string): void {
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

  addItem(sectionId: string, def: ListDef): void {
    this.list(sectionId, def.key).push(def.create());
    this.dirty = true;
  }

  removeItem(sectionId: string, def: ListDef, index: number): void {
    if (!confirm(`Xoá ${def.itemName} này?`)) return;
    this.list(sectionId, def.key).splice(index, 1);
    this.dirty = true;
  }

  moveItem(sectionId: string, key: string, index: number, delta: number): void {
    const items = this.list(sectionId, key);
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    [items[index], items[target]] = [items[target], items[index]];
    this.dirty = true;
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

  refreshStorage(): void {
    this.loadUsage();
    this.loadLibrary(true);
  }

  percent(used: number | undefined, limit: number): number {
    return limit > 0 && used ? Math.min(100, (used / limit) * 100) : 0;
  }

  unusedImages(): LibraryImage[] {
    const json = JSON.stringify(this.draft);
    return this.images().filter((img) => !json.includes(img.url));
  }

  sumSize(images: LibraryImage[]): number {
    return images.reduce((sum, img) => sum + (img.size || 0), 0);
  }

  async deleteUnused(): Promise<void> {
    const unused = this.unusedImages();
    if (!unused.length) return;
    if (this.dirty) {
      this.showToast('Hãy lưu thay đổi trước, để không xoá nhầm ảnh vừa gán mà chưa lưu.', true);
      return;
    }
    const size = this.formatSize(this.sumSize(unused));
    if (!confirm(`Xoá vĩnh viễn ${unused.length} ảnh không được dùng trên trang (${size})?`)) return;
    this.busy.set(true);
    let deleted = 0;
    for (const img of unused) {
      try {
        await this.api.deleteImage(img.path);
        deleted++;
        this.images.update((list) => list.filter((i) => i.path !== img.path));
      } catch (e) {
        this.showToast(errorText(e), true);
        break;
      }
    }
    this.busy.set(false);
    if (deleted) this.showToast(`Đã xoá ${deleted} ảnh không dùng.`);
    this.loadUsage();
  }

  async deleteDeployment(d: VercelDeployment): Promise<void> {
    if (!confirm(`Xoá deployment ${d.url}? Không thể hoàn tác.`)) return;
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

  openPicker(obj: any, key: string, mode: 'set' | 'append' = 'set'): void {
    this.picker.set({ obj, key, mode });
    this.loadLibrary();
  }

  choose(url: string): void {
    const p = this.picker();
    if (!p) return;
    if (p.mode === 'append') {
      const list = p.obj[p.key] as string[];
      const i = list.indexOf(url);
      if (i >= 0) list.splice(i, 1);
      else list.push(url);
      this.dirty = true;
      return;
    }
    this.update(p.obj, p.key, url);
    this.picker.set(null);
  }

  isPicked(url: string): boolean {
    const p = this.picker();
    if (!p) return false;
    return p.mode === 'append' ? (p.obj[p.key] as string[]).includes(url) : p.obj[p.key] === url;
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

  /** Tải ảnh lên thư viện. Trả về các ảnh đã tải thành công. */
  async uploadFiles(files: FileList | null): Promise<LibraryImage[]> {
    const done: LibraryImage[] = [];
    for (const file of Array.from(files ?? [])) {
      this.uploading.update((n) => n + 1);
      try {
        const image = await this.api.uploadImage(file);
        done.push(image);
        this.images.update((list) => [image, ...list]);
      } catch (e) {
        this.showToast(errorText(e), true);
      } finally {
        this.uploading.update((n) => n - 1);
      }
    }
    if (done.length) this.showToast(`Đã thêm ${done.length} ảnh vào thư viện.`);
    return done;
  }

  async uploadToLibrary(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    await this.uploadFiles(input.files);
    input.value = '';
  }

  /** Ảnh mới luôn vào thư viện trước, rồi mới gán vào ô ảnh. */
  async uploadInto(obj: any, key: string, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const [image] = await this.uploadFiles(input.files);
    input.value = '';
    if (image) this.update(obj, key, image.url);
  }

  /** Tải nhiều ảnh mới vào thư viện rồi thêm hết vào album. */
  async uploadIntoAlbum(obj: any, key: string, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const images = await this.uploadFiles(input.files);
    input.value = '';
    if (images.length) {
      (obj[key] as string[]).push(...images.map((i) => i.url));
      this.dirty = true;
    }
  }

  isUsed(url: string): boolean {
    return JSON.stringify(this.draft).includes(url);
  }

  async deleteImage(image: LibraryImage): Promise<void> {
    const warning = this.isUsed(image.url)
      ? 'Ảnh này ĐANG ĐƯỢC DÙNG trên trang. Xoá sẽ làm chỗ đó mất ảnh. Vẫn xoá?'
      : 'Xoá vĩnh viễn ảnh này khỏi thư viện?';
    if (!confirm(warning)) return;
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

  private showToast(text: string, error = false): void {
    clearTimeout(this.toastTimer);
    this.toast.set({ text, error });
    this.toastTimer = setTimeout(() => this.toast.set(null), error ? 7000 : 3500);
  }
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : 'Đã có lỗi xảy ra.';
}
