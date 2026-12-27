// Ghi âm rồi đổi sang WAV 16 kHz mono để Gemini đọc được trên mọi máy.
let ctx;
export async function start(onLimit) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Trình duyệt này không ghi âm được. Mở app từ địa chỉ https.');
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { throw new Error('Chưa được phép dùng mic. Cho phép Yểng dùng mic trong cài đặt của trình duyệt.'); }
  const mr = new MediaRecorder(stream), bits = [];
  mr.ondataavailable = e => e.data.size && bits.push(e.data);
  const done = new Promise(r => mr.onstop = r);
  mr.start();
  const timer = setTimeout(onLimit, 25000);
  return async () => {
    clearTimeout(timer);
    if (mr.state !== 'inactive') mr.stop();
    await done;
    stream.getTracks().forEach(t => t.stop());
    const blob = new Blob(bits, { type: mr.mimeType });
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    const pcm = downsample(buf.getChannelData(0), buf.sampleRate, 16000);
    let peak = 0; for (const v of pcm) peak = Math.max(peak, Math.abs(v));
    const wav = toWav(pcm, 16000);
    return { url: URL.createObjectURL(wav), base64: await b64(wav), silent: peak < .015 || pcm.length < 4800 };
  };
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
