// Xử lý chữ và thời gian, không đụng tới giao diện.
export function videoId(s) {
  s = s.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const link = s.match(/https?:\/\/\S+/)?.[0] ?? 'https://' + s;
  try {
    const u = new URL(link), host = u.hostname.replace(/^(www|m|music)\./, '');
    let id = null;
    if (host === 'youtu.be') id = u.pathname.slice(1, 12);
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com')
      id = u.searchParams.get('v') ?? u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/)?.[1];
    return /^[\w-]{11}$/.test(id ?? '') ? id : null;
  } catch { return null; }
}
export function seconds(v) {
  if (typeof v === 'number') return v;
  const p = String(v).trim().replace(',', '.').split(':').map(Number);
  return p.length && p.every(Number.isFinite) ? p.reduce((a, b) => a * 60 + b, 0) : NaN;
}
export const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export function tokens(text, lang) {
  if (lang === 'zh' && globalThis.Intl?.Segmenter)
    return [...new Intl.Segmenter('zh', { granularity: 'word' }).segment(text)].map(x => ({ t: x.segment, w: !!x.isWordLike }));
  if (lang === 'zh') return [...text].map(t => ({ t, w: /\p{L}|\p{N}/u.test(t) }));
  return text.split(/([\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*)/u).filter(Boolean).map(t => ({ t, w: /[\p{L}\p{N}]/u.test(t) }));
}

// Sắp lại mốc giờ: đúng thứ tự, không chồng nhau, câu nào cũng có độ dài.
export function tidy(lines) {
  const a = lines.filter(l => l.t && Number.isFinite(l.s)).sort((x, y) => x.s - y.s);
  a.forEach((l, i) => {
    const nx = a[i + 1]?.s ?? Infinity;
    if (!(l.e > l.s)) l.e = l.s + Math.max(1.2, l.t.length / 14);
    if (l.e > nx && nx - l.s > .4) l.e = nx;
  });
  return a;
}

// Khi cắt đoạn, model có lúc trả giờ tính từ đầu đoạn, có lúc từ đầu video.
export function toAbsolute(lines, start) {
  if (!start || !lines.length) return lines;
  const mid = lines.map(l => l.s).sort((a, b) => a - b)[lines.length >> 1];
  return mid < start - 2 ? lines.map(l => ({ ...l, s: l.s + start, e: l.e + start })) : lines;
}

const TIME = String.raw`(?:\d+:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?`;
export function parseSubs(raw) {
  const out = []; let cur = null;
  for (let line of raw.replace(/\r/g, '').split('\n')) {
    line = line.replace(/<[^>]+>/g, '').trim();
    const range = line.match(new RegExp(`^(${TIME})\\s*-->\\s*(${TIME})`));
    const one = line.match(new RegExp(`^\\[?(${TIME})\\]?\\s*(.*)$`));
    if (range) { cur = { s: seconds(range[1]), e: seconds(range[2]), t: '' }; out.push(cur); }
    else if (one) { cur = { s: seconds(one[1]), e: NaN, t: one[2] }; out.push(cur); }
    else if (cur && line && !/^\d+$/.test(line)) cur.t += (cur.t ? ' ' : '') + line;
  }
  out.forEach((l, i) => { if (!Number.isFinite(l.e)) l.e = out[i + 1]?.s ?? l.s + 4; });
  return tidy(out);
}
