// Mic chỉ mở khi tới lượt nói (video đã dừng), vì iPhone, iPad và Safari hay ngắt mic khi có tiếng khác đang phát.
// Tiếng được đổi sang WAV 16 kHz mono để Gemini đọc được trên mọi máy.
let ctx, end = null;
const wait = ms => new Promise(r => setTimeout(r, ms));
const session = type => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch {} };
const newCtx = () => new (window.AudioContext || window.webkitAudioContext)();
export class MicError extends Error {}

async function grab() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new MicError('Trình duyệt này không ghi âm được. Mở app từ địa chỉ https.');
  session('play-and-record');
  try { return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch (e) {
    session('auto');
    throw new MicError(e.name === 'NotFoundError' ? 'Máy này không thấy mic nào.' : e.name === 'NotReadableError' ? 'Mic đang bị app khác dùng. Tắt app đó rồi thử lại.'
      : 'Chưa được phép dùng mic. Cho phép Yểng dùng mic trong cài đặt của trình duyệt.');
  }
}
const release = stream => { stream.getTracks().forEach(t => t.stop()); session('auto'); };

// Gọi trong cú chạm đầu tiên: xin quyền rồi trả mic ngay.
export async function prime() { ctx ??= newCtx(); ctx.resume().catch(() => {}); release(await grab()); }
export const finish = () => end?.('done');
export const cancel = () => end?.('cancel');

async function awake() {
  ctx ??= newCtx();
  if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), wait(600)]);
  if (ctx.state !== 'running') { ctx.close().catch(() => {}); ctx = newCtx(); await Promise.race([ctx.resume().catch(() => {}), wait(600)]); }
}

// Trả null nếu bị hủy. onDeaf: không đo được âm lượng, người nói phải tự bấm Nói xong.
export async function record({ max, onLevel, onDeaf }) {
  let dropped = false; end = () => { dropped = true; };
  const stream = await grab(), track = stream.getAudioTracks()[0];
  try {
    for (let k = 0; track.muted && k < 15; k++) await wait(100);
    await awake();
    if (dropped) return null;
    const eye = ctx.createAnalyser(), mute = ctx.createGain(), src = ctx.createMediaStreamSource(stream);
    eye.fftSize = 1024; mute.gain.value = 0; src.connect(eye).connect(mute).connect(ctx.destination); // Safari chỉ đo khi có nối ra loa
    const wave = new Float32Array(eye.fftSize), mr = new MediaRecorder(stream), bits = [], t0 = performance.now();
    mr.ondataavailable = e => e.data.size && bits.push(e.data);
    const closed = new Promise(r => mr.onstop = r);
    let floor = 1, voice = 0, last = 0, alive = false, told = false;
    mr.start();
    const why = await new Promise(ok => {
      const id = setInterval(() => {
        eye.getFloatTimeDomainData(wave);
        const v = Math.sqrt(wave.reduce((a, x) => a + x * x, 0) / wave.length), t = (performance.now() - t0) / 1000;
        if (v > 0) { alive = true; floor = Math.min(floor, Math.max(v, .0005)); }
        if (v > Math.min(.03, Math.max(.003, floor * 2.5))) { voice += .05; last = t; }
        onLevel?.(Math.min(1, Math.sqrt(v) * 2.5));
        if (!alive && t > 1.2 && !told) { told = true; onDeaf?.(); }
        if (voice > .25 && t - last > 1.3) end('done');
        else if (alive && voice <= .25 && t > 10) end('done');
        else if (t > (alive ? max : max + 4)) end('done');
      }, 50);
      end = w => { clearInterval(id); end = null; ok(w); };
    });
    if (mr.state !== 'inactive') mr.stop();
    await closed; src.disconnect();
    if (why === 'cancel') return null;
    const label = track.label || 'mic của máy';
    let buf;
    try { buf = await ctx.decodeAudioData(await new Blob(bits, { type: mr.mimeType }).arrayBuffer()); }
    catch { return { silent: true, dead: true, label }; }
    // Quyết định có tiếng hay không dựa trên bản ghi thật, không dựa vào máy đo.
    const pcm = downsample(buf.getChannelData(0), buf.sampleRate, 16000), peak = pcm.reduce((a, x) => Math.max(a, Math.abs(x)), 0);
    if (peak < .004 || pcm.length < 4800) return { silent: true, dead: peak < .0003, label };
    const gain = Math.min(20, .8 / peak), wav = toWav(pcm.map(x => x * gain), 16000);
    return { url: URL.createObjectURL(wav), base64: await b64(wav), silent: false, label };
  } finally { end = null; release(stream); }
}
export function chime() {
  if (!ctx) return;
  [660, 880].forEach((f, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * .13;
    o.frequency.value = f; g.gain.setValueAtTime(.12, t); g.gain.exponentialRampToValueAtTime(.001, t + .25);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + .26);
  });
}
export function downsample(x, from, to) {
  if (from <= to) return x;
  const k = from / to, out = new Float32Array(Math.floor(x.length / k));
  for (let i = 0; i < out.length; i++) {
    const a = Math.floor(i * k), b = Math.min(x.length, Math.floor((i + 1) * k));
    let s = 0; for (let j = a; j < b; j++) s += x[j];
    out[i] = s / (b - a);
  }
  return out;
}
export function toWav(pcm, rate) {
  const v = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const txt = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  txt(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); txt(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  txt(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  pcm.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return new Blob([v], { type: 'audio/wav' });
}
const b64 = blob => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(blob); });
