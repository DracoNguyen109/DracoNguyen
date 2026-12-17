/** 1500000 → "1.500.000". */
export function formatMoney(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Giá ghi tắt → đủ dấu chấm + "đ": "1800000" / "1.800.000" / "1800000đ" → "1.800.000đ".
 * Có chữ khác ("Liên hệ", "Từ 1.500.000đ") thì giữ nguyên. `unit` = '' thì chỉ thêm dấu chấm.
 */
export function vnd(text: string | null | undefined, unit = 'đ'): string {
  const raw = text ?? '';
  const m = /^(\d+(?:[., ]\d{3})*)\s*(?:đ|vnđ|vnd)?$/i.exec(raw.trim());
  return m ? formatMoney(Number(m[1].replace(/\D/g, ''))) + unit : raw;
}
