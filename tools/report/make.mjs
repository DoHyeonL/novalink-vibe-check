// 보고서 PDF 만들기: 내용 파일(JSON) + 디자인 틀(template.html) → A4 PDF
//
//   node tools/report/make.mjs <내용.json> [--html]
//   → 내용 파일 옆에 같은 이름의 .pdf (--html 이면 미리 보기용 .html 도)
//
// - 디자인은 template.html 한 곳에서만 고쳐요. 이 파일은 내용을 채우고 쪽을 나눠요.
// - 위험도 개수, "먼저 고칠 것", 쪽 번호는 내용에서 계산해요. 손으로 맞추지 않아요.
// - 빠지거나 틀린 값이 있으면 PDF를 만들지 않고 무엇이 틀렸는지 알려 줘요.
// - 고객 내용 파일은 레포 안에 두지 않아요(개인 레포 공개). 레포 안 파일은 sample.json 만 받아요.
// - PC에 있는 Edge(없으면 Chrome)로 그려요. 다른 브라우저는 REPORT_BROWSER=실행파일경로
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');

/* ───── 고정 기준 (바꾸면 모든 보고서에 적용) ───── */

/** 고정 점검 항목 15개: 모든 보고서가 같은 순서·같은 문구 */
const CHECK_ITEMS = [
  '비밀키가 누구에게나 보이는가',
  '남의 회원 정보를 보거나, 로그인 없이 쓸 수 있는가',
  '일반 회원이 관리자 기능을 쓸 수 있는가',
  '업로드한 파일이 공개되어 있는가',
  '서비스 설정이 안전하게 되어 있는가',
  '오래되거나 위험한 부품을 쓰는가',
  '비밀번호와 민감한 정보를 안전하게 보관·전송하는가',
  '입력값을 검사하는가',
  '금액이나 포인트를 조작할 수 있는가',
  '외부 서비스 요금이 폭주할 수 있는가',
  '로그인과 비밀번호 재설정이 안전한가',
  '외부에서 받은 데이터를 확인하고 쓰는가',
  '문제가 생기면 운영자가 알 수 있는가',
  '오류가 나면 내부 정보가 보이거나 엉뚱하게 동작하는가',
  '개인정보를 필요 이상으로 받는가',
];

/** 종합 판정 3단계 (2026.12.02 결정, 바뀔 수 있음) */
const VERDICTS = { '공개 가능': 'ok', '조건부 공개': 'cond', '공개 보류': 'hold' };

/** 위험도: 높은 순서 */
const SEVERITIES = { 긴급: 't-c', 높음: 't-h', 보통: 't-m', 참고: 't-i' };
const SEV_ORDER = Object.keys(SEVERITIES);

const DIFFICULTIES = ['간단', '보통', '어려움'];

const CHECK_RESULTS = {
  통과: ['r-pass', '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="currentColor"/><path d="M4.7 8.2l2.2 2.2 4.4-4.5" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>'],
  '문제 있음': ['r-issue', '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="currentColor"/><path d="M8 4.2v4.6" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/><circle cx="8" cy="11.4" r="1" fill="#fff"/></svg>'],
  참고: ['r-info', '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7.25" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="4.9" r="1" fill="currentColor"/><path d="M8 7.3v4.3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'],
  '확인 필요': ['r-review', '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7.25" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.4 2"/><path d="M6.2 6.3a1.8 1.8 0 1 1 2.4 1.7c-.4.2-.6.5-.6.9v.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="8" cy="11.6" r=".9" fill="currentColor"/></svg>'],
};

/** 회사 공통 문구 (모든 보고서 같음) */
const LIMITS = [
  '이 보고서는 발견한 문제를 알려 드리는 것이며, 모든 취약점의 발견이나 완전한 보안을 보장하지 않습니다.',
  '개인정보 관련 항목은 확인을 권장하는 안내이며 법률 자문이 아닙니다.',
  '받은 자료는 보고서 전달 후 180일이 지나면 삭제합니다.',
];
const NEXT = n => [
  ['수정을 맡기고 싶다면', `이 보고서의 발견 사항 ${n}건을 기준으로 견적을 드리고 직접 고쳐 드립니다. 수정 후 재점검까지 포함하며, 긴급 항목은 우선 처리합니다.`],
];
const CONTACT = '문의 <b class="num">070-7537-0823</b> · <b>connect@novalink.co.kr</b>';
const CONFIRM = '이 보고서는 담당 개발자가 작성하고 책임 개발자가 검토한 뒤 발행합니다. 내용에 대한 문의는 문서번호와 함께 보내 주세요.';
const TEAM = '노바링크 기술진단팀';

/** 인쇄 배율: 화면용 크기(본문 15px)를 A4 문서 크기(약 9pt)로 줄여요. 디자인 비율은 그대로, 한 쪽에 더 들어가요 */
const PRINT_SCALE = Number(process.env.REPORT_SCALE) || 0.8;

/* ───── 입력 확인 ───── */

const args = process.argv.slice(2);
const input = args.find(a => !a.startsWith('--'));
const wantHtml = args.includes('--html');
if (!input) fail('사용법: node tools/report/make.mjs <내용.json> [--html]');
const inPath = path.resolve(input);
if (!existsSync(inPath)) fail(`내용 파일이 없어요: ${inPath}`);
const rel = path.relative(REPO, inPath);
if (!rel.startsWith('..') && !path.isAbsolute(rel) && inPath !== path.join(HERE, 'sample.json'))
  fail('고객 내용 파일은 레포 밖 폴더에 두세요. (레포가 공개라 올라가면 유출 사고예요)');

let D;
try { D = JSON.parse(readFileSync(inPath, 'utf8')); } catch (e) { fail(`JSON 형식이 틀렸어요: ${e.message}`); }

const errs = [];
const need = (cond, msg) => { if (!cond) errs.push(msg); };
const str = (v, name) => need(typeof v === 'string' && v.trim() !== '', `${name}: 비어 있어요`);
const date = (v, name) => need(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v)), `${name}: 날짜는 2026-11-25 형식으로 써 주세요 (지금: ${v})`);

need(/^NL-SR-\d{4}-\d{4}-\d{2}$/.test(D.docNo ?? ''), `docNo: NL-SR-2026-1125-01 형식이어야 해요 (지금: ${D.docNo})`);
for (const k of ['service', 'platform', 'basis', 'scope', 'verdictText', 'checked', 'notChecked']) str(D[k], k);
date(D.checkedAt, 'checkedAt');
date(D.issuedAt, 'issuedAt');
need(Number.isInteger(D.edition) && D.edition >= 1, 'edition: 1 이상의 정수여야 해요');
need(D.verdict in VERDICTS, `verdict: ${Object.keys(VERDICTS).join(' / ')} 중 하나여야 해요 (지금: ${D.verdict})`);
if (D.titleLines !== undefined)
  need(Array.isArray(D.titleLines) && D.titleLines.join(' ') === D.service, 'titleLines: 줄을 이어 붙이면 service 와 같아야 해요');

const findings = Array.isArray(D.findings) ? D.findings : (errs.push('findings: 목록이어야 해요 (없으면 [])'), []);
const ids = new Set();
findings.forEach((f, i) => {
  const at = `findings[${i}]`;
  need(f.id === `F-${String(i + 1).padStart(3, '0')}`, `${at}.id: F-001부터 순서대로여야 해요 (지금: ${f.id})`);
  ids.add(f.id);
  need(f.severity in SEVERITIES, `${at}.severity: ${SEV_ORDER.join(' / ')} 중 하나여야 해요 (지금: ${f.severity})`);
  need(Number.isInteger(f.check) && f.check >= 1 && f.check <= 15, `${at}.check: 점검 항목 번호 1~15여야 해요`);
  for (const k of ['title', 'problem', 'impact', 'where', 'fixScope']) str(f[k], `${at}.${k}`);
  need(DIFFICULTIES.includes(f.difficulty), `${at}.difficulty: ${DIFFICULTIES.join(' / ')} 중 하나여야 해요 (지금: ${f.difficulty})`);
  if (i > 0 && f.severity in SEVERITIES && findings[i - 1].severity in SEVERITIES)
    need(SEV_ORDER.indexOf(f.severity) >= SEV_ORDER.indexOf(findings[i - 1].severity), `${at}: 발견 사항은 긴급 → 높음 → 보통 → 참고 순서로 적어 주세요`);
});

const checks = Array.isArray(D.checks) ? D.checks : [];
need(checks.length === 15, `checks: 점검 항목 15개를 모두 적어야 해요 (지금 ${checks.length}개)`);
checks.forEach((c, i) => {
  need(c.result in CHECK_RESULTS, `checks[${i}] (${i + 1}번).result: ${Object.keys(CHECK_RESULTS).join(' / ')} 중 하나여야 해요 (지금: ${c.result})`);
  str(c.desc, `checks[${i}] (${i + 1}번).desc`);
  for (const m of String(c.desc ?? '').matchAll(/F-\d{3}/g)) need(ids.has(m[0]), `checks[${i}] (${i + 1}번): ${m[0]} 라는 발견 사항이 없어요`);
});
findings.forEach((f, i) => {
  const r = checks[f.check - 1]?.result;
  need(!r || r !== '통과', `findings[${i}] (${f.id}): ${f.check}번 항목 결과가 "통과"인데 발견 사항이 있어요`);
});

need(Array.isArray(D.todo) && D.todo.length > 0, 'todo: 직접 해야 할 일을 1개 이상 적어 주세요');
need(Array.isArray(D.history) && D.history.length > 0, 'history: 개정 이력을 1줄 이상 적어 주세요');
(D.history ?? []).forEach((h, i) => { date(h.date, `history[${i}].date`); str(h.note, `history[${i}].note`); });
need(D.history?.at(-1)?.edition === D.edition, 'history: 마지막 줄의 판 번호가 edition 과 같아야 해요');
(D.terms ?? []).forEach((t, i) => { str(t.term, `terms[${i}].term`); str(t.desc, `terms[${i}].desc`); });

if (errs.length) fail(`내용 파일에 고칠 곳이 ${errs.length}개 있어요\n- ${errs.join('\n- ')}`);

/* ───── 내용 → HTML ───── */

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const kdate = s => { const [y, m, d] = s.split('-').map(Number); return `${y}년 ${m}월 ${d}일`; };
const tag = sev => `<span class="tag ${SEVERITIES[sev]}">${sev}</span>`;
const linkF = s => esc(s).replace(/F-\d{3}/g, id => `<a href="#${id}">${id}</a>`);
const asset = (f, type) => `data:${type};base64,${readFileSync(path.join(HERE, 'assets', f)).toString('base64')}`;
const LOGO = `<img src="${asset('nl-logo.webp', 'image/webp')}" alt="NOVALINK" width="156" height="26">`;

const counts = SEV_ORDER.map(s => findings.filter(f => f.severity === s).length);
const first = findings.filter(f => f.severity !== '참고').slice(0, 3); // 이미 위험도 순서
const h2 = (n, t) => `<h2><i>${String(n).padStart(2, '0')}</i><span>${t}</span></h2>`;

const blocks = [];
blocks.push(`
    <div class="cover-top">
      ${LOGO}
      <p class="docno">문서번호<b class="num">${esc(D.docNo)}</b></p>
    </div>
    <h1>${(D.titleLines ?? [D.service]).map(esc).join('<br>')}</h1>
    ${D.sample ? '<p class="note">* 예시용 샘플 보고서입니다.</p>' : ''}

    <div class="meta">
      <div><span>점검 대상</span><em>${esc(D.service)}</em></div>
      <div><span>플랫폼</span><em>${esc(D.platform)}</em></div>
      <div><span>점검일</span><em class="num">${kdate(D.checkedAt)}</em></div>
      <div><span>발행일</span><em class="num">${kdate(D.issuedAt)} (${D.edition}판)</em></div>
      <div><span>점검 기준</span><em>${esc(D.basis)}${D.basisNote ? `<small class="num">${esc(D.basisNote)}</small>` : ''}</em></div>
      <div><span>점검 범위</span><em>${esc(D.scope)}</em></div>
    </div>

`);
blocks.push(`
    <h2><i>01</i><span>한눈에 보는 결과</span></h2>
    <div class="summary">
    <div class="verdict">
      <p class="vl">종합 판정</p>
      <p class="vv ${VERDICTS[D.verdict]}">${D.verdict}</p>
      <p>${esc(D.verdictText)}</p>
      ${D.unchecked ? `<p class="vu">${esc(D.unchecked)}</p>` : ''}
    </div>

    <div class="sev" aria-label="위험도별 발견 개수">
      ${SEV_ORDER.map((s, i) => `<div${counts[i] ? '' : ' class="zero"'}>${tag(s)}<b>${counts[i]}<small>건</small></b></div>`).join('\n      ')}
    </div>
    </div>`);
if (first.length) blocks.push(`
    <h3>먼저 고칠 것 ${first.length}가지</h3>
    <ol class="first">
      ${first.map(f => `<li><a href="#${f.id}">${esc(f.short ?? f.title)}</a>${tag(f.severity)}</li>`).join('\n      ')}
    </ol>`);

/* 2쪽부터는 덩어리(block) 단위로 쌓고, 쪽이 넘치면 다음 쪽으로 넘겨요 (브라우저에서 실제 높이를 재서) */
let sec = 1;
blocks.push(`${h2(++sec, '항목별 결과')}
    <p class="lead">모든 점검은 아래 15개 항목을 같은 순서로 확인합니다.</p>
    <table class="check">
      <thead><tr><th>번호</th><th>점검 항목</th><th>결과</th><th>설명</th></tr></thead>
      <tbody>
        ${checks.map((c, i) => { const [cls, icon] = CHECK_RESULTS[c.result]; return `<tr><td class="n">${i + 1}</td><td class="item">${CHECK_ITEMS[i]}</td><td class="res"><span class="${cls}">${icon}${c.result}</span></td><td class="desc">${linkF(c.desc)}</td></tr>`; }).join('\n        ')}
      </tbody>
    </table>`);

// 발견 사항은 [설명] / [수정 범위·기술 근거] 두 덩어리: 쪽 끝에 걸리면 뒷부분만 다음 쪽으로 넘어가요
const findingHtml = f => [`
    <section class="find split" id="${f.id}">
      <div class="fh">${tag(f.severity)}<span class="id">${f.id}</span><span>점검 항목 ${f.check}번</span></div>
      <h4>${esc(f.title)}</h4>
      <dl class="rows">
        <dt>무슨 문제인가요</dt><dd>${esc(f.problem)}</dd>
        <dt>실제로 일어날 수 있는 일</dt><dd>${esc(f.impact)}</dd>
        <dt>어디서 발견했나요</dt><dd>${esc(f.where)}</dd>
      </dl>
    </section>`, `
    <div class="find-more" data-cont="${f.id} 이어서">
      <div class="fix"><div class="fx-h"><b>수정이 필요한 범위</b><span>수정 난이도 <b>${f.difficulty}</b></span></div><p>${esc(f.fixScope)}</p></div>
      ${f.evidence ? `<details class="dev" open><summary>기술 근거 보기</summary><pre>${esc(f.evidence)}</pre></details>` : ''}
    </div>`];
if (findings.length) {
  const n = ++sec;
  findings.forEach((f, i) => { const [a, b] = findingHtml(f); blocks.push((i === 0 ? h2(n, '발견 사항 상세') : '') + a, b); });
} else {
  blocks.push(`${h2(++sec, '발견 사항 상세')}\n    <p>고정 점검 항목 15개에서 발견된 문제가 없습니다.</p>`);
}

blocks.push(`${h2(++sec, '직접 해야 할 일')}
    <ol class="steps">
      ${D.todo.map(t => `<li>${esc(t)}</li>`).join('\n      ')}
    </ol>`);

blocks.push(`${h2(++sec, '점검 범위와 한계')}
    <div class="scope">
      <b>점검한 것</b><p>${esc(D.checked)}</p>
      <b>점검하지 않은 것</b><p>${esc(D.notChecked)}</p>
    </div>
    <ul class="limits">
      ${LIMITS.map(t => `<li>${t}</li>`).join('\n      ')}
    </ul>`);

blocks.push(`${h2(++sec, '다음 단계')}
    <div class="next">
      ${NEXT(findings.length).map(([b, p]) => `<div><b>${b}</b><p>${p}</p></div>`).join('\n      ')}
    </div>
    <p class="contact">${CONTACT}</p>`);

blocks.push(`${h2(++sec, '확인')}
    <p>${CONFIRM}</p>
    <table class="sign">
      <thead><tr><th>작성</th><th>검토</th><th>발행</th></tr></thead>
      <tbody><tr><td>담당 개발자</td><td>책임 개발자</td><td>노바링크</td></tr></tbody>
    </table>
    <p class="hist num">개정 이력: ${D.history.map(h => `${h.edition}판 ${kdate(h.date)} ${esc(h.note)}`).join(' · ')}</p>`);

if (D.terms?.length)
  blocks.push(`${h2(++sec, '용어 풀이')}
    <dl class="terms">
      ${D.terms.map(t => `<dt>${esc(t.term)}</dt><dd>${esc(t.desc)}</dd>`).join('\n      ')}
    </dl>`);

const RUN = `<header class="run">${LOGO}<span class="dn">보안 점검 보고서 ·<b class="num">${esc(D.docNo)}</b></span></header>`;
const FOOT = `<footer class="foot"><span>${TEAM}</span><span class="num"></span></footer>`;

// 함수로 바꿔 넣어요 (내용에 $ 기호가 있어도 그대로 들어가게)
const html = readFileSync(path.join(HERE, 'template.html'), 'utf8')
  .replace('{{FONT}}', () => `'${asset('PretendardVariable.woff2', 'font/woff2')}'`)
  .replace('{{TITLE}}', () => `보안 점검 보고서 ${esc(D.docNo)} | 노바링크`)
  .replace('{{SHEETS}}', '');

/* ───── 그리고 쪽 나누기 → PDF ───── */

const browser = await launch();
try {
  const page = await browser.newPage();
  await page.emulateMedia({ media: 'print' });
  await page.setContent(html, { waitUntil: 'load' });
  // 처음엔 글자가 없어 글꼴을 안 불러와요 → 높이를 재기 전에 직접 불러와야 쪽 나누기가 맞아요
  const fontOk = await page.evaluate(async () => (await document.fonts.load('16px Pretendard')).length > 0);
  if (!fontOk) fail('Pretendard 글꼴을 불러오지 못했어요 (assets/PretendardVariable.woff2 확인)');
  await page.evaluate(k => document.documentElement.style.setProperty('--k', k), PRINT_SCALE);

  const warn = await page.evaluate(({ blocks, RUN, FOOT }) => {
    const warn = [];
    const over = s => s.scrollHeight > s.clientHeight + 1;
    let sheet = null;
    const newSheet = () => {
      const first = !sheet; // 첫 쪽은 표지 머리(로고·문서번호)가 내용 안에 있어요
      sheet = document.createElement('article');
      sheet.className = 'sheet';
      sheet.innerHTML = `${first ? '' : RUN}<div class="body"></div>${FOOT}`;
      document.body.append(sheet);
    };
    newSheet();
    for (const b of blocks) {
      const body = sheet.querySelector('.body');
      const t = document.createElement('template');
      t.innerHTML = b;
      const nodes = [...t.content.childNodes];
      body.append(...nodes);
      if (over(sheet) && body.childNodes.length > nodes.length) {
        nodes.forEach(n => n.remove());
        newSheet();
        sheet.querySelector('.body').append(...nodes);
      }
      if (over(sheet)) warn.push(`한 쪽에 다 들어가지 않는 덩어리가 있어요: ${(nodes.find(n => n.textContent?.trim())?.textContent ?? '').trim().slice(0, 30)}…`);
    }
    const all = [...document.querySelectorAll('.sheet')];
    all.forEach((s, i) => { s.querySelector('.foot .num').textContent = `${i + 1} / ${all.length}`; });
    return warn;
  }, { blocks, RUN, FOOT });

  const out = inPath.replace(/\.json$/i, '');
  if (wantHtml) writeFileSync(`${out}.html`, await page.content());
  await page.pdf({ path: `${out}.pdf`, format: 'A4', printBackground: true, preferCSSPageSize: true, scale: PRINT_SCALE, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  const pages = await page.evaluate(() => document.querySelectorAll('.sheet').length);
  for (const w of warn) console.warn(`주의: ${w}`);
  console.log(`만들었어요: ${out}.pdf (${pages}쪽)${wantHtml ? ` + ${out}.html` : ''}`);
} finally {
  await browser.close();
}

async function launch() {
  if (process.env.REPORT_BROWSER) return chromium.launch({ executablePath: process.env.REPORT_BROWSER });
  for (const channel of ['msedge', 'chrome']) {
    try { return await chromium.launch({ channel }); } catch {}
  }
  fail('Edge나 Chrome을 찾지 못했어요. REPORT_BROWSER=브라우저실행파일경로 로 지정해 주세요.');
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}
