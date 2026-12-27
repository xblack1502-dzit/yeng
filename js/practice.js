// Vòng nói theo: phát câu mẫu, tự ghi âm, chấm; chưa đúng thì lặp lại, đúng thì sang câu kế.
import { openMic, chime } from './recorder.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const tone = n => n >= 85 ? 'g' : n >= 60 ? 'm' : 'b';
// Đạt: tổng từ 80, và không từ nào đáng kể bị sai (bỏ qua từ rất ngắn như a, to, the).
export const passed = g => g.total >= 80 && g.words.every(x => x.score >= 60 || /^[a-z]{1,3}$/i.test(x.w));

export function createPractice(app) {
  const q = s => app.root.querySelector(s), btn = a => q(`[data-a=${a}]`);
  let active = false, turn = 0, i = 0, tries = 0, quiet = 0, mic = null, opening = null, mineUrl = '';

  function show(s, text) {
    app.root.dataset.s = s; q('.pstate').textContent = text;
    q('.orb').style.setProperty('--v', 0);
    btn('main').textContent = s === 'listen' ? 'Nói xong' : 'Nghe lại';
    btn('mine').disabled = !mineUrl;
  }
  function result(g) {

    q('.ptotal').textContent = g ? g.total : ''; q('.ptotal').className = 'ptotal ' + (g ? tone(g.total) : '');
    q('.pwords').replaceChildren(...(g?.words ?? []).map(x => Object.assign(document.createElement('button'), { className: tone(x.score), textContent: x.w, onclick: () => hint(x) })));
    q('.phint').textContent = '';
    if (g) { const low = g.words.reduce((a, x) => x.score < a.score ? x : a); if (low.score < 85) hint(low); else q('.phint').textContent = g.tip; }
  }
  const hint = x => { q('.phint').textContent = `${x.w}: ${x.fix || (x.score >= 85 ? 'đọc tốt.' : 'đọc rõ hơn.')}`; };

  function stop() {
    if (!active) return;
    active = false; turn++;
    mic?.close(); mic = null; opening = null;
    app.pause(); app.root.hidden = true; app.toggled(false);
  }
  async function start(at) {
    const me = ++turn;
    if (at !== i || !active) { tries = 0; result(null); }
    i = at; quiet = 0;
    if (!active) { active = true; app.root.hidden = false; app.toggled(true); }
    mic?.cancel();
    if (mic && !mic.live()) { mic.close(); mic = opening = null; }
    const first = app.play(i); // gọi ngay trong cú chạm để iPhone cho phát
    try {
      opening ??= openMic();
      const got = await opening;
      if (!active) return got.close();
      mic = got;
    } catch (e) { if (active) { stop(); app.fail('Chưa ghi âm được', e.message); } return; }
    if (me === turn) loop(me, first);
  }

  async function loop(me, sound) {
    const alive = () => active && me === turn;
    while (alive()) {
      const l = app.line(i);
      if (!l) { stop(); return app.fail('Hết câu', 'Đã tới cuối phần phụ đề đang có.'); }
      show('play', tries ? `Nghe lại, lần ${tries + 1}` : 'Nghe câu mẫu');
      const stall = setTimeout(() => { if (alive() && !app.isPlaying()) q('.pstate').textContent = 'Chạm vào video để phát'; }, 4000);
      const ok = await (sound ?? app.play(i)); sound = null; clearTimeout(stall);
      if (!ok || !alive()) return;
      await wait(250); if (!alive()) return;

      show('listen', 'Tới lượt mình nói');
      let take;
      try { take = await mic.record({ max: Math.max(8, (l.e - l.s) * 2.5 + 4), onLevel: v => q('.orb').style.setProperty('--v', v) }); }
      catch { if (alive()) { stop(); app.fail('Chưa ghi âm được', 'Mic bị ngắt. Bấm Nói theo để thử lại.'); } return; }
      if (!take || !alive()) return;
      if (take.silent) {
        if (++quiet >= 3) { stop(); return app.fail('Chưa nghe thấy tiếng', 'Kiểm tra mic rồi bấm Nói theo để tiếp tục.'); }
        show('fail', 'Chưa nghe thấy tiếng'); await wait(1200); continue;
      }
      quiet = 0; URL.revokeObjectURL(mineUrl); mineUrl = take.url;

      show('grade', 'Đang chấm');
      let g;
      try { g = await app.check(take, l); }
      catch (e) { if (alive()) { stop(); app.fail('Chưa chấm được', e.message); } return; }
      if (!alive()) return;
      result(g); app.scored(i, g.total);
      if (g.heard && passed(g)) {
        chime(); show('pass', 'Đúng rồi, sang câu tiếp theo'); await wait(2000); if (!alive()) return;
        i++; tries = 0; result(null);
      } else {
        tries++; show('fail', g.heard ? 'Chưa đúng, nghe lại nhé' : 'Chưa nghe rõ, nói lại nhé'); await wait(2600);
      }
    }
  }

  btn('main').onclick = () => app.root.dataset.s === 'listen' ? mic?.finish() : start(i);
  btn('skip').onclick = () => app.line(i + 1) ? start(i + 1) : stop();
  btn('stop').onclick = stop;
  btn('mine').onclick = async () => {
    if (!mineUrl) return;
    const me = ++turn; mic?.cancel(); app.pause(); show('play', 'Giọng của mình');
    await app.playMine(mineUrl);
    if (active && me === turn) start(i);
  };
  return { start, stop, on: () => active };
}
