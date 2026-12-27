import { MAX_SECONDS, SAMPLE_RATE } from '@/lib/data/birdnet';

/** 解码任意音频为 48 kHz 单声道 PCM，并截取前 MAX_SECONDS 秒 */
export async function decodeToPcm(blob: Blob): Promise<Float32Array> {
  const buf = await blob.arrayBuffer();
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(buf);
    const duration = Math.min(decoded.duration, MAX_SECONDS);
    const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(duration * SAMPLE_RATE)), SAMPLE_RATE);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0, 0, duration);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0).slice();
  } finally {
    void ctx.close();
  }
}

/** 原地基 2 FFT，返回幅度谱（前 n/2 个频点） */
function magnitudes(re: Float32Array): Float32Array {
  const n = re.length;
  const im = new Float32Array(n);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
  const out = new Float32Array(n / 2);
  for (let i = 0; i < n / 2; i++) out[i] = Math.hypot(re[i], im[i]);
  return out;
}

/**
 * 计算声谱图：columns 列 × bins 行（0–12 kHz），值已归一化到 0–1（对数刻度）。
 */
export function spectrogram(pcm: Float32Array, columns = 480, bins = 128): Float32Array[] {
  const N = 1024;
  const maxBin = Math.floor((12000 / (SAMPLE_RATE / 2)) * (N / 2));
  const hann = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  const hop = Math.max(1, Math.floor((pcm.length - N) / columns));
  const cols: Float32Array[] = [];
  let peak = -Infinity, floor = Infinity;
  for (let c = 0; c < columns; c++) {
    const start = c * hop;
    const frame = new Float32Array(N);
    for (let i = 0; i < N && start + i < pcm.length; i++) frame[i] = pcm[start + i] * hann[i];
    const mag = magnitudes(frame);
    const col = new Float32Array(bins);
    for (let b = 0; b < bins; b++) {
      const lo = Math.floor((b / bins) * maxBin), hi = Math.max(lo + 1, Math.floor(((b + 1) / bins) * maxBin));
      let s = 0;
      for (let k = lo; k < hi; k++) s = Math.max(s, mag[k]);
      const db = 20 * Math.log10(s + 1e-6);
      col[b] = db;
      if (db > peak) peak = db;
      if (db < floor) floor = db;
    }
    cols.push(col);
  }
  const lo = Math.max(floor, peak - 70);
  for (const col of cols) for (let b = 0; b < bins; b++) col[b] = Math.min(1, Math.max(0, (col[b] - lo) / (peak - lo || 1)));
  return cols;
}
