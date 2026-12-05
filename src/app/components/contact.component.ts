import { Component, inject } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe } from '../shared/rich-text';
import { RevealDirective } from '../animations/reveal.directive';
import { EditTargetDirective } from '../shared/edit-target.directive';

@Component({
  selector: 'app-contact',
  imports: [EditTargetDirective, RichPipe, FormsModule, RevealDirective],
  template: `
    <section id="contact" class="section" appEdit="contact" appEditLabel="mục Liên hệ">
      <div class="container split">
        <header class="section-head side">
          <h2 class="section-title" appReveal><span [innerHTML]="d().contact.title | rich"></span></h2>
          <p class="intro" appReveal [revealDelay]="0.1"><span [innerHTML]="d().contact.intro | rich"></span></p>
        </header>

        <form class="glass" appReveal [revealDelay]="0.1" #f="ngForm" (ngSubmit)="send(f)">
          <label>
            <span [innerHTML]="d().contact.nameLabel | rich"></span>
            <input name="name" [(ngModel)]="model.name" required />
          </label>
          <label>
            <span [innerHTML]="d().contact.emailLabel | rich"></span>
            <input name="email" type="email" [(ngModel)]="model.email" required email />
          </label>
          <label>
            <span [innerHTML]="d().contact.messageLabel | rich"></span>
            <textarea name="message" rows="5" [(ngModel)]="model.message" required></textarea>
          </label>
          <button class="btn btn-primary" type="submit" [disabled]="f.invalid"><span [innerHTML]="d().contact.submitLabel | rich"></span></button>
        </form>
      </div>
    </section>
  `,
  styles: `
    /* 2 cột: tiêu đề + lời nhắn (trái) · form (phải) */
    .split {
      display: grid;
      grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
      gap: clamp(40px, 6vw, 96px);
      align-items: start;
    }
    .side { margin: 0; text-align: left; max-width: none; }
    .side .intro { margin: 0; }
    form { display: grid; gap: 24px; padding: clamp(24px, 3vw, 40px); }
    label {
      display: grid;
      gap: 8px;
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--label);
    }
    input, textarea {
      font: inherit;
      font-size: 1rem;
      letter-spacing: normal;
      text-transform: none;
      padding: 13px 16px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      resize: vertical;
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    input:focus, textarea:focus {
      outline: none;
      border-color: var(--border-strong);
      box-shadow: 0 0 0 3px var(--primary-soft), var(--hover-glow);
    }
    button { justify-self: start; }
    button:disabled { opacity: 0.45; cursor: not-allowed; box-shadow: none; }
    @media (max-width: 767px) {
      .split { grid-template-columns: 1fr; }
      .side { text-align: center; }
      .side .intro { margin: 0 auto; }
      form { padding: 24px 20px; }
      button { justify-self: stretch; }
    }
  `,
})
export class ContactComponent {
  readonly d = inject(PortfolioService).data;
  model = { name: '', email: '', message: '' };

  // Mở trình gửi mail mặc định với nội dung đã điền.
  send(form: NgForm): void {
    if (form.invalid) return;
    const c = this.d().contact;
    const subject = encodeURIComponent(`${c.subjectPrefix} ${this.model.name}`);
    const body = encodeURIComponent(`${this.model.message}\n\n— ${this.model.name} (${this.model.email})`);
    window.location.href = `mailto:${c.recipientEmail}?subject=${subject}&body=${body}`;
    form.resetForm();
  }
}
