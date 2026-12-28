// 홈의 샘플 보고서 이미지 만들기: sample.html → site/public
//
//   node tools/report/make.mjs tools/report/sample.json --html   (먼저 보고서를 만들고)
//   node tools/report/site-images.mjs
//
// - report-s<1~5>.webp : 섹션에 보이는 다섯 쪽(윗부분만, 좌우 여백은 종이 그대로)
// - report-p<쪽>.webp : 크게 보기용, SKIP 을 뺀 쪽을 차례대로 (쪽수가 바뀌면 site/src/home/report.ts 의 PAGES 도)
// - 앞부분만 선명하고 아래는 흐려요 (어디서 끊는지는 veil.mjs)
// - 형광펜 자리(%)를 화면에 찍어 줘요. 바뀌었으면 site/src/home/report.ts 의 MARKS 에 옮겨 적어요
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { veil } from './veil.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../site/public');
/** 섹션에 보일 쪽(표지가 1, shots 는 veil.mjs 가 만드는 장)과 형광펜을 칠할 말 */
const PICK = [
  ['shots', ['이름과 휴대폰 번호를 입력받아 저장함', '비로그인 사용자(anon)의 열람이']],
  [6, ['타인 회원정보 열람 및 비로그인 이용 가능', '일반 회원의 관리자 기능 사용 가능 여부']],
  [5, ['종합 판정은 ‘공개 보류’임', '서비스를 공개하지 않을 것을 권고함']],
  [7, ['모든 신청자의 이름, 전화번호,']],
  [12, ['수강 신청 기능을 일시 중단하기 바람', '긴급, 높음, 보통 순으로 조치할 것을 권고함']],
];
/** 크게 보기에서 빼는 쪽(표지가 1): 발견 사항 3번 뒷부분·4번, 5번. 앞쪽과 양식이 같아 반복돼 보임 */
const SKIP = [10, 11];
const CROP = { x: 0, y: 36, width: 794, height: 830 }; // 쪽 안 px (A4 = 794×1123)

const browser = await chromium.launch({ channel: 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(HERE, 'sample.html')).href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: 'html,body{background:#fff!important}.sheet{box-shadow:none!important}' }); // 종이 끝에 바깥 배경색이 비치지 않게
  await veil(page);
  const conv = await browser.newPage();
  const webp = async (png, file, q) => {
    const b64 = await conv.evaluate(async ([src, q]) => {
      const img = new Image(); img.src = src; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      return c.toDataURL('image/webp', q).split(',')[1];
    }, [`data:image/png;base64,${png.toString('base64')}`, q]);
    writeFileSync(path.join(OUT, file), Buffer.from(b64, 'base64'));
    return Math.round(b64.length * 0.75 / 1024);
  };
  const box = s => s.evaluate(e => { const r = e.getBoundingClientRect(); return [r.left + scrollX, r.top + scrollY]; });
  const sheets = page.locator('.sheet:not(#t-shots)'), n = await sheets.count();
  let kb = 0, no = 0;
  for (let i = 0; i < n; i++) if (!SKIP.includes(i + 1)) kb += await webp(await sheets.nth(i).screenshot(), `report-p${++no}.webp`, 0.72);
  console.log(`크게 보기 ${no}쪽, 모두 ${kb}KB`);
  for (const [k, [no, words]] of PICK.entries()) {
    const s = no === 'shots' ? page.locator('#t-shots') : sheets.nth(no - 1), o = await box(s);
    const png = await page.screenshot({ fullPage: true, clip: { ...CROP, x: o[0] + CROP.x, y: o[1] + CROP.y } });
    const size = await webp(png, `report-s${k + 1}.webp`, 0.8);
    const marks = await s.evaluate((e, [words, C]) => {
      const o = e.getBoundingClientRect(), out = [];
      const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      const left = new Set(words);
      for (let t; (t = w.nextNode());) for (const q of [...left]) {
        const at = t.data.indexOf(q);
        if (at < 0) continue;
        left.delete(q);
        const r = document.createRange(); r.setStart(t, at); r.setEnd(t, at + q.length);
        for (const b of r.getClientRects()) if (b.width > 4)
          out.push([(b.left - o.left - C.x) / C.width, (b.top - o.top - C.y) / C.height, b.width / C.width, b.height / C.height].map(v => +(v * 100).toFixed(2)));
      }
      if (left.size) throw new Error('보고서에 없는 말: ' + [...left].join(' / '));
      return out;
    }, [words, CROP]);
    console.log(`report-s${k + 1}.webp ${size}KB  ${JSON.stringify(marks)}`);
  }
} finally { await browser.close(); }
