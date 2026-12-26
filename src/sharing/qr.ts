/** Small standards-compliant QR encoder for short invite codes (QR version 1, ECC-L). */
export function drawInviteQr(canvas: HTMLCanvasElement, value: string): boolean {
  const bytes = new TextEncoder().encode(value);
  if (!bytes.length || bytes.length > 17) return false;
  const bits: number[] = [];
  const append = (number: number, width: number) => { for (let bit = width - 1; bit >= 0; bit--) bits.push((number >>> bit) & 1); };
  append(0b0100, 4); append(bytes.length, 8);
  for (const byte of bytes) append(byte, 8);
  const capacity = 19 * 8;
  for (let i = 0; i < Math.min(4, capacity - bits.length); i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((n, bit) => (n << 1) | bit, 0));
  for (let pad = 0; data.length < 19; pad++) data.push(pad % 2 ? 0x11 : 0xec);
  const exp = (n: number) => { let x = 1; for (let i = 0; i < n; i++) { x <<= 1; if (x & 0x100) x ^= 0x11d; } return x; };
  const mul = (a: number, b: number) => { let out = 0; for (let i = 0; i < 8; i++) { if (b & 1) out ^= a; const high = a & 0x80; a = (a << 1) & 0xff; if (high) a ^= 0x1d; b >>>= 1; } return out; };
  let generator = [1];
  for (let i = 0; i < 7; i++) {
    const next = new Array<number>(generator.length + 1).fill(0);
    generator.forEach((v, j) => { next[j] ^= v; next[j + 1] ^= mul(v, exp(i)); }); generator = next;
  }
  const work = [...data, ...new Array<number>(7).fill(0)];
  for (let i = 0; i < data.length; i++) { const factor = work[i]; if (factor) generator.forEach((g, j) => { work[i + j] ^= mul(g, factor); }); }
  const stream = [...data, ...work.slice(19)];
  const size = 21;
  const matrix = Array.from({ length: size }, () => new Array<number>(size).fill(-1));
  const set = (x: number, y: number, dark: boolean) => { if (x >= 0 && y >= 0 && x < size && y < size) matrix[y][x] = dark ? 1 : 0; };
  const finder = (left: number, top: number) => {
    for (let dy = -1; dy <= 7; dy++) for (let dx = -1; dx <= 7; dx++) {
      const x = left + dx; const y = top + dy;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const inside = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
      const dark = inside && (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
      set(x, y, dark);
    }
  };
  finder(0, 0); finder(14, 0); finder(0, 14);
  for (let i = 8; i < 13; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
  let bitIndex = 0; let upward = true;
  for (let right = 20; right >= 1; right -= 2) {
    if (right === 6) right--;
    for (let step = 0; step < size; step++) {
      const y = upward ? size - 1 - step : step;
      for (let col = 0; col < 2; col++) {
        const x = right - col;
        if (matrix[y][x] !== -1) continue;
        const raw = bitIndex < stream.length * 8 ? (stream[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1 : 0;
        bitIndex++; set(x, y, (raw ^ ((x + y) % 2 === 0 ? 1 : 0)) === 1);
      }
    }
    upward = !upward;
  }
  let format = 0b01000;
  let rem = format << 10;
  for (let i = 14; i >= 10; i--) if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  format = ((format << 10) | rem) ^ 0x5412;
  for (let i = 0; i < 15; i++) {
    const dark = ((format >>> i) & 1) !== 0;
    if (i < 6) set(8, i, dark); else if (i < 8) set(8, i + 1, dark); else set(8, 14 - i, dark);
    if (i < 8) set(20 - i, 8, dark); else if (i < 9) set(15 + (i - 8), 8, dark); else set(14 - i, 8, dark);
  }
  set(8, 13, true);
  const quiet = 4; const scale = 8; canvas.width = (size + quiet * 2) * scale; canvas.height = canvas.width;
  const ctx = canvas.getContext("2d"); if (!ctx) return false;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = "#111";
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (matrix[y][x] === 1) ctx.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
  return true;
}
