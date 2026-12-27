// Trình phát YouTube chính thức (IFrame API).
let ready;
const api = () => ready ??= new Promise((ok, no) => {
  window.onYouTubeIframeAPIReady = ok;
  const s = document.createElement('script');
  s.src = 'https://www.youtube.com/iframe_api';
  s.onerror = () => { ready = null; no(new Error('Không tải được trình phát YouTube. Kiểm tra mạng.')); };
  document.head.append(s);
});
const WHY = { 2: 'Link video không đúng.', 5: 'Trình phát gặp lỗi. Tải lại trang rồi thử lại.', 100: 'Video đã bị gỡ hoặc để riêng tư.',
  101: 'Chủ video không cho phát ngoài YouTube. Chọn video khác.', 153: 'YouTube không nhận ra trang này. App cần mở từ địa chỉ https.' };

export async function mount(id, { onReady, onState, onError }) {
  await api();
  const box = document.querySelector('.video');
  box.replaceChildren(Object.assign(document.createElement('div'), { id: 'player' }));
  const p = new YT.Player('player', {
    videoId: id,
    playerVars: { playsinline: 1, rel: 0, cc_load_policy: 0, origin: location.origin },
    events: {
      onReady: () => onReady(p),
      onStateChange: e => onState(e.data === 1, e.data),
      onError: e => onError(WHY[e.data === 150 ? 101 : e.data] ?? 'Không phát được video này.'),
    },
  });
  return p;
}
