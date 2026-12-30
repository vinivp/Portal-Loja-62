import { readFile, writeFile } from "node:fs/promises";
import { decode, encode } from "fast-png";

// A maior exibição é de 112 px. Mantém até 3x em telas de alta densidade.
// O original versionado em public/ nunca é modificado.
const path = "dist/imagem/LogoApp.png";
const original = await readFile(path);
const src = decode(original);
const ratio = Math.min(1, 336 / Math.max(src.width, src.height));
if (ratio < 1 && [3, 4].includes(src.channels) && [8, 16].includes(src.depth)) {
  const width = Math.max(1, Math.round(src.width * ratio));
  const height = Math.max(1, Math.round(src.height * ratio));
  const data = new Uint8Array(width * height * 4);
  const scale = src.depth === 16 ? 257 : 1;
  // Média das cores ponderada por alfa para manter transparentes as bordas.
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor(y * src.height / height);
    const y1 = Math.floor((y + 1) * src.height / height);
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor(x * src.width / width);
      const x1 = Math.floor((x + 1) * src.width / width);
      let r = 0, g = 0, b = 0, a = 0;
      for (let j = y0; j < y1; j++) {
        for (let i = x0; i < x1; i++) {
          const offset = (j * src.width + i) * src.channels;
          const alpha = src.channels === 4 ? src.data[offset + 3] / scale : 255;
          r += src.data[offset] * alpha;
          g += src.data[offset + 1] * alpha;
          b += src.data[offset + 2] * alpha;
          a += alpha;
        }
      }
      if (!a) continue;
      const out = (y * width + x) * 4;
      data[out] = Math.round(r / (a * scale));
      data[out + 1] = Math.round(g / (a * scale));
      data[out + 2] = Math.round(b / (a * scale));
      data[out + 3] = Math.round(a / ((y1 - y0) * (x1 - x0)));
    }
  }
  const small = encode({ width, height, data, channels: 4, depth: 8 });
  if (small.length < original.length) {
    await writeFile(path, small);
    console.log("Logo otimizada (bytes)", original.length, "->", small.length);
  }
}
