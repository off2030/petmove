// Usage: node render-postcard.cjs <private JSON path> <new private PNG path>
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../../..');
const work = path.join(root, 'work/naver-inquiries/instagram');
const renderer = path.join(work, '.renderer');
const assets = path.join(__dirname, '../assets/postcards');
const canvasModule = require.resolve('@napi-rs/canvas', { paths: [renderer, root] });
const { createCanvas, loadImage, GlobalFonts } = require(canvasModule);
const width = 1080, height = 1350, ink = '#172e40';

function check(ok, reason) {
  if (!ok) throw new Error(reason);
}

function privatePath(file, output = false) {
  const parent = fs.realpathSync(path.dirname(path.resolve(file)));
  const result = path.join(parent, path.basename(file));
  const real = output ? result : fs.realpathSync(result);
  const rel = path.relative(fs.realpathSync(work), real);
  check(!path.isAbsolute(rel) && !rel.startsWith('..'), '비공개 Instagram 작업 폴더만 사용하세요.');
  return real;
}

function registerFonts() {
  const fonts = {
    PmAlonzo: path.join(root, 'docs/brand/fonts/Alonzo-ExtraLight.otf'),
    PmGeorgia: process.env.PETMOVE_GEORGIA_ITALIC ||
      path.join(process.env.WINDIR || 'C:/Windows', 'Fonts/georgiai.ttf'),
    Pm500: path.join(renderer, 'fonts/Pretendard-500.ttf'),
    Pm700: path.join(renderer, 'fonts/Pretendard-700.ttf'),
  };
  for (const [family, file] of Object.entries(fonts)) {
    check(fs.existsSync(file) && GlobalFonts.registerFromPath(file, family),
      '글꼴 준비 필요 — ' + family + ' (two-slide-layout.md 참조)');
  }
}

function text(ctx, value, x, y, size, font, color, spacing, align = 'left', stroke = 0) {
  ctx.save();
  ctx.font = size + 'px "' + font + '"';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = align;
  ctx.letterSpacing = spacing + 'px';
  ctx.fillStyle = color;
  const length = ctx.measureText(value).width;
  if (stroke) {
    ctx.lineWidth = stroke;
    ctx.strokeStyle = color;
    ctx.strokeText(value, x, y);
  }
  ctx.fillText(value, x, y);
  ctx.restore();
  return length;
}

function rule(ctx, x1, y1, x2, y2, color, weight) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = weight;
  ctx.stroke();
}

function footer(ctx) {
  rule(ctx, 70, 1166, 1010, 1166, '#ffffff78', 1.8);
  const name = text(ctx, '펫무브', 70, 1245, 44, 'Pm700', '#fff', -1.2);
  rule(ctx, 91 + name, 1207, 91 + name, 1248, '#ffffff98', 1.8);
  const clinic = text(ctx, '로잔동물의료센터', 112 + name, 1245, 44, 'Pm700', '#fff', -1.25);
  const url = text(ctx, 'www.petmove.co.kr', 1010, 1245, 46, 'Pm700', '#fff', -0.65, 'right');
  check(940 - name - clinic - 42 - url >= 45, '병원명과 홈페이지 간격을 확인하세요.');
}

// Stable paper texture, including the original grain for both approved scenes.
function grain(ctx, seed) {
  const image = ctx.getImageData(0, 0, width, height);
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < image.data.length; i += 4) {
    const delta = (random() + random() - 1) * 8;
    for (let j = 0; j < 3; ++j) image.data[i + j] += delta;
  }
  ctx.putImageData(image, 0, 0);
}

async function main(input, output) {
  check(input && output && output.endsWith('.png'), '비공개 입력 JSON과 새 PNG 파일명을 지정하세요.');
  const config = privatePath(input);
  const target = privatePath(output, true);
  const { country, petName, lines, scene } = JSON.parse(fs.readFileSync(config, 'utf8').replace(/^\uFEFF/, ''));
  check(typeof country === 'string' && /^[A-Za-z][A-Za-z .'-]*$/.test(country), '영문 국가명을 확인하세요.');
  check(Array.isArray(lines) && lines.length === 2 && lines.every(s =>
    typeof s === 'string' && s.trim() && !/[\r\n]/.test(s)), '확인된 준비 내용 한 문장을 두 줄로 나누세요.');
  check(typeof petName === 'string' && petName.trim() && lines[0].includes(petName.trim()),
    'petName에 표지 이름을 넣고 엽서 첫 줄에 목적지와 이름을 함께 적으세요.');
  check(!/(?:접종|백신|검사)(?:도|을|를|까지)?\s*챙[기겼겨길긴]/u.test(lines.join(' ')),
    '진료 항목을 챙겼다는 표현을 빼고 실제로 도운 내용을 자연스럽게 적으세요.');
  const style = new Map([
    ['cebu', { country: 'Philippines', size: 123, color: '#243e50', seed: 3114071178 }],
    ['poland', { country: 'Poland', size: 133, color: '#214a46', seed: 1695236845 }],
  ]).get(scene);
  check(!style || style.country === country, '국가와 배경이 다릅니다.');
  check(typeof scene === 'string' && (style || scene.endsWith('.png')), '목적지에 맞는 엽서 배경이 필요합니다.');
  const source = style ? path.join(assets, scene + '.png') : privatePath(path.resolve(path.dirname(config), scene));
  const background = await loadImage(source);
  check(background.width === width && background.height === height, '배경은 1080×1350이어야 합니다.');
  registerFonts();
  const page = createCanvas(width, height);
  const ctx = page.getContext('2d');
  ctx.drawImage(background, 0, 0);
  text(ctx, 'PETMOVE', 61, 114, 52, 'PmAlonzo', ink, 6, 'left', 1.35);
  let size = style?.size ?? 123;
  while (size >= 72) {
    ctx.font = size + 'px "PmGeorgia"';
    ctx.letterSpacing = '-3.4px';
    if (ctx.measureText(country).width <= 946) break;
    size--;
  }
  check(size >= 72, '영문 국가명이 너무 깁니다. 표기를 확인하세요.');
  text(ctx, country, 64, 340, size, 'PmGeorgia', style?.color ?? '#243e50', -3.4);
  for (const [index, line] of lines.entries()) {
    const length = text(ctx, line, 74, 466 + index * 81, 58, 'Pm500', ink, -1.8);
    check(length <= 936, (index + 1) + '번째 줄이 깁니다. 글자 크기를 유지하고 문장을 줄이세요.');
  }
  footer(ctx);
  grain(ctx, style?.seed ?? 74);
  fs.writeFileSync(target, page.toBuffer('image/png'), { flag: 'wx' });
  console.log('A2 여행 엽서 1080×1350 저장 완료');
}

main(...process.argv.slice(2)).catch(err => {
  console.error(err.message);
  process.exitCode = 1;
});
