// ============================================================
// make-build-files.js — 설치 파일을 만들기 전에 필요한 파일 두 개를 build 폴더에 만들어요.
//   1) build/icon.ico            : 아이콘 (트레이의 분홍 동그라미를 크게 그린 것)
//   2) build/default-config.json : 설치된 프로그램이 처음 켤 때 가져갈 기본 설정
//                                  (config.json 에서 이름은 빼고 가져와요. 방 비밀번호가 들어 있어요!)
// "npm run dist" 를 하면 자동으로 먼저 실행돼요. 두 파일 모두 git 에는 올리지 않아요.
// ============================================================

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { SEED_KEYS } = require('../config-store');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'build');

// ----- PNG 만들기 (외부 라이브러리 없이) -----
const crcTable = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(size, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // 색 깊이
  header[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ----- 분홍 동그라미 그리기 (main.js 의 트레이 아이콘과 같은 색·모양) -----
function drawCircle(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const c = size / 2;
  const radius = size * 0.45;       // 트레이: 16칸 중 반지름 7.2
  const inner = radius * (6 / 7.2); // 바깥 테두리는 살짝 진하게
  const N = 4;                      // 한 점을 4x4로 쪼개서 평균 → 가장자리가 부드러워져요
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, hit = 0;
      for (let sy = 0; sy < N; sy++) {
        for (let sx = 0; sx < N; sx++) {
          const d = Math.hypot(x + (sx + 0.5) / N - c, y + (sy + 0.5) / N - c);
          if (d > radius) continue;
          const shade = d > inner ? 0.8 : 1;
          r += 0xff * shade; g += 0x9e * shade; b += 0xc4 * shade; hit++;
        }
      }
      if (!hit) continue;
      const i = (y * size + x) * 4;
      rgba[i] = Math.round(r / hit);
      rgba[i + 1] = Math.round(g / hit);
      rgba[i + 2] = Math.round(b / hit);
      rgba[i + 3] = Math.round((255 * hit) / (N * N));
    }
  }
  return encodePng(size, rgba);
}

// ----- 여러 크기의 PNG 를 .ico 파일 하나로 묶기 -----
function makeIco(sizes) {
  const images = sizes.map(drawCircle);
  const head = Buffer.alloc(6);
  head.writeUInt16LE(1, 2);            // 종류: 아이콘
  head.writeUInt16LE(sizes.length, 4); // 그림 개수
  let offset = 6 + 16 * sizes.length;
  const entries = sizes.map((size, i) => {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size;     // 256은 0으로 적는 게 규칙이에요
    e[1] = size >= 256 ? 0 : size;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);            // 점 하나당 32비트
    e.writeUInt32LE(images[i].length, 8);
    e.writeUInt32LE(offset, 12);
    offset += images[i].length;
    return e;
  });
  return Buffer.concat([head, ...entries, ...images]);
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'icon.ico'), makeIco([16, 24, 32, 48, 64, 128, 256]));

const source = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8').replace(/^﻿/, ''));
const seed = {};
for (const key of SEED_KEYS) if (source[key] !== undefined) seed[key] = source[key];
if (!seed.serverUrl || !seed.roomKey) {
  console.error('config.json 에 serverUrl 과 roomKey 가 있어야 설치 파일을 만들 수 있어요.');
  process.exit(1);
}
fs.writeFileSync(path.join(OUT, 'default-config.json'), JSON.stringify(seed, null, 2) + '\n', 'utf8');
console.log('build/icon.ico, build/default-config.json 을 만들었어요. 가져온 항목:', Object.keys(seed).join(', '));
