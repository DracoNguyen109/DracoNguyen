// iPhone / iPad: tải bằng khung ẩn (iframe) KHÔNG chạy trên iOS. Thay bằng: lấy file về trước, rồi khách bấm "Lưu vào máy"
// → bảng Chia sẻ của iOS ("Lưu hình ảnh" vào thẳng app Ảnh). Phải 2 bước vì iOS chỉ cho mở bảng Chia sẻ ngay sau 1 cú bấm.
import { driveFileUrl, driveImageUrl } from './drive';

export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  // iPadOS tự xưng là Macintosh: nhận ra nhờ màn cảm ứng
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

export function canShareFiles(): boolean {
  try {
    return !!navigator.canShare?.({ files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] });
  } catch {
    return false;
  }
}

export async function fetchShareFile(f: { id: string; name: string; kind?: string }, signal: AbortSignal): Promise<File> {
  const urls = [driveFileUrl(f.id), driveFileUrl(f.id)];
  if (f.kind !== 'video') urls.push(driveImageUrl(f.id, 0).replace(/=w0$/, '=s0'));
  for (const url of urls) {
    try {
      const res = await fetch(url, { signal, credentials: 'omit' });
      // Drive trả trang HTML (cảnh báo / vượt hạn mức) thay cho file = lỗi
      if (!res.ok || (res.headers.get('content-type') || '').startsWith('text/html')) continue;
      const blob = await res.blob();
      const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
      const guess = ext === 'png' ? 'image/png' : ext === 'mp4' ? 'video/mp4' : ext === 'mov' ? 'video/quicktime' : 'image/jpeg';
      const type = /^(image|video)\//.test(blob.type) ? blob.type : guess;
      return new File([blob], f.name, { type });
    } catch (e) {
      if (signal.aborted) throw e;
    }
  }
  throw new Error('download');
}
