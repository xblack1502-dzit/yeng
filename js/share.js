// Chia sẻ app kèm khóa. Khóa nằm sau dấu # nên không gửi lên máy chủ của trang, nhưng ai có link đều dùng được.
import { settings } from './store.js';
const TAG = '#k=';
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const page = () => location.origin + location.pathname;
const pack = k => btoa(k).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unpack = s => { try { const k = atob(s.replace(/-/g, '+').replace(/_/g, '/')); return /^[\x21-\x7e]{20,200}$/.test(k) ? k : ''; } catch { return ''; } };
export const linkWithKey = () => page() + TAG + pack(settings.get().key);

// Trên Safari iPhone: giữ khóa trong địa chỉ để "Thêm vào MH chính" mang theo, vì app ở màn hình chính có bộ nhớ riêng.
// Manifest có start_url sẽ ghi đè địa chỉ này nên phải gỡ ra.
function keepForHomeScreen() {
  if (!ios || standalone()) return false;
  document.querySelector('link[rel=manifest]')?.remove();
  history.replaceState(null, '', TAG + pack(settings.get().key));
  return true;
}
// Trả về khóa mới nếu máy đang có khóa khác, để hỏi trước khi thay.
export function receive() {
  if (!location.hash.startsWith(TAG)) return '';
  const k = unpack(location.hash.slice(TAG.length)), mine = settings.get().key;
  if (k && !mine) settings.set({ key: k });
  const other = k && mine && mine !== k && !standalone() ? k : '';
  if (!k || other || !keepForHomeScreen()) history.replaceState(null, '', location.pathname + location.search);
  return other;
}
export async function share() {
  const url = linkWithKey();
  keepForHomeScreen();
  if (navigator.share) {
    try { await navigator.share({ title: 'Yểng', url }); return ''; }
    catch (e) { if (e.name === 'AbortError') return ''; }
  }
  try { await navigator.clipboard.writeText(url); return 'Đã chép link kèm khóa.'; }
  catch { return 'Không chia sẻ được trên trình duyệt này.'; }
}
