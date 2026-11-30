// O ícone do app (D49): o Loop (um quadrado de tinta com dois olhos), desenhado aqui mesmo, sem
// editor de imagem. Gera pacotes/desktop/build/icon.png (512×512, fundo transparente), que o
// electron-builder converte no .ico do Windows e usa no AppImage.
//   node scripts/icone.mjs
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const LADO = 512;
const AMOSTRAS = 4; // 4×4 amostras por pixel: bordas suaves

/** Dentro de um retângulo de cantos arredondados? */
const arredondado = (x, y, x0, y0, x1, y1, r) => {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};

// As proporções do Loop da bandeja (D32): o corpo largo e baixo, os olhos altos e estreitos.
const corpo = [44, 124, 468, 388, 68];
// A borda clara por fora: some no fundo claro e destaca o ícone na barra de tarefas escura.
const borda = [28, 108, 484, 404, 84];
const olhos = [
  [160, 196, 208, 316, 24],
  [304, 196, 352, 316, 24],
];

const linhas = [];
for (let y = 0; y < LADO; y++) {
  const linha = Buffer.alloc(1 + LADO * 4);
  for (let x = 0; x < LADO; x++) {
    let tinta = 0;
    let branco = 0;
    let aro = 0;
    for (let sy = 0; sy < AMOSTRAS; sy++) {
      for (let sx = 0; sx < AMOSTRAS; sx++) {
        const px = x + (sx + 0.5) / AMOSTRAS;
        const py = y + (sy + 0.5) / AMOSTRAS;
        if (!arredondado(px, py, ...corpo)) {
          if (arredondado(px, py, ...borda)) aro++;
          continue;
        }
        if (olhos.some((o) => arredondado(px, py, ...o))) branco++;
        else tinta++;
      }
    }
    const total = AMOSTRAS * AMOSTRAS;
    const coberto = tinta + branco + aro;
    const alfa = coberto / total;
    // Tinta #141414, olhos e borda quase brancos; a cor é a média das amostras cobertas.
    const cor = coberto ? Math.round((tinta * 20 + branco * 255 + aro * 246) / coberto) : 0;
    linha.set([cor, cor, cor, Math.round(alfa * 255)], 1 + x * 4);
  }
  linhas.push(linha);
}

const crc = (() => {
  const tabela = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  return (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = tabela[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
})();
const pedaco = (tipo, dados) => {
  const t = Buffer.from(tipo, "ascii");
  const tam = Buffer.alloc(4);
  tam.writeUInt32BE(dados.length);
  const soma = Buffer.alloc(4);
  soma.writeUInt32BE(crc(Buffer.concat([t, dados])));
  return Buffer.concat([tam, t, dados, soma]);
};
const cabecalho = Buffer.alloc(13);
cabecalho.writeUInt32BE(LADO, 0);
cabecalho.writeUInt32BE(LADO, 4);
cabecalho.set([8, 6, 0, 0, 0], 8); // 8 bits, RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  pedaco("IHDR", cabecalho),
  pedaco("IDAT", deflateSync(Buffer.concat(linhas), { level: 9 })),
  pedaco("IEND", Buffer.alloc(0)),
]);
const destino = join(dirname(fileURLToPath(import.meta.url)), "..", "pacotes", "desktop", "build", "icon.png");
writeFileSync(destino, png);
console.log(`Ícone gerado: ${destino} (${LADO}×${LADO}, ${png.length} bytes).`);
