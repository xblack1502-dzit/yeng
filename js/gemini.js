// Mọi lời gọi Gemini nằm ở đây.
import { settings, dict, DEFAULT_MODEL } from './store.js';
import { seconds, tidy, toAbsolute, matched } from './text.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';
const LITE = 'gemini-3.5-flash-lite';
const NAME = { en: 'English', zh: 'Mandarin Chinese' };
const str = { type: 'STRING' }, num = { type: 'NUMBER' };
const obj = (properties, required = Object.keys(properties)) => ({ type: 'OBJECT', properties, required });
const arr = items => ({ type: 'ARRAY', items });
const wait = ms => new Promise(r => setTimeout(r, ms));

export class AppError extends Error { constructor(m, code) { super(m); this.code = code; } }

function explain(status, msg) {
  if (/api key/i.test(msg) || status === 401) return new AppError('Khóa Gemini chưa đúng. Mở Cài đặt để dán lại.', 'key');
  if (status === 429) return new AppError('Đã chạm giới hạn miễn phí của Gemini. Chờ một lát rồi thử lại.', 'quota');
  if (status === 403) return new AppError('Google từ chối. Video có thể không công khai, hoặc khóa chưa được phép dùng Gemini.', 'denied');
  if (status >= 500) return new AppError('Gemini đang quá tải. Thử lại sau ít phút.', 'busy');
  return new AppError('Gemini báo lỗi: ' + msg.slice(0, 160), 'other');
}

async function call(parts, schema, { models, extra = {}, limit = 45000 } = {}) {
  const { key, model } = settings.get();
  if (!key) throw new AppError('Cần khóa Gemini để làm bước này. Mở Cài đặt để dán khóa.', 'key');
  models ??= [model || DEFAULT_MODEL, 'gemini-flash-latest', LITE];
  if (!/^[\x21-\x7e]+$/.test(key)) throw new AppError('Khóa Gemini có ký tự lạ. Mở Cài đặt để dán lại.', 'key');
  let last;
  for (const m of new Set(models)) for (let go = 0; go < 2; go++) {
    let r, j;
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), limit); // Safari tự cắt sau 60 giây
    try {
      r = await fetch(`${BASE}${encodeURIComponent(m)}:generateContent`, {
        method: 'POST', signal: stop.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { responseMimeType: 'application/json', responseSchema: schema, ...extra },
        }),
      });
      j = await r.json();
    } catch {
      if (stop.signal.aborted) { last = new AppError('Gemini trả lời quá lâu. Bấm thử lại.', 'slow'); break; } // chuyển sang model khác
      throw new AppError('Không kết nối được tới Google. Kiểm tra mạng rồi thử lại.', 'net');
    } finally { clearTimeout(timer); }
    if (r.ok) {
      const c = j.candidates?.[0];
      const text = (c?.content?.parts ?? []).filter(p => !p.thought).map(p => p.text ?? '').join('');
      if (!text) throw new AppError('Gemini không trả kết quả cho đoạn này.', 'empty');
      try { return JSON.parse(text); } catch { throw new AppError('Kết quả bị cắt giữa chừng.', 'cut'); }
    }
    last = explain(r.status, j?.error?.message ?? String(r.status));
    if (r.status >= 500 && go === 0) { await wait(1500); continue; }
    if ([404, 429].includes(r.status) || r.status >= 500) break;
    throw last;
  }
  throw last;
}

const lineSchema = arr(obj({ s: str, e: str, t: str, vi: str, py: str }, ['s', 'e', 't', 'vi']));

// Chép lời và dịch đoạn [from, to] của video. Trả về các câu và mốc để lấy đoạn kế.
export async function transcribe(id, lang, from, to, isLast) {
  const prompt = `Transcribe the SPOKEN ${NAME[lang]} in this video clip for a learner who repeats sentence by sentence.
One entry per sentence; split sentences longer than about 12 seconds at a natural pause. Skip music and anything that is sung.
s and e: when the sentence starts and ends, as MM:SS.d (one decimal), as accurate as possible.
t: the exact words spoken, in ${lang === 'zh' ? 'Simplified Chinese characters' : 'English'}, with punctuation. Never invent words.
vi: a natural Vietnamese translation.${lang === 'zh' ? '\npy: pinyin with tone marks for t.' : ''}
If nobody speaks, return [].`;
  const ask = (a, b) => call([
    { fileData: { fileUri: 'https://www.youtube.com/watch?v=' + id },
      videoMetadata: { startOffset: a + 's', endOffset: b + 's', fps: .2 } },
    { text: prompt },
  ], lineSchema, { models: [LITE, settings.get().model], extra: { mediaResolution: 'MEDIA_RESOLUTION_LOW' } });
  let raw;
  try { raw = await ask(from, to); }
  catch (e) {
    if (e.code !== 'cut' || to - from < 60) throw e;
    to = Math.round(from + (to - from) / 2); isLast = false;
    raw = await ask(from, to);
  }
  let lines = raw.map(l => ({ s: seconds(l.s), e: seconds(l.e), t: l.t?.trim(), vi: l.vi ?? '', py: l.py ?? '' }));
  lines = tidy(toAbsolute(lines, from)).filter(l => l.s >= from - 2 && l.s < to + 2);
  let next = to;
  const tail = lines.at(-1);
  if (!isLast && lines.length > 1 && tail.e >= to - 1) { lines.pop(); next = Math.floor(tail.s); } // câu bị cắt: để đoạn sau lấy trọn
  return { lines, next };
}

export async function translate(list, lang) {
  const r = await call([{ text: `Translate each ${NAME[lang]} subtitle line into natural Vietnamese, using the surrounding lines as context.${lang === 'zh' ? ' py: pinyin with tone marks.' : ''} Return one entry per line with its i.\n${JSON.stringify(list.map((l, i) => ({ i, t: l.t })))}` }],
    arr(obj({ i: num, vi: str, py: str }, ['i', 'vi'])));
  r.forEach(x => { if (list[x.i]) { list[x.i].vi = x.vi; list[x.i].py = x.py ?? ''; } });
}

export async function lookup(word, sentence, lang) {
  const k = [lang, word.toLowerCase(), sentence].join('|'), hit = dict.get(k);
  if (hit) return hit;
  const prompt = `A Vietnamese learner tapped the ${NAME[lang]} word "${word}" in: "${sentence}".
base: dictionary form, or the whole phrasal verb or idiom if it is part of one here. read: ${lang === 'zh' ? 'pinyin with tone marks' : 'American IPA between slashes'}. pos: part of speech in Vietnamese. here: its meaning in this sentence, in short Vietnamese. other: other common meanings in Vietnamese, or "". ex: one very simple new example sentence in ${NAME[lang]} (A2 level). exVi: its Vietnamese translation.`;
  const keys = ['base', 'read', 'pos', 'here', 'other', 'ex', 'exVi'];
  const r = await call([{ text: prompt }], obj(Object.fromEntries(keys.map(k => [k, str]))), { models: [LITE, settings.get().model] });
  dict.set(k, r);
  return r;
}

// Nghe mà không biết câu mẫu, để model không "nghe" theo đáp án.
const listen = (wav, lang) => call([
  { inlineData: { mimeType: 'audio/wav', data: wav } },
  { text: `Does this recording contain human speech? If yes, set speech=true and write in heard exactly the words you hear, in ${lang === 'zh' ? 'Simplified Chinese characters' : 'English'}, mistakes included, without correcting or completing them. If it is noise, tones, humming or silence, set speech=false and heard="".` },
], obj({ speech: { type: 'BOOLEAN' }, heard: str }), { models: [LITE, settings.get().model], limit: 20000 });

export async function grade(wav, words, sentence, lang) {
  const [ear, r] = await Promise.all([listen(wav, lang), judge(wav, words, sentence, lang)]);
  const heard = ear.speech ? ear.heard.trim() : '';
  const hit = matched(words, heard, lang), by = new Map(r.words.map(x => [x.i, x]));
  const out = words.map((w, i) => {
    const x = by.get(i), raw = Math.max(0, Math.min(100, Math.round(x?.score ?? 0)));
    // Từ không có trong bản nghe độc lập thì không thể điểm cao.
    const score = !heard ? 0 : hit[i] ? raw : Math.min(raw, 50);
    return { w, said: x?.said ?? '', score, sounds: x?.sounds ?? [], fix: x?.fix || (hit[i] ? '' : 'Máy không nghe ra từ này. Nói chậm và rõ hơn.') };
  });
  return { heard, tip: r.tip, words: out, total: Math.round(out.reduce((a, x) => a + x.score, 0) / (out.length || 1)) };
}

const judge = (wav, words, sentence, lang) => call([
    { inlineData: { mimeType: 'audio/wav', data: wav } },
    { text: `You are a strict but fair ${NAME[lang]} pronunciation coach. The learner is Vietnamese and tried to say: "${sentence}".
Do not assume they said the target; judge only the sounds in the audio. Judge every target word below by its i. said: the sounds actually heard for that word, in ${lang === 'zh' ? 'pinyin with the tone number heard' : 'narrow IPA'}, errors included, "" if not said. score: 0-100 (0 = not said, under 60 = wrong or hard to understand, 60-84 = understandable with a clear error, 85+ = close to native).
sounds: the word's ${lang === 'zh' ? 'initial, final and tone' : 'phonemes in IPA'} in order, ok=false for each one mispronounced or dropped.
fix: if score is under 85, one short Vietnamese sentence on what was wrong and how to place the mouth${lang === 'zh' ? ' or shape the tone' : ''}; else "".
tip: one short Vietnamese sentence on rhythm, stress or linking for the whole sentence.
Words: ${JSON.stringify(words.map((w, i) => ({ i, w })))}` },
  ], obj({ words: arr(obj({ i: num, said: str, score: num, sounds: arr(obj({ p: str, ok: { type: 'BOOLEAN' } })), fix: str })), tip: str }), { models: [LITE, settings.get().model], limit: 25000 });
