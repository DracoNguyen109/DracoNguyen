import { Component, inject } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { PortfolioService } from '../services/portfolio.service';

@Component({
  selector: 'app-contact',
  imports: [FormsModule],
  template: `
    <section id="contact" class="section">
      <div class="container narrow">
        <h2 class="section-title">{{ d().contact.title }}</h2>
        <p class="intro">{{ d().contact.intro }}</p>

        <form #f="ngForm" (ngSubmit)="send(f)">
          <label>
            {{ d().contact.nameLabel }}
            <input name="name" [(ngModel)]="model.name" required />
          </label>
          <label>
            {{ d().contact.emailLabel }}
            <input name="email" type="email" [(ngModel)]="model.email" required email />
          </label>
          <label>
            {{ d().contact.messageLabel }}
            <textarea name="message" rows="5" [(ngModel)]="model.message" required></textarea>
          </label>
          <button class="btn btn-primary" type="submit" [disabled]="f.invalid">{{ d().contact.submitLabel }}</button>
        </form>
      </div>
    </section>
  `,
  styles: `
    .narrow { max-width: 640px; }
    .intro { color: var(--muted); margin-top: -16px; }
    form { display: grid; gap: 20px; margin-top: 32px; }
    label { display: grid; gap: 8px; font-weight: 500; }
    input, textarea {
      font: inherit;
      padding: 12px 14px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--bg-alt);
      color: var(--text);
      resize: vertical;
    }
    input:focus, textarea:focus {
      outline: none;
      border-color: var(--primary);
    }
    button { justify-self: start; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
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
