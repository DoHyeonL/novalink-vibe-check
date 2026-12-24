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
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');

/* ───── 고정 기준 (바꾸면 모든 보고서에 적용) ───── */

/** 고정 점검 항목 15개: 모든 보고서가 같은 순서·같은 문구 */
const CHECK_ITEMS = [
  '비밀키 노출 여부',
  '타인 회원정보 열람 및 비로그인 이용 가능 여부',
  '일반 회원의 관리자 기능 사용 가능 여부',
  '업로드 파일 공개 여부',
  '서비스 설정의 안전 여부',
  '노후·취약 구성요소 사용 여부',
  '비밀번호 및 중요정보의 안전한 보관·전송 여부',
  '입력값 검증 여부',
  '금액·포인트 조작 가능 여부',
  '외부 서비스 요금 과다 발생 가능 여부',
  '로그인 및 비밀번호 재설정의 안전 여부',
  '외부 수신 데이터 검증 여부',
  '문제 발생 시 운영자 인지 가능 여부',
  '오류 발생 시 내부 정보 노출 및 오동작 여부',
  '개인정보 과다 수집 여부',
];

/** 점검 항목 설명: 발견 사항 표 맨 위에 들어가요 (CHECK_ITEMS 와 같은 순서) */
const CHECK_DESC = [
  '서버에서만 사용하여야 하는 비밀키가 외부에 노출될 경우 제3자가 이를 도용하여 데이터에 접근할 수 있으므로, 사용자에게 전달되는 코드 내 비밀키의 포함 여부를 점검함',
  '접근 권한이 적절히 제한되지 않을 경우 타인의 정보가 외부에 노출될 수 있으므로, 로그인하지 않은 상태에서의 이용 및 타인의 회원정보 열람이 차단되는지 점검함',
  '관리자 권한에 대한 확인이 미흡할 경우 일반 회원이 서비스 정보를 임의로 변경할 수 있으므로, 관리자 기능이 권한을 가진 자에게만 허용되는지 점검함',
  '업로드된 파일의 공개 범위가 잘못 설정될 경우 비공개 자료가 외부에 노출될 수 있으므로, 파일 저장소의 공개 범위가 의도에 맞게 설정되어 있는지 점검함',
  '개발용 설정이 남아 있거나 통신 구간이 보호되지 않을 경우 공격에 이용될 수 있으므로, 서비스 설정이 운영 환경에 맞게 적용되어 있는지 점검함',
  '알려진 보안 문제가 있는 구성요소를 계속 사용할 경우 공격에 이용될 수 있으므로, 서비스에서 사용하는 외부 라이브러리의 취약한 버전 포함 여부를 점검함',
  '비밀번호 등 중요정보가 보호되지 않은 상태로 저장되거나 전송될 경우 유출 피해로 이어질 수 있으므로, 저장 및 전송 과정에서의 암호화 적용 여부를 점검함',
  '입력값에 대한 검증이 미흡할 경우 비정상적인 값에 의하여 데이터가 훼손되거나 노출될 수 있으므로, 서버에서 입력값을 검증하는지 점검함',
  '금액 및 포인트가 사용자 측에서 변경될 수 있을 경우 금전적 손실이 발생할 수 있으므로, 결제 금액 등 주요 값이 서버에서 계산되고 검증되는지 점검함',
  '외부 유료 서비스의 호출이 제한되지 않을 경우 비정상적인 요금이 발생할 수 있으므로, 이용자 확인 및 사용량 제한의 적용 여부를 점검함',
  '로그인 및 비밀번호 재설정 절차가 미흡할 경우 계정이 도용될 수 있으므로, 로그인 시도 제한 및 본인 확인 절차의 적용 여부를 점검함',
  '외부에서 수신한 데이터를 확인 없이 사용할 경우 위조된 정보가 처리될 수 있으므로, 수신 데이터의 출처 및 위조 여부를 확인하는지 점검함',
  '문제 발생 사실을 인지하지 못할 경우 피해가 확대될 수 있으므로, 오류 및 이상 상황이 운영자에게 전달되는지 점검함',
  '오류 처리 과정에서 내부 정보가 노출될 경우 공격에 이용될 수 있으므로, 오류 발생 시 표시되는 정보와 서비스의 동작 상태를 점검함',
  '서비스 제공에 필요한 범위를 넘어 개인정보를 수집할 경우 유출 시 피해가 확대될 수 있으므로, 수집 항목의 적정성 및 안내 여부를 점검함',
];

/** 종합 판정 3단계 (2026.12.02 결정, 바뀔 수 있음) */
const VERDICTS = ['공개 가능', '조건부 공개', '공개 보류'];

/** 위험도: 높은 순서 */
const SEV_ORDER = ['긴급', '높음', '보통', '참고'];

const DIFFICULTIES = ['간단', '보통', '어려움'];

const CHECK_RESULTS = ['통과', '문제 있음', '참고', '확인 필요'];
/** 보고서에 찍히는 말 (내용 파일에는 위의 값을 그대로 써요) */
const RESULT_LABEL = { '통과': '양호', '문제 있음': '취약' };

/** 점검 결과 요약 아래 안내 (모든 보고서 같음). 둘째 줄은 발견 사항이 있을 때만 나와요 */
const SUMMARY_NOTES = n => [
  '발견되지 않은 취약점이 존재할 수 있으므로, 주요 기능 변경 시 재점검을 권고함',
  ...(n ? ['발견 사항과 동일한 방식으로 구현된 다른 기능이 있는 경우, 해당 기능도 함께 조치하기 바람'] : []),
];

/** 위험도 기준 (모든 보고서 같음). SEV_ORDER 와 같은 순서 */
const SEV_DESC = [
  '개인정보 유출 등 큰 피해가 바로 발생할 수 있어, 조치 전까지 공개를 보류하여야 함',
  '권한 도용이나 금전 피해로 이어질 수 있어, 공개 전 조치가 필요함',
  '특정 조건에서 피해가 발생할 수 있어, 이른 시일 내 조치를 권고함',
  '즉시 위험하지는 않으나 개선을 권고함',
];

/** 점검 도구 (모든 보고서 같음). 점검할 때 실제로 골라 쓰는 도구만 남겨 두세요. 안 쓰게 된 도구는 지워요 */
const TOOLS = [
  ['인증정보 노출 탐지', [
    ['Gitleaks', '소스코드에 포함된 비밀키 등 인증정보를 탐지하는 도구'],
    ['TruffleHog', '소스코드 및 변경 이력에 남아 있는 인증정보를 탐지하는 도구'],
  ]],
  ['구성요소 취약점 분석', [
    ['OSV-Scanner', '공개된 취약점 정보와 라이브러리를 대조하는 도구'],
    ['Trivy', '라이브러리 취약점 및 설정 파일의 오류를 탐지하는 도구'],
    ['npm audit', '자바스크립트 패키지의 알려진 취약점을 확인하는 도구'],
  ]],
  ['소스코드 정적 분석', [
    ['Semgrep', '소스코드를 실행하지 않고 취약한 코드 유형을 탐지하는 도구'],
    ['ESLint', '자바스크립트 코드의 오류 및 위험 요소를 찾는 도구'],
  ]],
  ['접근권한 검증', [
    ['Supabase CLI', '별도 환경에 재현한 데이터베이스의 권한을 확인하는 도구'],
  ]],
  ['웹 통신 분석', [
    ['Chrome DevTools', '브라우저에 전달되는 코드 및 통신 내용을 확인하는 도구'],
  ]],
  ['소스코드 수동 검토', [
    ['Visual Studio Code', '담당자가 소스코드를 직접 열람하고 검토하기 위한 편집기'],
  ]],
];

/** 회사 공통 문구 (모든 보고서 같음) */
const LIMITS = [
  '본 보고서는 발견된 문제를 알리기 위한 것으로, 모든 취약점의 발견이나 완전한 보안을 보장하지 않음',
  '개인정보 관련 항목은 확인을 권고하는 안내 사항이며, 법률 자문에 해당하지 않음',
  '제공받은 자료는 보고서 전달 후 180일이 경과하면 삭제함',
];
/** 표지 아래 안내 (약관 제9조 보고서의 이용, 제10조 진단의 범위와 같은 내용이어야 해요) */
const NOTICE = [
  '본 문서는 노바링크가 의뢰받은 서비스의 보안 상태를 점검한 결과이며, 노바링크의 사전 허락 없이 판매하거나 노바링크의 공식 인증으로 표시할 수 없습니다.',
  '본 문서에는 보안 취약점에 관한 정보가 포함되어 있으므로 외부에 유출되지 않도록 유의하여 주시기 바라며, 점검 이후 변경된 사항은 포함하지 않습니다.',
];
const NEXT = n => [
  ['수정 의뢰 시', `본 보고서의 발견 사항 ${n}건을 기준으로 견적을 제공하고 노바링크가 직접 수정함. 수정 후 재점검을 포함하며, 긴급 항목은 우선 처리함`],
];
const CONTACT = '(문의처) <b class="num">070-7537-0823</b>, <b>connect@novalink.co.kr</b>';
const CONFIRM = '본 보고서는 담당 개발자가 작성하고 책임 개발자가 검토한 후 발행함. 내용에 관하여 문의할 경우 문서번호를 함께 기재하기 바람';
const TEAM = '노바링크 기술진단팀';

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
if (D.checkedFrom !== undefined) {
  date(D.checkedFrom, 'checkedFrom');
  need(D.checkedFrom <= D.checkedAt, 'checkedFrom: 점검 시작일이 checkedAt(점검 종료일)보다 늦어요');
}
need(D.url === undefined || /^https?:\/\/\S+$/.test(D.url), `url: https:// 로 시작하는 주소여야 해요. 아직 공개 전이면 빼 주세요 (지금: ${D.url})`);
date(D.issuedAt, 'issuedAt');
need(Number.isInteger(D.edition) && D.edition >= 1, 'edition: 1 이상의 정수여야 해요');
need(VERDICTS.includes(D.verdict), `verdict: ${VERDICTS.join(' / ')} 중 하나여야 해요 (지금: ${D.verdict})`);
if (D.titleLines !== undefined)
  need(Array.isArray(D.titleLines) && D.titleLines.join(' ') === D.service, 'titleLines: 줄을 이어 붙이면 service 와 같아야 해요');

const findings = Array.isArray(D.findings) ? D.findings : (errs.push('findings: 목록이어야 해요 (없으면 [])'), []);
const ids = new Set();
findings.forEach((f, i) => {
  const at = `findings[${i}]`;
  need(f.id === `F-${String(i + 1).padStart(3, '0')}`, `${at}.id: F-001부터 순서대로여야 해요 (지금: ${f.id})`);
  ids.add(f.id);
  need(SEV_ORDER.includes(f.severity), `${at}.severity: ${SEV_ORDER.join(' / ')} 중 하나여야 해요 (지금: ${f.severity})`);
  need(Number.isInteger(f.check) && f.check >= 1 && f.check <= 15, `${at}.check: 점검 항목 번호 1~15여야 해요`);
  for (const k of ['title', 'problem', 'impact', 'where', 'fixScope']) str(f[k], `${at}.${k}`);
  need(DIFFICULTIES.includes(f.difficulty), `${at}.difficulty: ${DIFFICULTIES.join(' / ')} 중 하나여야 해요 (지금: ${f.difficulty})`);
  // 상세 설명 (선택): 확인한 순서대로 STEP. 그림은 내용 파일 옆에 둔 png/jpg. 이름·연락처·비밀키는 가리고 넣어요
  need(f.steps === undefined || (Array.isArray(f.steps) && f.steps.length > 0), `${at}.steps: 확인한 순서대로 적은 목록이어야 해요 (없으면 빼 주세요)`);
  if (Array.isArray(f.steps)) f.steps.forEach((g, k) => {
    str(g?.text, `${at}.steps[${k}].text`);
    need(g?.images === undefined || (Array.isArray(g.images) && g.images.length >= 1 && g.images.length <= 3), `${at}.steps[${k}].images: 그림은 1~3장이에요 (없으면 빼 주세요)`);
    if (Array.isArray(g?.images)) for (const v of g.images) need(/\.(png|jpe?g)$/i.test(v) && existsSync(path.resolve(path.dirname(inPath), v)), `${at}.steps[${k}].images: png/jpg 파일을 찾지 못했어요 (지금: ${v})`);
  });
  if (i > 0 && SEV_ORDER.includes(f.severity) && SEV_ORDER.includes(findings[i - 1].severity))
    need(SEV_ORDER.indexOf(f.severity) >= SEV_ORDER.indexOf(findings[i - 1].severity), `${at}: 발견 사항은 긴급 → 높음 → 보통 → 참고 순서로 적어 주세요`);
});

const checks = Array.isArray(D.checks) ? D.checks : [];
need(checks.length === 15, `checks: 점검 항목 15개를 모두 적어야 해요 (지금 ${checks.length}개)`);
checks.forEach((c, i) => {
  need(CHECK_RESULTS.includes(c.result), `checks[${i}] (${i + 1}번).result: ${CHECK_RESULTS.join(' / ')} 중 하나여야 해요 (지금: ${c.result})`);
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
const kdate = s => { const [y, m, d] = s.split('-').map(Number); return `${y}. ${m}. ${d}.`; };
const sev = s => (s === '긴급' ? `<b class="red">${s}</b>` : s);
const linkF = s => esc(s).replace(/F-\d{3}/g, id => `<a href="#${id}">${id}</a>`);
const asset = (f, type) => `data:${type};base64,${readFileSync(path.join(HERE, 'assets', f)).toString('base64')}`;
const LOGO = `<img src="${asset('nl-logo.webp', 'image/webp')}" alt="NOVALINK" width="156" height="26">`;

const counts = SEV_ORDER.map(s => findings.filter(f => f.severity === s).length);
const first = findings.filter(f => f.severity !== '참고').slice(0, 3); // 이미 위험도 순서

/* 제목 번호: 1. → 가. → 1) */
let big = 0, mid = 0;
const h2 = t => { mid = 0; return `<h2 id="s${++big}">${big}. ${t}</h2>`; };
const h3 = t => `<h3 id="s${big}-${mid + 1}">${'가나다라마바사아'[mid++]}. ${t}</h3>`;
const o = t => `<p class="o">${t}</p>`;
const ref = t => `<p class="ref">${t}</p>`;

const PERIOD = D.checkedFrom && D.checkedFrom !== D.checkedAt ? `${kdate(D.checkedFrom)} ~ ${kdate(D.checkedAt)}` : kdate(D.checkedAt);
const COVER = `
  <p class="no">문서번호 : ${esc(D.docNo)} (${D.edition}판)${D.sample ? '<br>※ 예시용 샘플 보고서입니다.' : ''}</p>
  <div class="title"><h1>보안 점검 결과보고서</h1></div>
  <p class="who">- ${esc(D.titleLines?.[0] ?? D.service)} -${D.titleLines?.[1] ? `<br>(${esc(D.kind ?? 'Web')} : ${esc(D.titleLines[1])})` : ''}</p>
  <p class="date">${D.issuedAt.replace(/^(\d+)-(\d+)-(\d+)$/, '$1년 $2월 $3일')}</p>
  <div class="org">${LOGO}<p>${TEAM}</p></div>
  <div class="box">${NOTICE.map(p => `<p>${p}</p>`).join('')}</div>`;
const TOC = '<p class="toc-h">목    차</p>';

// 덩어리 하나 = 쪽이 바뀌어도 안 잘리는 단위. null = 새 쪽에서 시작
// 말투: 개요 문단만 "~습니다", 나머지는 개조식("~함", "~하기 바람")이고 끝에 마침표를 찍지 않아요. 날짜는 2026. 11. 26.
const kv = (k, v) => o(`${k} : ${v}`);
const blocks = [];
blocks.push(`${h2('개요')}
    ${h3('목적')}
    ${o(`본 보안 점검은 의뢰인이 운영하거나 공개를 준비 중인 ‘${esc(D.service)}’의 보안 취약점을 사전에 확인하고, 발견된 문제의 위험도와 조치 범위를 제시함으로써 이용자의 정보를 보호하고 서비스를 안전하게 공개·운영할 수 있도록 지원하는 데 목적이 있음`)}`);
blocks.push(`${h3('수행 기간')}
    ${kv('보안 점검', PERIOD)}
    ${kv('보고서 발행', `${kdate(D.issuedAt)} (${D.edition}판)`)}`);
blocks.push(`${h3('수행 인력')}
    <table><thead><tr><th style="width:50%">수행 인력</th><th>담당 업무</th></tr></thead><tbody>
      <tr><td class="c">노바링크 개발팀 책임 개발자</td><td class="c">점검 총괄 및 보고서 검토</td></tr>
      <tr><td class="c">노바링크 개발팀 담당 개발자</td><td class="c">보안 점검 수행 및 보고서 작성</td></tr>
    </tbody></table>`);
blocks.push(`${h3('점검 대상')}
    <table class="target"><thead><tr><th style="width:34%">서비스명</th><th>URL</th><th style="width:28%">플랫폼</th></tr></thead><tbody>
      <tr><td class="c">${esc(D.service)}</td><td class="c">${D.url ? esc(D.url) : '-'}</td><td class="c">${esc(D.platform)}</td></tr>
    </tbody></table>
    ${ref(`점검 기준 : ${esc(D.basis)}${D.basisNote ? ` (${esc(D.basisNote)})` : ''}`)}
    ${ref(`점검 범위 : ${esc(D.scope)}`)}`);
blocks.push(`${h3('점검 도구')}
    ${o('보안 점검에 활용하는 주요 도구는 다음과 같으며, 점검 대상의 특성에 따라 선택하여 사용함')}
    <table class="tools"><thead><tr><th style="width:36mm">구분</th><th style="width:36mm">점검 도구</th><th>설명</th></tr></thead><tbody>
      ${TOOLS.map(([k, list]) => list.map(([n, d], i) => `<tr>${i ? '' : `<td class="c" rowspan="${list.length}">${k}</td>`}<td class="c n">${n}</td><td>${d}</td></tr>`).join('')).join('\n      ')}
    </tbody></table>`);
blocks.push(`${h3('점검 범위 및 한계')}
    ${o(`(점검 내용) ${esc(D.checked)}`)}
    ${o(`(점검 제외 사항) ${esc(D.notChecked)}`)}
    ${LIMITS.map(ref).join('\n    ')}`);
blocks.push(`${h3('위험도 기준')}
    <table class="tools"><thead><tr><th style="width:36mm">위험도</th><th>기준</th></tr></thead><tbody>
      ${SEV_ORDER.map((s, i) => `<tr><td class="c">${sev(s)}</td><td>${SEV_DESC[i]}</td></tr>`).join('\n      ')}
    </tbody></table>`);
const band = (k, v) => `<table class="ff"><tbody><tr><th>${k}</th></tr><tr><td>${v}</td></tr></tbody></table>`;
const li = v => `<p class="li">${v}</p>`;

// 종합 결과: 발견 사항과 같은 양식의 이어 붙인 표. 우선 조치 대상은 한 건씩 나뉘어 쪽이 넘어가요
const resultCounts = CHECK_RESULTS.map(r => checks.filter(c => c.result === r).length);
blocks.push(null, `${h2('점검 결과')}
    ${h3('점검 결과 요약')}
    ${o(`점검 항목 ${checks.length}개를 대상으로 보안 점검을 수행한 결과, ${findings.length ? `총 ${findings.length}건의 발견 사항이 확인되었으며` : '발견된 문제가 없으며'} 종합 판정은 ‘${D.verdict}’임`)}
    ${SUMMARY_NOTES(findings.length).map(ref).join('\n    ')}
    <table class="ff top sum">
      <tbody><tr><th rowspan="2" style="width:36%">종합 판정</th><th colspan="4">위험도별 발견 현황</th></tr>
      <tr>${SEV_ORDER.map(s => `<th style="width:16%">${s}</th>`).join('')}</tr>
      <tr><td class="c verdict${D.verdict === '공개 보류' ? ' red' : ''}">${D.verdict}</td>${counts.map((n, i) => `<td class="c n${i === 0 && n ? ' red' : ''}">${n}건</td>`).join('')}</tr></tbody>
    </table>${band('판정 사유 및 권고 사항', D.verdictText.split(/(?<=[가-힣])\.\s+/).map(v => li(esc(v))).join(''))}
    <table class="ff cnt"><tbody><tr><th colspan="5">점검 항목별 결과 집계</th></tr>
      <tr><th style="width:20%">전체 항목</th>${CHECK_RESULTS.map(r => `<th style="width:20%">${RESULT_LABEL[r] ?? r}</th>`).join('')}</tr>
      <tr><td class="c">${checks.length}개</td>${resultCounts.map(n => `<td class="c">${n}개</td>`).join('')}</tr>
      ${D.unchecked ? `<tr><td colspan="5">※ ${esc(D.unchecked)}</td></tr>` : ''}</tbody></table>`);
const COLS = '<colgroup><col style="width:11mm"><col><col style="width:15mm"><col style="width:15mm"></colgroup>';
first.forEach((f, i) => blocks.push(`<table class="ff pri">${COLS}<tbody>${i ? '' : `<tr><th colspan="4">우선 조치 대상 (${first.length}건)</th></tr>
      <tr><th>순번</th><th>발견 사항</th><th>위험도</th><th>난이도</th></tr>`}
      <tr><td class="c">${i + 1}</td><td><p class="t"><a href="#${f.id}">${esc(f.short ?? f.title)} (${f.id})</a></p>${li(`(예상 피해) ${esc(f.impact)}`)}</td><td class="c lv">${sev(f.severity)}</td><td class="c lv">${f.difficulty}</td></tr></tbody></table>`));

blocks.push(null, `${h3('항목별 점검 결과')}
    ${o(`인증정보 관리, 접근 권한, 결제, 개인정보 등 서비스 공개 전 확인이 필요한 ${checks.length}개 항목을 점검한 결과, ${resultCounts[0] === checks.length ? '모든 항목이 양호한 것으로 확인됨' : `${CHECK_RESULTS.map((r, i) => (resultCounts[i] ? `${RESULT_LABEL[r] ?? r} ${resultCounts[i]}개` : '')).filter(Boolean).join(', ')}로 확인됨`}`)}
    ${ref('(양호) 문제가 발견되지 않음, (취약) 조치가 필요한 문제가 확인됨')}
    ${ref('(참고) 즉시 위험하지는 않으나 개선을 권고함, (확인 필요) 제공받은 자료만으로 판단하기 어려움')}
    <table class="check">
      <thead><tr><th style="width:12mm">번호</th><th style="width:71mm">점검 항목</th><th style="width:23mm">결과</th><th>점검 내용</th></tr></thead>
      <tbody>
        ${checks.map((c, i) => `<tr><td class="c">${i + 1}</td><td>${CHECK_ITEMS[i]}</td><td class="c r${CHECK_RESULTS.indexOf(c.result)}">${RESULT_LABEL[c.result] ?? c.result}</td><td>${linkF(c.desc)}</td></tr>`).join('\n        ')}
      </tbody>
    </table>`);

// 발견 사항: 제목 띠 + ○ 문장으로 채운 표. 칸 묶음마다 만든 표를 이어 붙여서, 쪽 끝에 걸리면 묶음 단위로 다음 쪽에 이어져요
// 그림의 가로·세로(px)를 파일에서 읽어요. 크기를 미리 정해 둬야 쪽 나누기가 맞아요
const imgSize = b => {
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  for (let i = 2; i < b.length - 9; i += 2 + b.readUInt16BE(i + 2))
    if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(b[i + 1])) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
  fail('그림 크기를 읽지 못했어요. png나 jpg로 다시 저장해 주세요');
};
const SHOT_MAX = { 1: [160, 94], 2: [80, 84], 3: [53, 92] }; // 한 줄에 놓는 장수별 최대 가로·세로(mm)
const shot = (v, _, all) => {
  const buf = readFileSync(path.resolve(path.dirname(inPath), v)), [w, h] = imgSize(buf), [mw, mh] = SHOT_MAX[all.length];
  const k = Math.min(mw / w, mh / h);
  return `<img src="data:${/\.png$/i.test(v) ? 'image/png' : 'image/jpeg'};base64,${buf.toString('base64')}" alt="" style="width:${(w * k).toFixed(2)}mm;height:${(h * k).toFixed(2)}mm">`;
};
// STEP 하나가 한 묶음이에요 (쪽 끝에 걸리면 STEP 단위로 넘어가요)
const stepHtml = (g, k, all) => `<table class="ff step${k ? '' : ' s1'}${k === all.length - 1 ? ' sz' : ''}"><tbody>${k ? '' : '<tr><th>상세 설명</th></tr>'}<tr><td>${li(`STEP ${k + 1}. ${esc(g.text)}`)}${g.images ? `<div class="shots n${g.images.length}">${g.images.map(shot).join('')}</div>` : ''}${g.note ? `<p class="nt">※ ${esc(g.note)}</p>` : ''}</td></tr></tbody></table>`;
const findingHtml = (f, i, head) => [`${head}${i ? '<div class="find-gap"></div>' : ''}
    <h4 id="${f.id}">${i + 1}) ${esc(f.title)} (${f.id})</h4>
    <table class="ff top"><tbody><tr><th>점검 항목 설명</th><th style="width:21mm">위험도</th><th style="width:25mm">조치 난이도</th></tr>
    <tr><td>[${f.check}번 ${CHECK_ITEMS[f.check - 1]}]<br>${CHECK_DESC[f.check - 1]}</td><td class="c lv v${SEV_ORDER.indexOf(f.severity)}">${f.severity}</td><td class="c lv">${f.difficulty}</td></tr></tbody></table>${band('취약점 설명', li(`(취약점 내용) ${esc(f.problem)}`) + li(`(예상 피해) ${esc(f.impact)}`))}`,
  band('취약 위치 및 근거', li(`위치 : ${esc(f.where)}`) + (f.evidence ? li('기술 근거') + f.evidence.split('\n').map(v => `<p class="sub">${esc(v)}</p>`).join('') : '')),
  ...(f.steps ?? []).map(stepHtml),
  band('조치 범위', li(esc(f.fixScope)))];
blocks.push(null);
if (findings.length) {
  const head = h3('점검 결과 상세');
  findings.forEach((f, i) => blocks.push(findingHtml(f, i, i === 0 ? head : '')));
} else {
  blocks.push(`${h3('점검 결과 상세')}${o('고정 점검 항목 15개에 대한 점검 결과 발견된 문제가 없음')}`);
}

blocks.push(null, `${h2('조치 사항')}
    ${h3('의뢰인 조치 사항')}
    ${D.todo.map(t => o(esc(t))).join('\n    ')}`);
blocks.push(`${h3('후속 지원 안내')}
    ${NEXT(findings.length).map(([b, p]) => o(`(${b}) ${p}`)).join('\n    ')}
    ${o(CONTACT)}`);
blocks.push(`${h3('작성 및 검토')}
    ${o(CONFIRM)}
    <table class="sign">
      <thead><tr><th>작성</th><th>검토</th><th>발행</th></tr></thead>
      <tbody><tr><td class="c">담당 개발자</td><td class="c">책임 개발자</td><td class="c">노바링크</td></tr></tbody>
    </table>
    ${ref(`개정 이력 : ${D.history.map(h => `${h.edition}판 ${kdate(h.date)} ${esc(h.note)}`).join(' · ')}`)}`);

if (D.terms?.length) blocks.push(`${h3('용어 정의')}
    ${D.terms.map(t => kv(esc(t.term), esc(t.desc))).join('\n    ')}`);

// 휴먼명조는 한글 프로그램 폴더 안에만 있어서 파일을 직접 읽어요. 없으면 비슷한 명조로 바꿔요
const HMJ = ['C:/Program Files (x86)/Hnc', 'C:/Program Files/Hnc'].filter(d => existsSync(d))
  .flatMap(d => readdirSync(d, { recursive: true }).filter(f => /HMKMM\.TTF$/i.test(f)).map(f => path.join(d, f)))[0];
const MYEONGJO = [
  ...(HMJ ? [`url(data:font/ttf;base64,${readFileSync(HMJ).toString('base64')})`] : []),
  ...['휴먼명조', 'HY신명조', 'HYSinMyeongJo-Medium', '함초롬바탕', '바탕'].map(n => `local('${n}')`),
].join(',');

const RUN = `<header class="run"><span>${esc(D.service)}</span><span>보안 점검 결과보고서</span></header>`;

// 함수로 바꿔 넣어요 (내용에 $ 기호가 있어도 그대로 들어가게)
const html = readFileSync(path.join(HERE, 'template.html'), 'utf8')
  .replace('{{MYEONGJO}}', () => MYEONGJO)
  .replace('{{TITLE}}', () => `보안 점검 결과보고서 ${esc(D.docNo)} | 노바링크`)
  .replace('{{SHEETS}}', '');

/* ───── 그리고 쪽 나누기 → PDF ───── */

const browser = await launch();
try {
  const page = await browser.newPage();
  await page.emulateMedia({ media: 'print' });
  await page.setContent(html, { waitUntil: 'load' });
  // 글꼴이 없으면 다른 글꼴로 조용히 바뀌어 쪽 나누기가 틀어져요 → 먼저 확인
  const missing = await page.evaluate(async () => {
    const miss = [];
    for (const f of ['12pt "Doc Head"', '12pt "Doc Myeongjo"', '12pt "Doc Dotum"'])
      try { if (!(await document.fonts.load(f, '가')).length) miss.push(f); } catch { miss.push(f); }
    return miss;
  });
  if (missing.length) fail(`공문서 글꼴이 PC에 없어요. 한글 프로그램을 설치해 주세요. (${missing.join(', ')})`);

  const warn = await page.evaluate(({ COVER, TOC, blocks, RUN }) => {
    const warn = [];
    // 쪽 번호가 아래 여백으로 밀려나면 넘친 것
    const over = s => {
      const f = s.querySelector('.foot');
      return f.getBoundingClientRect().bottom > s.getBoundingClientRect().bottom - parseFloat(getComputedStyle(s).paddingBottom) + 1;
    };
    const add = html => { document.body.insertAdjacentHTML('beforeend', html); return document.body.lastElementChild; };
    const parse = html => { const t = document.createElement('template'); t.innerHTML = html; return [...t.content.childNodes]; };
    add(`<article class="sheet cover">${COVER}</article>`);
    const toc = add('<article class="sheet"><div class="body"></div></article>').firstElementChild;
    const sheets = [];
    const newSheet = () => sheets.push(add(`<article class="sheet">${RUN}<div class="body"></div><footer class="foot">- ${sheets.length + 1} -</footer></article>`));
    // 지금 쪽에 넣어 보고 넘치면 빼요
    const put = (html, last = true) => { // last: 더 나눌 수 없는 덩어리
      const s = sheets.at(-1), body = s.querySelector('.body'), nodes = parse(html), empty = !body.childNodes.length;
      body.append(...nodes);
      if (!over(s)) return true;
      if (empty && last) { warn.push(`한 쪽에 다 들어가지 않는 덩어리가 있어요: ${body.textContent.trim().slice(0, 30)}…`); return true; }
      nodes.forEach(n => n.remove());
      return false;
    };
    newSheet();
    for (const b of blocks) {
      if (b === null) { newSheet(); continue; } // 큰 제목은 새 쪽에서 시작
      const parts = [].concat(b);
      if (put(parts.join(''), parts.length === 1)) continue;
      for (const p of parts) if (!put(p)) { newSheet(); put(p); } // 발견 사항 표는 묶음 단위로 다음 쪽에 이어져요
    }
    toc.innerHTML = TOC + '<nav class="toc">' + [...document.querySelectorAll('.body h2,.body h3')].map(h =>
      `<a class="${h.tagName === 'H2' ? 'l1' : 'l2'}" href="#${h.id}"><span>${h.textContent}</span><i>${'·'.repeat(150)}</i><span>${sheets.findIndex(s => s.contains(h)) + 1}</span></a>`).join('') + '</nav>';
    return warn;
  }, { COVER, TOC, blocks, RUN });

  await page.evaluate(() => Promise.all([...document.images].map(i => i.decode())));
  const out = inPath.replace(/\.json$/i, '');
  if (wantHtml) writeFileSync(`${out}.html`, await page.content());
  await page.pdf({ path: `${out}.pdf`, format: 'A4', printBackground: true, preferCSSPageSize: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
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
