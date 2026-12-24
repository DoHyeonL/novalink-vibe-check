// 홈의 샘플 보고서 이미지 만들기: sample.html → site/public
//
//   node tools/report/make.mjs tools/report/sample.json --html   (먼저 보고서를 만들고)
//   node tools/report/site-images.mjs
//
// - report-<쪽>-l.webp : 크게 보기용, 보고서 모든 쪽
// - report-s<1~5>.webp : 섹션에 보이는 다섯 쪽(윗부분만, 좌우 여백은 종이 그대로)
// - 형광펜 자리(%)를 화면에 찍어 줘요. 바뀌었으면 site/src/home/report.ts 의 MARKS 에 옮겨 적어요
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../site/public');
/** 섹션에 보일 쪽(표지가 1)과 형광펜을 칠할 말 */
const PICK = [
  ['shots', ['이름과 휴대폰 번호를 입력받아 저장함', '비로그인 사용자(anon)의 열람이']],
  [6, ['타인 회원정보 열람 및 비로그인 이용 가능', '일반 회원의 관리자 기능 사용 가능 여부', '금액·포인트 조작 가능 여부', '외부 서비스 요금 과다 발생 가능 여부']],
  [5, ['서비스를 공개하지 않을 것을 권고함', '비로그인 사용자의 수강 신청자 명단 전체 열람 가능']],
  [7, ['모든 신청자의 이름, 전화번호,', 'rowsecurity = false']],
  [12, ['수강 신청 기능을 일시 중단하기 바람', '긴급, 높음, 보통 순으로 조치할 것을 권고함']],
];
const CROP = { x: 0, y: 36, width: 794, height: 830 }; // 쪽 안 px (A4 = 794×1123)

const browser = await chromium.launch({ channel: 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(HERE, 'sample.html')).href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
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
  const sheets = page.locator('.sheet'), n = await sheets.count();
  let kb = 0;
  for (let i = 0; i < n; i++) kb += await webp(await sheets.nth(i).screenshot(), `report-${i + 1}-l.webp`, 0.72);
  console.log(`크게 보기 ${n}쪽, 모두 ${kb}KB`);
  // 첫 장('shots'): 발견 사항 F-001 의 앱 화면(STEP 1)과 코드(STEP 2)는 보고서에서 두 쪽(7·8)에 걸쳐 있어서,
  // 그 두 부분만 이어 붙인 한 쪽을 따로 만들어 찍음 (크게 보기는 원래 쪽 그대로)
  await sheets.nth(6).evaluate((e, next) => {
    const one = e.cloneNode(true), body = one.querySelector('.body');
    one.id = 'shots';
    body.querySelector('h3').remove();
    body.querySelectorAll('table:not(.step)').forEach(t => t.remove());
    body.querySelector('table').classList.add('top');
    body.append(...[...next.querySelectorAll('table.step')].map(t => t.cloneNode(true)));
    document.body.append(one);
  }, await sheets.nth(7).elementHandle());
  for (const [k, [no, words]] of PICK.entries()) {
    const s = no === 'shots' ? page.locator('#shots') : sheets.nth(no - 1);
    await s.scrollIntoViewIfNeeded();
    const o = await s.evaluate(e => { const r = e.getBoundingClientRect(); return [r.left + scrollX, r.top + scrollY]; });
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
