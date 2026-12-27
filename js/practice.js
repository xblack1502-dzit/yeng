// Vòng nói theo: phát câu mẫu, tự ghi âm, chấm; chưa đúng thì lặp lại, đúng thì sang câu kế.
import { prime, record, finish, cancel, chime } from './recorder.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const tone = n => n >= 85 ? 'g' : n >= 60 ? 'm' : 'b';
// Đạt: tổng từ 80, và không từ nào đáng kể bị sai (bỏ qua từ rất ngắn như a, to, the).
export const passed = g => g.total >= 80 && g.words.every(x => x.score >= 60 || /^[a-z]{1,3}$/i.test(x.w));

export function createPractice(app) {
  const q = s => app.root.querySelector(s), btn = a => q(`[data-a=${a}]`);
  let active = false, turn = 0, i = 0, tries = 0, quiet = 0, allowed = false, mineUrl = '';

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
    cancel();
    app.pause(); app.root.hidden = true; app.toggled(false);
  }
  async function start(at) {
    const me = ++turn;
    if (at !== i || !active) { tries = 0; result(null); }
    i = at; quiet = 0;
    if (!active) { active = true; app.root.hidden = false; app.toggled(true); }
    cancel();
    const first = app.play(i); // gọi ngay trong cú chạm để iPhone cho phát
    if (!allowed) {
      try { await prime(); allowed = true; }
      catch (e) { if (active) { stop(); app.fail('Chưa ghi âm được', e.message); } return; }
      if (active && me === turn && !app.isPlaying()) app.kick(); // xin quyền mic có thể làm video dừng
    }
    if (active && me === turn) loop(me, first);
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
      try { take = await record({ max: Math.max(10, (l.e - l.s) * 2.5 + 5), onLevel: v => { if (alive()) q('.orb').style.setProperty('--v', v); }, onDeaf: () => { if (alive()) q('.pstate').textContent = 'Nói đi, xong thì bấm Nói xong'; } }); }
      catch (e) { if (alive()) { stop(); app.fail('Chưa ghi âm được', e.message); } return; }
      if (!take || !alive()) return;
      if (take.silent) {
        if (++quiet >= 2) { stop(); return app.fail(take.dead ? 'Mic không có tín hiệu' : 'Tiếng quá nhỏ', `App đang dùng: ${take.label}. ${take.dead ? 'Có thể mic đang bị tắt, hoặc máy đang chọn nhầm mic khác như tai nghe.' : 'Nói gần máy hơn rồi bấm Nói theo để tiếp tục.'}`); }
        show('fail', take.dead ? 'Mic chưa có tín hiệu, thử lại' : 'Tiếng nhỏ quá, nói to hơn nhé'); await wait(1200); continue;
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

  btn('main').onclick = () => app.root.dataset.s === 'listen' ? finish() : start(i);
  btn('skip').onclick = () => app.line(i + 1) ? start(i + 1) : stop();
  btn('stop').onclick = stop;
  btn('mine').onclick = async () => {
    if (!mineUrl) return;
    const me = ++turn; cancel(); app.pause(); show('play', 'Giọng của mình');
    await app.playMine(mineUrl);
    if (active && me === turn) start(i);
  };
  return { start, stop, on: () => active };
}
