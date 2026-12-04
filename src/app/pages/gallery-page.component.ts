import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { PortfolioService } from '../services/portfolio.service';
import { PlainPipe, RichPipe } from '../shared/rich-text';
import { RevealDirective } from '../animations/reveal.directive';
import { EditTargetDirective } from '../shared/edit-target.directive';

/**
 * Trang "Ảnh của bạn":
 * - /anh-cua-ban: khách nhập mã khách hàng.
 * - /anh-cua-ban/:code: kho ảnh của khách (tạm thời chỉ hiện thông báo, sẽ làm kỹ hơn sau).
 */
@Component({
  selector: 'app-gallery-page',
  imports: [EditTargetDirective, FormsModule, RouterLink, RichPipe, PlainPipe, RevealDirective],
  template: `
    <section class="section page" appEdit="gallery" appEditLabel="trang Ảnh của bạn">
      <div class="container narrow">
        @if (code()) {
          <h1 class="section-title" appReveal><span [innerHTML]="resultTitle() | rich"></span></h1>
          <div class="glass box" appReveal="scale">
            <p class="message"><span [innerHTML]="g().resultMessage | rich"></span></p>
            @if (g().backLabel) {
              <a routerLink="/anh-cua-ban" class="btn btn-outline"><span [innerHTML]="g().backLabel | rich"></span></a>
            }
          </div>
        } @else {
          <h1 class="section-title" appReveal><span [innerHTML]="g().title | rich"></span></h1>
          @if (g().intro) {
            <p class="intro" appReveal [revealDelay]="0.1"><span [innerHTML]="g().intro | rich"></span></p>
          }
          <form class="glass box" appReveal="scale" (ngSubmit)="submit()">
            <label>
              <span [innerHTML]="g().codeLabel | rich"></span>
              <input
                name="code"
                [(ngModel)]="value"
                (ngModelChange)="error.set(false)"
                [placeholder]="g().codePlaceholder | plain"
                autocomplete="off"
                autocapitalize="characters"
                spellcheck="false"
                maxlength="64"
              />
            </label>
            @if (error() && g().emptyError) {
              <p class="error" role="alert"><span [innerHTML]="g().emptyError | rich"></span></p>
            }
            <button class="btn btn-primary" type="submit"><span [innerHTML]="g().submitLabel | rich"></span></button>
          </form>
        }
      </div>
    </section>
  `,
  styles: `
    /* chừa chỗ cho header cố định (72px) và đủ cao để chân trang không nhảy lên giữa màn hình */
    .page { padding-top: calc(72px + 40px); min-height: 80vh; min-height: 80svh; }
    .narrow { max-width: 620px; }
    .intro { color: var(--muted); margin-top: -16px; }
    .box { display: grid; gap: 20px; margin-top: 32px; padding: 32px; }
    .message { margin: 0; color: var(--muted); font-size: 1.05rem; }
    .box .btn { justify-self: start; }
    label {
      display: grid;
      gap: 8px;
      font-size: 0.78rem;
      font-weight: 600;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--muted);
    }
    input {
      font: inherit;
      font-size: 1rem;
      letter-spacing: normal;
      padding: 13px 16px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    input:focus {
      outline: none;
      border-color: var(--border-strong);
      box-shadow: 0 0 0 3px var(--primary-soft), var(--hover-glow);
    }
    .error { margin: -8px 0 0; color: var(--danger); font-size: 0.9rem; }
    @media (max-width: 720px) {
      .box { padding: 24px 20px; }
      .box .btn { justify-self: stretch; text-align: center; }
    }
  `,
})
export class GalleryPageComponent {
  private readonly router = inject(Router);
  private readonly data = inject(PortfolioService).data;
  readonly g = computed(() => this.data().gallery);
  /** Mã khách hàng lấy từ địa chỉ /anh-cua-ban/:code (withComponentInputBinding). */
  readonly code = input<string>('');
  readonly resultTitle = computed(() => this.g().resultTitle.replaceAll('{code}', this.code()));
  readonly error = signal(false);
  value = '';

  submit(): void {
    const code = this.value.trim();
    if (!code) {
      this.error.set(true);
      return;
    }
    this.router.navigate(['/anh-cua-ban', code]);
  }
}
