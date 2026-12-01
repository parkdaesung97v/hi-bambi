// ============================================================
// make-placeholder-images.js — 임시 캐릭터 PNG(idle.png, talk.png)를 만드는 도구
// 사용법:  npm run make-images
// 진짜 그림이 생기면 이 파일은 안 써도 돼요. (assets/character/ 에 같은 이름으로 덮어쓰기만 하면 돼요)
// ============================================================

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 256;
const OUT_DIR = path.join(__dirname, '..', 'assets', 'character');

// ----- PNG 파일 형식으로 저장하는 도우미 (외부 라이브러리 없이 직접 만들어요) -----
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
function encodePng(width, height, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;  // 색 깊이
  header[9] = 6;  // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // 필터 없음
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ----- 그리기: 점 하나(x, y)가 어떤 색인지 알려주는 함수 -----
const inCircle = (x, y, cx, cy, r) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
const inEllipse = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;

function colorAt(x, y, talking) {
  // 위에 그려지는 것부터 차례대로 검사해요.
  // 눈 반짝임
  if (inCircle(x, y, 97, 110, 4) || inCircle(x, y, 169, 110, 4)) return [255, 255, 255, 255];
  // 눈
  if (inCircle(x, y, 92, 115, 13) || inCircle(x, y, 164, 115, 13)) return [58, 32, 48, 255];
  // 입
  if (talking) {
    if (inEllipse(x, y, 128, 175, 9, 8)) return [255, 122, 156, 255]; // 혀
    if (inEllipse(x, y, 128, 165, 17, 21)) return [122, 32, 64, 255]; // 벌린 입
  } else {
    const d2 = (x - 128) ** 2 + (y - 148) ** 2; // 웃는 입 (아래쪽 반원 테두리)
    if (y >= 156 && d2 >= 28 * 28 && d2 <= 34 * 34) return [122, 32, 64, 255];
  }
  // 볼터치
  if (inEllipse(x, y, 66, 152, 18, 11) || inEllipse(x, y, 190, 152, 18, 11)) return [255, 111, 159, 255];
  // 얼굴 (테두리 + 안쪽)
  if (inCircle(x, y, 128, 132, 104)) return [255, 158, 196, 255];
  if (inCircle(x, y, 128, 132, 110)) return [217, 85, 138, 255];
  return [0, 0, 0, 0]; // 투명
}

function draw(talking) {
  const rgba = Buffer.alloc(SIZE * SIZE * 4);
  const N = 4; // 한 픽셀을 4x4로 쪼개서 평균 → 가장자리가 부드러워져요
  for (let py = 0; py < SIZE; py++) {
    for (let px = 0; px < SIZE; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < N; sy++) {
        for (let sx = 0; sx < N; sx++) {
          const c = colorAt(px + (sx + 0.5) / N, py + (sy + 0.5) / N, talking);
          r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; a += c[3];
        }
      }
      const i = (py * SIZE + px) * 4;
      if (a > 0) {
        rgba[i] = Math.round(r / a);
        rgba[i + 1] = Math.round(g / a);
        rgba[i + 2] = Math.round(b / a);
        rgba[i + 3] = Math.round(a / (N * N));
      }
    }
  }
  return encodePng(SIZE, SIZE, rgba);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'idle.png'), draw(false));
fs.writeFileSync(path.join(OUT_DIR, 'talk.png'), draw(true));
console.log('임시 캐릭터 이미지를 만들었어요:', OUT_DIR);
