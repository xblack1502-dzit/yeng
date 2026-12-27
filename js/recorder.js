// Mic mở một lần cho cả lượt luyện, tự biết khi nào người nói dứt câu.
// Tiếng được đổi sang WAV 16 kHz mono để Gemini đọc được trên mọi máy.
let ctx;
const session = type => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch {} };

export async function openMic() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Trình duyệt này không ghi âm được. Mở app từ địa chỉ https.');
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  ctx.resume();
  session('play-and-record');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); }
  catch { session('auto'); throw new Error('Chưa được phép dùng mic. Cho phép Yểng dùng mic trong cài đặt của trình duyệt.'); }
  const eye = ctx.createAnalyser(); eye.fftSize = 1024;
  const src = ctx.createMediaStreamSource(stream); src.connect(eye);
  const wave = new Float32Array(eye.fftSize);
  const level = () => { eye.getFloatTimeDomainData(wave); return Math.sqrt(wave.reduce((a, v) => a + v * v, 0) / wave.length); };
  let end = null;
  return {
    live: () => stream.getTracks().every(t => t.readyState === 'live'),
    finish: () => end?.('done'),
    cancel: () => end?.('cancel'),
    close() { end?.('cancel'); src.disconnect(); stream.getTracks().forEach(t => t.stop()); session('auto'); },
    // max: giây dài nhất; trả null khi bị hủy
    async record({ max, onLevel }) {
      const mr = new MediaRecorder(stream), bits = [], t0 = performance.now();
      mr.ondataavailable = e => e.data.size && bits.push(e.data);
      const closed = new Promise(r => mr.onstop = r);
      let floor = 1, voice = 0, last = 0;
      mr.start();
      const why = await new Promise(ok => {
        end = ok;
        const id = setInterval(() => {
          const v = level(), t = (performance.now() - t0) / 1000;
          floor = Math.min(floor, Math.max(v, .001));
          const loud = v > Math.min(.05, Math.max(.01, floor * 3));
          if (loud) { voice += .05; last = t; }
          onLevel?.(Math.min(1, v * 9));
          if (voice > .25 && t - last > 1.2) end('done');
          else if (voice <= .25 && t > 7) end('quiet');
          else if (t > max) end('done');
        }, 50);
        const go = end; end = w => { clearInterval(id); end = null; go(w); };
      });
      if (mr.state !== 'inactive') mr.stop();
      await closed;
      if (why === 'cancel') return null;
      const buf = await ctx.decodeAudioData(await new Blob(bits, { type: mr.mimeType }).arrayBuffer());
      const pcm = downsample(buf.getChannelData(0), buf.sampleRate, 16000), wav = toWav(pcm, 16000);
      return { url: URL.createObjectURL(wav), base64: await b64(wav), silent: why === 'quiet' || voice < .1 || pcm.length < 4800 };
    },
  };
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
