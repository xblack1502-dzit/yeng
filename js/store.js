// Lưu trên máy: cài đặt và bài học. Mỗi video một ngăn riêng.
const P = 'yeng:';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(P + k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; } };

export const DEFAULT_MODEL = 'gemini-3.8-flash';
export const settings = {
  get: () => ({ key: '', model: DEFAULT_MODEL, vi: true, py: true, ...read('settings', {}) }),
  set: patch => write('settings', { ...settings.get(), ...patch }),
};
export const lessons = {
  all: () => read('index', []).map(id => read('l:' + id, null)).filter(Boolean),
  get: id => read('l:' + id, null),
  save(l) {
    const ok = write('l:' + l.id, l);
    return write('index', [l.id, ...read('index', []).filter(x => x !== l.id)]) && ok;
  },
  remove(id) {
    write('index', read('index', []).filter(x => x !== id));
    try { localStorage.removeItem(P + 'l:' + id); } catch {}
  },
};
export const dict = {
  get: k => read('dict', {})[k],
  set(k, v) {
    const e = Object.entries(read('dict', {})).slice(-400);
    write('dict', { ...Object.fromEntries(e), [k]: v });
  },
};
