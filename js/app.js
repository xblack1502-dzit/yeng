import { settings, lessons, DEFAULT_MODEL } from './store.js';
import { videoId, clock, tokens, parseSubs } from './text.js';
import { transcribe, translate, lookup, grade } from './gemini.js';
import { catalog } from './catalog.js';
import { mount } from './player.js';
import { receive, share, readKey, remember, recall } from './share.js';
import { createPractice } from './practice.js';

const $ = id => document.getElementById(id);
const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const CHUNK = 240, RATES = [1, .75, .5, 1.25];
let L = null, player = null, playing = false, cur = -1, stopAt = null, loop = false, rate = 0, busy = false, failed = false, duration = 0, session = 0, heardOut = null;
const mine = new Audio();

/* ---------- Danh sách ---------- */
function drawLibrary() {
  const all = lessons.all();
  $('library').replaceChildren(...all.map(l => h('div', { className: 'item' },
    h('button', { className: 'open', onclick: () => openLesson(l) },
      h('img', { src: `https://i.ytimg.com/vi/${l.id}/mqdefault.jpg`, alt: '', loading: 'lazy' }),
      h('span', {}, h('b', { textContent: l.title || 'Video YouTube' }), h('small', { textContent: summary(l) }))),
    h('button', { className: 'del', ariaLabel: 'Xóa ' + (l.title || 'video'), textContent: 'Xóa', onclick: e => {
      const b = e.currentTarget;
      if (b.dataset.sure) { lessons.remove(l.id); drawLibrary(); }
      else { b.dataset.sure = 1; b.textContent = 'Chắc?'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Xóa'; }, 3000); }
    } }))));
  drawCatalog();
  if (!all.length) $('library').append(h('ol', { className: 'steps' },
    ...['Mở Cài đặt ở góc trên, dán khóa Gemini miễn phí (chỉ làm một lần).', 'Chọn một bài bên dưới, hoặc dán link YouTube công khai.', 'Chạm vào câu để nghe, bấm Nói theo để ghi âm và xem điểm.'].map(t => h('li', { textContent: t }))));
}
function drawCatalog() {
  const lang = document.querySelector('input[name=lang]:checked').value, have = new Set(lessons.all().map(l => l.id));
  const list = catalog[lang].filter(v => !have.has(v.id));
  $('suggest').hidden = !list.length;
  $('catalog').replaceChildren(...list.map(v => h('div', { className: 'item' }, h('button', { className: 'open', onclick: () => openLesson({ id: v.id, lang, title: v.title, name: v.title, lines: [], next: 0, done: false, nudge: 0 }) },
    h('img', { src: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, alt: '', loading: 'lazy' }),
    h('span', {}, h('b', { textContent: v.title }), h('small', { textContent: `${v.who}, ${v.min} phút, ${v.views} lượt xem` }))))));
}
document.querySelectorAll('input[name=lang]').forEach(r => r.onchange = drawCatalog);
const summary = l => { const n = l.lines.filter(x => x.best != null).length; return `${l.lang === 'zh' ? 'Tiếng Trung' : 'Tiếng Anh'}, đã nói ${n}/${l.lines.length} câu`; };

$('addForm').onsubmit = e => {
  e.preventDefault();
  const id = videoId($('url').value);
  $('addMsg').textContent = id ? '' : 'Link này chưa phải link video YouTube. Dán lại link dạng youtube.com hoặc youtu.be.';
  if (!id) return;
  const lang = new FormData(e.target).get('lang'), old = lessons.get(id);
  $('url').value = '';
  openLesson(old && old.lang === lang ? old : { id, lang, title: '', lines: [], next: 0, done: false, nudge: 0 });
};

/* ---------- Bài học ---------- */
const save = () => { if (!lessons.save(L)) say('Bộ nhớ trình duyệt đã đầy. Xóa bớt video cũ để lưu tiếp.'); };
async function openLesson(l) {
  const me = ++session;
  L = l; cur = -1; stopAt = null; busy = failed = playing = false; duration = 0; player = null;
  $('home').hidden = true; $('lesson').hidden = false; scrollTo(0, 0);
  $('lessonTitle').textContent = l.title || 'Đang mở video';
  $('videoMsg').textContent = ''; $('tPy').hidden = l.lang !== 'zh';
  save(); drawLines(); say('Đang mở video', { busy: true });
  try {
    await mount(l.id, {
      onReady: p => {
        if (me !== session) return;
        player = p; duration = p.getDuration() || 0; rate = 0; $('tRate').textContent = '1×';
        L.title = L.name || p.getVideoData?.().title || L.title; $('lessonTitle').textContent = L.title || 'Video YouTube';
        save(); say('');
        if (!L.lines.length) more(); else offerMore();
      },
      onState: on => { if (me === session) { playing = on; $('playIcon').setAttribute('d', on ? 'M8 5v14M16 5v14' : 'M8 5l11 7-11 7z'); if (on) mine.pause(); } },
      onError: m => { if (me === session) { $('videoMsg').textContent = m; say(''); } },
    });
  } catch (e) { if (me === session) { $('videoMsg').textContent = e.message; say(''); } }
}
$('back').onclick = () => {
  session++; practice.stop(); mine.pause(); try { player?.destroy(); } catch {} player = null; L = null;
  $('lesson').hidden = true; $('home').hidden = false; drawLibrary();
};

function say(text, { busy: b, action, label } = {}) {
  $('status').replaceChildren(...(text ? [h('p', { textContent: text, className: b ? 'busy' : '' })] : []),
    ...(action ? [h('button', { className: 'primary', textContent: label, onclick: action })] : []));
}
const offerMore = () => L.done ? say('') : say('', { action: () => more(), label: 'Lấy phụ đề đoạn tiếp theo' });

async function more() {
  if (busy || L.done) return;
  const me = session, l = L;
  busy = true; failed = false;
  duration ||= player?.getDuration() || 0;
  const from = l.next, end = duration || from + CHUNK, to = Math.min(from + CHUNK, Math.ceil(end)), last = duration > 0 && to >= duration - 1;
  say(`Gemini đang chép và dịch đoạn ${clock(from)} đến ${clock(to)}. Thường mất khoảng 10 giây.`, { busy: true });
  try {
    const r = await transcribe(l.id, l.lang, from, to, last);
    const lastS = l.lines.at(-1)?.s ?? -1;
    l.lines.push(...r.lines.filter(x => x.s > lastS + .3));
    l.next = Math.max(r.next, from + 1); l.done = last && l.next >= to;
    lessons.save(l);
    if (me !== session) return;
    drawLines();
    if (!l.lines.length) say('Đoạn này không nghe thấy lời nói.', l.done ? {} : { action: () => more(), label: 'Thử đoạn tiếp theo' });
    else offerMore();
  } catch (e) {
    if (me !== session) return;
    failed = true;
    say(e.message, e.code === 'key' ? { action: openSettings, label: 'Mở Cài đặt' } : { action: () => more(), label: 'Thử lại' });
  } finally { if (me === session) busy = false; }
}

function drawLines() {
  const s = settings.get();
  $('lines').className = (s.vi ? '' : 'noVi ') + (s.py ? '' : 'noPy');
  $('tVi').ariaPressed = s.vi; $('tPy').ariaPressed = s.py;
  $('lines').replaceChildren(...L.lines.map((l, i) => {
    const src = h('div', { className: 'src', lang: L.lang });
    tokens(l.t, L.lang).forEach(k => src.append(k.w ? h('span', { className: 'w', textContent: k.t, onclick: e => { e.stopPropagation(); wordSheet(k.t, l.t); } }) : k.t));
    return h('div', { className: 'ln', tabIndex: 0, onclick: () => pick(i), onkeydown: e => { if (e.key === 'Enter') pick(i); } },
      h('time', { textContent: clock(l.s) }),
      h('div', {}, src, l.py ? h('div', { className: 'py', textContent: l.py }) : null, h('div', { className: 'vi', textContent: l.vi || '' }),
        h('div', { className: 'best', textContent: l.best != null ? `Cao nhất ${l.best} điểm` : '' })));
  }));
  mark(cur, false);
}
function mark(i, scroll = true) {
  document.querySelector('.ln.on')?.classList.remove('on');
  cur = i; const el = $('lines').children[i];
  el?.classList.add('on');
  if (scroll) el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
const at = l => l.s + (L.nudge || 0), till = l => l.e + (L.nudge || 0);
function go(i, only = loop) {
  const l = L.lines[i]; if (!l || !player) return;
  heardOut?.(false); heardOut = null;
  mine.pause(); mark(i);
  stopAt = only ? till(l) + .2 : null;
  player.seekTo(Math.max(0, at(l) - .15), true); player.playVideo();
}
const pick = i => practice.on() ? practice.start(i) : go(i);
function tick() {
  if (!L || !player?.getCurrentTime || !playing) return;
  const t = player.getCurrentTime();
  if (stopAt != null) {
    if (t >= stopAt) { if (heardOut) { const ok = heardOut; heardOut = null; stopAt = null; player.pauseVideo(); return ok(true); } if (loop && !$('sheet').open) return go(cur); player.pauseVideo(); stopAt = null; return; }
  } else {
    let i = L.lines.findLastIndex(l => at(l) <= t + .1);
    if (i !== cur && i >= 0) mark(i);
    if (!busy && !failed && !L.done && L.next - t < 60 && t < L.next + 5) more();
  }
  const l = L.lines[cur], ws = $('lines').children[cur]?.querySelectorAll('.w');
  if (!l || !ws) return;
  const total = [...ws].reduce((a, w) => a + w.textContent.length + 1, 0), f = (t - at(l)) / (l.e - l.s) * total;
  let sum = 0;
  ws.forEach(w => { const a = sum; sum += w.textContent.length + 1; w.classList.toggle('lit', f >= a && f < sum); });
}
setInterval(tick, 80);

$('prev').onclick = () => go(Math.max(0, cur - 1));
$('next').onclick = () => go(Math.min(L.lines.length - 1, cur + 1));
$('play').onclick = () => { if (!player) return; if (playing) player.pauseVideo(); else if (loop && cur >= 0) go(cur); else { stopAt = null; player.playVideo(); } };
$('tLoop').onclick = e => { loop = !loop; e.currentTarget.ariaPressed = loop; stopAt = loop && L.lines[cur] ? till(L.lines[cur]) + .2 : null; };
$('tRate').onclick = e => { rate = (rate + 1) % RATES.length; player?.setPlaybackRate(RATES[rate]); e.currentTarget.textContent = String(RATES[rate]).replace('.', ',') + '×'; };
$('tVi').onclick = () => { settings.set({ vi: !settings.get().vi }); drawLines(); };
$('tPy').onclick = () => { settings.set({ py: !settings.get().py }); drawLines(); };

/* ---------- Nói theo: nghe mẫu, nói lại, lặp tới khi đúng ---------- */
const practice = createPractice({
  root: $('practice'),
  line: i => L?.lines[i],
  // Phát trọn câu i, xong thì trả true; bị câu khác chen ngang thì trả false.
  play: i => { go(i, true); return new Promise(ok => { heardOut = ok; }); },
  pause: () => { stopAt = null; player?.pauseVideo(); heardOut?.(false); heardOut = null; },
  isPlaying: () => playing,
  kick: () => player?.playVideo(),
  check: async (take, l) => {
    const lang = L.lang;
    return grade(take.base64, tokens(l.t, lang).filter(k => k.w).map(k => k.t), l.t, lang);
  },
  scored: (i, total) => {
    const l = L.lines[i]; l.best = Math.max(l.best ?? 0, total); save();
    const b = $('lines').children[i]?.querySelector('.best'); if (b) b.textContent = `Cao nhất ${l.best} điểm`;
    if (i >= L.lines.length - 3 && !busy && !failed && !L.done) more();
  },
  playMine: url => new Promise(ok => { mine.onended = mine.onpause = ok; mine.src = url; mine.play().catch(ok); }),
  toggled: on => { document.querySelector('.dock').hidden = on; },
  fail: (t, m) => note(t, m),
});
$('mic').onclick = () => { if (player && L?.lines.length) practice.start(Math.max(0, cur)); };
document.addEventListener('visibilitychange', () => { if (document.hidden) practice.stop(); });

/* ---------- Tấm nổi ---------- */
const show = (...k) => { $('sheetBody').replaceChildren(...k.filter(Boolean)); if (!$('sheet').open) $('sheet').showModal(); };
const closeBtn = (t = 'Đóng') => h('button', { className: 'textbtn', textContent: t, onclick: () => $('sheet').close() });
const note = (title, text) => show(h('h2', { textContent: title }), h('p', { textContent: text }), closeBtn());
let ask = 0;
async function wordSheet(w, sentence) {
  practice.stop();
  const n = ++ask, lang = L.lang;
  player?.pauseVideo(); stopAt = null;
  const speak = t => { const u = new SpeechSynthesisUtterance(t); u.lang = lang === 'zh' ? 'zh-CN' : 'en-US'; u.rate = .85; speechSynthesis.cancel(); speechSynthesis.speak(u); };
  const say1 = h('div', { className: 'row' }, h('button', { textContent: 'Nghe từ', onclick: () => speak(w) }));
  show(h('div', { className: 'head', textContent: w }), h('p', { className: 'busy', textContent: 'Đang tra' }), say1, closeBtn());
  try {
    const r = await lookup(w, sentence, lang);
    if (n !== ask || !$('sheet').open) return;
    say1.append(h('button', { textContent: 'Nghe ví dụ', onclick: () => speak(r.ex) }));
    show(h('div', { className: 'head', textContent: r.base || w }), h('p', { className: 'note', textContent: `${r.read}, ${r.pos}` }),
      h('p', {}, h('b', { textContent: r.here })), r.other ? h('p', { textContent: 'Nghĩa khác: ' + r.other }) : null,
      h('div', { className: 'detail' }, h('b', { textContent: r.ex }), h('span', { textContent: r.exVi })), say1, closeBtn());
  } catch (e) { if (n === ask && $('sheet').open) note('Chưa tra được', e.message); }
}
$('sheet').onclose = () => { ask++; mine.pause(); };
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close('cancel'); }));

/* ---------- Cài đặt và phụ đề dán tay ---------- */
function openSettings() { const s = settings.get(); $('key').value = s.key; $('model').value = s.model; $('keyMsg').hidden = true; $('settings').returnValue = ''; $('settings').showModal(); }
$('pasteKey').onclick = async () => {
  let k = '';
  try { k = readKey(await navigator.clipboard.readText()); } catch {}
  const ok = /^[\x21-\x7e]{20,200}$/.test(k) && !/^https?:/.test(k);
  if (ok) $('key').value = k;
  $('keyMsg').hidden = false; $('keyMsg').textContent = ok ? 'Đã dán. Bấm Lưu.' : 'Chưa thấy khóa trong phần vừa chép. Chép lại khóa hoặc link kèm khóa rồi thử lại.';
};
$('openSettings').onclick = openSettings;
$('settings').onclose = () => {
  if ($('settings').returnValue !== 'save') return;
  settings.set({ key: readKey($('key').value), model: $('model').value.trim() || DEFAULT_MODEL });
  remember();
  if (L && player && !L.lines.length) more(); else if (L) offerMore();
};
$('shareKey').onclick = async () => {
  const k = readKey($('key').value);
  if (!k) { $('shareMsg').textContent = 'Dán khóa trước rồi mới chia sẻ được.'; return; }
  settings.set({ key: k });
  $('shareMsg').textContent = await share() || 'Trên iPhone, giờ có thể bấm Chia sẻ của Safari rồi chọn Thêm vào MH chính, khóa sẽ đi theo.';
};
const nudgeText = () => $('nudgeOut').textContent = String((+$('nudge').value).toFixed(1)).replace('.', ',') + ' giây';
$('openPaste').onclick = () => { practice.stop(); $('nudge').value = L.nudge || 0; nudgeText(); $('srt').value = ''; $('pasteMsg').textContent = ''; $('paste').showModal(); };
$('nudge').oninput = () => { L.nudge = +$('nudge').value; nudgeText(); save(); };
$('pasteForm').onsubmit = async e => {
  const v = e.submitter?.value;
  if (v === 'redo') { if (busy) { e.preventDefault(); $('pasteMsg').textContent = 'Đang lấy phụ đề, chờ xong rồi làm lại.'; return; } Object.assign(L, { lines: [], next: 0, done: false }); cur = -1; save(); drawLines(); more(); return; }
  if (v !== 'save') return;
  e.preventDefault();
  if (busy) { $('pasteMsg').textContent = 'Đang lấy phụ đề, chờ xong rồi dán.'; return; }
  const lines = parseSubs($('srt').value);
  if (!lines.length) { $('pasteMsg').textContent = 'Không thấy mốc giờ. Mỗi câu cần có giờ, ví dụ 0:01.'; return; }
  const me = session, l = L;
  Object.assign(l, { lines, done: true }); cur = -1; save(); drawLines(); $('paste').close();
  busy = true; say('Đang dịch phụ đề', { busy: true });
  try {
    for (let i = 0; i < lines.length; i += 60) { await translate(lines.slice(i, i + 60), l.lang); lessons.save(l); if (me === session) drawLines(); }
    if (me === session) say('');
  } catch (x) { if (me === session) say(x.message); }
  finally { if (me === session) busy = false; }
};

const offered = receive();
recall();
drawLibrary();
if (offered) show(h('h2', { textContent: 'Link này kèm một khóa khác' }), h('p', { textContent: 'Máy này đã có khóa Gemini. Có thay bằng khóa trong link không?' }),
  h('button', { className: 'primary', textContent: 'Thay khóa', onclick: () => { settings.set({ key: offered }); remember(); $('sheet').close(); } }), closeBtn('Giữ khóa đang có'));
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
