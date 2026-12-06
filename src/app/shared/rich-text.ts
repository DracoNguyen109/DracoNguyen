// Định dạng chữ đơn giản cho nội dung sửa ở /admin:
//   **chữ đậm**   (Ctrl+B)
//   *chữ nghiêng* (Ctrl+I)
//   __gạch chân__ (Ctrl+U)
//   [chữ](https://link)  (Ctrl+K) — link (chỉ nhận https://, http://, mailto:, tel:)
// Trang portfolio hiển thị bằng: <p [innerHTML]="text | rich"></p>
// Chỗ không hiện được định dạng (tiêu đề tab, placeholder, alt...) dùng: text | plain
import { Pipe, PipeTransform } from '@angular/core';

type Mark = '**' | '*' | '__';
const TAGS: Record<Mark, string> = { '**': 'strong', '*': 'em', __: 'u' };
const TOKEN = /(\*\*|__|\*)/;

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** [chữ](link) — link chỉ nhận http(s), mailto, tel (không bao giờ javascript:). */
const LINK = /\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:|tel:)[^\s)]+)\)/g;

/**
 * Chuyển chữ có ký hiệu định dạng thành HTML an toàn (mọi thẻ HTML người dùng gõ đều bị vô hiệu).
 * Ký hiệu lẻ không có cặp (vd: "* Giá chưa gồm VAT") được giữ nguyên là chữ thường.
 */
export function richHtml(text: string | null | undefined): string {
  if (!text) return '';
  const s = String(text);
  let html = '';
  let last = 0;
  for (const m of s.matchAll(LINK)) {
    html += formatHtml(s.slice(last, m.index));
    const url = m[2];
    const external = /^https?:/i.test(url) ? ' target="_blank" rel="noopener noreferrer"' : '';
    html += `<a class="rich-link" href="${escapeHtml(url)}"${external}>${formatHtml(m[1])}</a>`;
    last = (m.index ?? 0) + m[0].length;
  }
  return html + formatHtml(s.slice(last));
}

/** Đậm / nghiêng / gạch chân (không có link). */
function formatHtml(text: string): string {
  if (!text) return '';
  const parts = String(text).split(TOKEN);
  // Đếm số ký hiệu mỗi loại; nếu lẻ thì ký hiệu cuối cùng không có cặp → coi là chữ.
  const remaining: Record<Mark, number> = { '**': 0, '*': 0, __: 0 };
  for (const p of parts) if (p in TAGS) remaining[p as Mark]++;
  const usable: Record<Mark, number> = {
    '**': remaining['**'] - (remaining['**'] % 2),
    '*': remaining['*'] - (remaining['*'] % 2),
    __: remaining.__ - (remaining.__ % 2),
  };

  const stack: Mark[] = [];
  let html = '';
  for (const p of parts) {
    if (!(p in TAGS)) {
      html += escapeHtml(p);
      continue;
    }
    const mark = p as Mark;
    if (usable[mark] <= 0) {
      html += escapeHtml(mark);
      continue;
    }
    usable[mark]--;
    const at = stack.lastIndexOf(mark);
    if (at === -1) {
      stack.push(mark);
      html += `<${TAGS[mark]}>`;
    } else {
      // Đóng đúng thứ tự lồng nhau: đóng các thẻ phía trên, đóng thẻ này, mở lại các thẻ phía trên.
      const above = stack.splice(at);
      for (let i = above.length - 1; i >= 0; i--) html += `</${TAGS[above[i]]}>`;
      for (const m of above.slice(1)) {
        stack.push(m);
        html += `<${TAGS[m]}>`;
      }
    }
  }
  for (let i = stack.length - 1; i >= 0; i--) html += `</${TAGS[stack[i]]}>`;
  return html.replace(/<(strong|em|u)><\/\1>/g, ''); // bỏ thẻ rỗng sinh ra khi đóng/mở lại
}

/** Bỏ ký hiệu định dạng, chỉ giữ chữ (dùng cho tiêu đề tab, placeholder, alt, email...). */
export function stripRich(text: string | null | undefined): string {
  if (!text) return '';
  const tmp = typeof document !== 'undefined' ? document.createElement('div') : null;
  if (!tmp) return String(text).replace(/\*\*|__/g, '');
  tmp.innerHTML = richHtml(text);
  return tmp.textContent ?? '';
}

@Pipe({ name: 'rich' })
export class RichPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return richHtml(value);
  }
}

@Pipe({ name: 'plain' })
export class PlainPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return stripRich(value);
  }
}
