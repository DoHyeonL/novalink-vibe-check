// 마이페이지(#mypage): 진단 프로젝트 내역·상세 / 회원 정보 / 문의하기
import { BCOL, ST, GUIDES, SUPABASE_SQL, ZIP_MAX_MB, guideKey } from '../data';
import { S, me, myProjects, save, logTo, SUBMIT } from '../store';
import { view, modal, ui, need, header, render } from '../router';
import type { Project, ProjectInfo, User } from '../types';
import { esc, $, dueDay, fsize, today } from '../util';
import { fieldErr, goToError, limitTyping, phoneOnly } from '../form';
import { LIMITS, PASSWORD_RULE, checkName, checkPassword, checkPhone, looksSecret, SECRET_MSG } from '../validate';

/* ───── 프로젝트 내역 (상태별 3열 보드) ───── */

function board(ps: Project[]): string {
  const arrow = '<span class="barr" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M4.5 2.5L8 6l-3.5 3.5"/></svg></span>';
  const cols = BCOL.map(([k, l, ic], i) => {
    const its = ps.filter(p => p.status === k);
    const cards = its.map(p => {
      const d = p.refund ? `${esc(p.refund.at)} 환불` : k === 'paid' ? `${esc(p.paid)} 결제` : k === 'prep' ? `${esc(p.prep || p.paid)} 진단 시작` : `${esc(p.done || '')} 전달`;
      const b = p.refund
        ? `<button class="pill pk2" data-open="${esc(p.id)}">환불 내역 보기</button>`
        : k === 'paid'
        ? `<button class="pill pk1" data-open="${esc(p.id)}">자료 보내기</button>`
        : k === 'prep'
          ? `<button class="pill pk2" data-open="${esc(p.id)}">진행 상황 보기</button>`
          : `<button class="pill pk3" data-open="${esc(p.id)}">보고서 보기</button>`;
      return `<div class="bcard"><b>${esc(p.name)}</b><small>${d}</small>${b}</div>`;
    }).join('');
    return `<div class="bcol c${i + 1}"><div class="bh"><span class="bi"><svg viewBox="0 0 24 24" aria-hidden="true">${ic}</svg></span><b>${l}</b><em>${its.length}</em></div>${cards}${i < 2 ? arrow : ''}</div>`;
  }).join('');
  if (ps.length) return `<div class="bd">${cols}</div>`;
  return `<div class="bwrap"><div class="bd ghost" aria-hidden="true">${cols}</div><div class="bover"><b>아직 신청한 진단이 없습니다</b><p>AI로 만든 서비스, 출시 전에 실무 개발자에게 확인받아 보세요.</p><button class="btn" data-buy>110,000원에 진단 신청하기</button></div></div>`;
}

/* ───── 프로젝트 상세 ───── */

function stepper(p: Project): string {
  const on = (k: number) => ({ paid: 0, prep: 1, done: 2 })[p.status] >= k;
  const cls = (k: number) => (on(k) ? (on(k + 1) || k === 2 ? 'on' : 'half') : '');
  return `<div class="step" aria-label="진행 단계"><div class="${cls(0)}"><i></i><b>결제완료</b>${p.paid || ''}</div><div class="${cls(1)}"><i></i><b>보고서 준비중</b>${p.prep || ''}</div><div class="${cls(2)}"><i></i><b>보고서 전달완료</b>${p.done || ''}</div></div>`;
}

function detail(p: Project): string {
  const info = p.info;
  let act = '';
  if (p.refund) act = `<div class="box"><h3 style="font-size:18px">환불했습니다</h3><p style="color:var(--mut);font-size:15px;margin-top:4px">${esc(p.refund.at)}에 결제를 취소했습니다. 카드사 사정에 따라 실제 반영까지 며칠 걸릴 수 있습니다.</p></div>`;
  else if (p.status === 'paid') act = materialsForm(p);
  else if (p.hold) act = `<div class="box"><h3 style="font-size:18px">자료 보완을 기다리고 있습니다</h3><p style="color:var(--mut);font-size:15px;margin-top:4px">담당 개발자가 전화로 요청드린 내용이에요: <b>${esc(p.hold.what)}</b></p><p style="color:var(--mut);font-size:15px;margin-top:4px">보완해 주시면 진단을 이어 가요. 기다리는 동안은 전달 기한이 멈추고, 요청일(${esc(p.hold.at)})부터 7일이 지나도 보완이 없으면 계약을 끝내고 전액 환불할 수 있어요.</p></div>`;
  else if (p.status === 'prep') act = `<div class="box"><h3 style="font-size:18px">실무 개발자가 진단하고 있습니다</h3><p style="color:var(--mut);font-size:15px;margin-top:4px">보고서가 준비되면 담당 개발자가 전화로 알려 드립니다. <b>${esc(dueDay(p.prep || p.paid, p.paused))}</b>까지 전달해 드립니다.</p></div>`;
  else if (p.status === 'done') act = `<div class="box" style="border:2px solid var(--ink)"><h3 style="font-size:18px">진단 보고서가 도착했습니다</h3><p style="color:var(--mut);font-size:15px;margin-top:4px">출시 판단과 우선순위별 문제 목록을 확인해 보세요.</p>
    <div class="cta" style="margin-top:18px">${p.report ? `<a class="btn" href="${reportUrl(p.id)}" target="_blank" rel="noopener" data-rpt>보고서 보기</a><a class="btn lm" href="${reportUrl(p.id)}?download=1" data-rpt="dl">PDF 내려받기</a>` : '<p style="color:var(--mut)">보고서 파일을 준비하고 있습니다.</p>'}</div>
    <div class="brief"><span class="bri" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg></span><div><b>진단 결과 브리핑 전화가 갑니다</b><p>고객님의 프로젝트를 직접 진단한 실무 개발자가 <b>1:1로 진단 결과를 브리핑</b>해 드립니다. 보고서를 보며 궁금하셨던 기술적인 질문은 이때 편하게 물어봐 주세요.</p><p>브리핑은 보고서 전달 후 30일 안에 <b>1회 무료</b>로 진행되며, <b>070</b>으로 시작하는 번호로 연락드립니다. 꼭 받아 주세요.</p></div></div></div>`;
  return `<button class="lnk" data-act="back" style="font-size:15px">← 진단 프로젝트 내역</button>
  <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;align-items:center;margin-top:12px"><h2 style="font-size:26px">${esc(p.name)}</h2><span class="badge ${ST[p.status][1]}">${ST[p.status][0]}</span></div>
  ${stepper(p)}${act}
  <div class="box"><h3 style="font-size:17px;margin-bottom:14px">주문 정보</h3><dl class="kv">${rows([
    ['주문번호', p.id], ['결제일', p.paid], ['결제 금액', '121,000원 (VAT 포함)'], ['결제 수단', p.method],
    ['서비스 주소', p.svcUrl], ['서비스 상태', p.stage], ['사용 도구', (p.tools || []).join(', ') || '-'],
    ['걱정되는 점', [(p.worries || []).join(', '), p.note].filter(Boolean).join(' / ')],
  ])}</dl></div>
  ${info ? `<div class="box"><h3 style="font-size:17px;margin-bottom:14px">제출한 자료</h3><dl class="kv">${rows(infoRows(info))}</dl></div>` : ''}`;
}

/** [이름, 값] 줄 → <dt><dd> (빈 값은 줄째 뺌) */
const rows = (r: [string, string | undefined][]): string => r.filter(x => x[1]).map(x => `<dt>${x[0]}</dt><dd>${esc(x[1])}</dd>`).join('');

/** 제출한 자료 요약 (마이페이지 상세 · 관리자 상세 공통). 점검용 계정 비밀번호는 여기 보이지 않음 */
export function infoRows(i: ProjectInfo): [string, string | undefined][] {
  return [
    ['코드', i.code === 'zip' ? `${i.zip?.name} (${fsize(i.zip?.size || 0)})` : i.code === 'git' ? i.repo : '코드 없이 서비스 주소만'],
    ['진단할 주소', i.url],
    ['DB 구조', i.db === 'supabase' ? (i.dbText ? 'Supabase 구조 제출' : 'Supabase (결과 미제출)') : i.db === 'firebase' ? (i.dbText ? 'Firebase 규칙 제출' : 'Firebase (규칙 미제출)') : '없음·모름'],
    ['점검용 계정', i.accounts ? '제출함 (진단이 끝나면 삭제해 주세요)' : undefined],
  ];
}

/* ───── 자료 보내기 (결제완료 상태) ─────
   박스 하나 안에: 경고 → 1 코드(도구별 내보내기 안내 + 보내는 방법 3가지) → 2 DB 구조 → 3 점검용 계정 → 환불 불가 확인
   보내는 방법·DB 종류에 따라 보이는 칸은 CSS(:has)로 바뀜 */
const radios = (name: string, arr: [string, string][], on: string) =>
  `<div class="chips">${arr.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}"${v === on ? ' checked' : ''}>${l}</label>`).join('')}</div>`;

function materialsForm(p: Project): string {
  const keys = [...new Set((p.tools?.length ? p.tools : ['기타']).map(guideKey))];
  const guides = keys.map((k, i) => {
    const [t, steps, note] = GUIDES[k];
    return `<details class="gd"${i ? '' : ' open'}><summary>${t}에서 코드 내보내기</summary><ol>${steps.map(x => `<li>${x}</li>`).join('')}</ol><p class="hint">${note}</p></details>`;
  }).join('');
  const db = (p.tools || []).includes('Lovable') ? 'supabase' : 'no';
  return `<div class="box mt-box" style="border:2px solid var(--ink)"><h3 class="mt-h">프로젝트 자료를 보내 주세요</h3><p class="mt-lead">결제 때 적어 주신 서비스 정보는 받았습니다. 이제 코드와 DB 구조만 보내 주시면 됩니다. 없으면 건너뛰어도 진단은 가능합니다.</p>
  <p class="mt-warn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17h.01"/></svg><span><b>비밀번호, API 키(sk-로 시작하는 긴 문자 등), .env 파일은 어디에도 적거나 올리지 마세요.</b> 진단에 필요하지 않습니다.</span></p>
  <form id="ff" class="mf" novalidate>
  <div class="qg"><h3 class="qn"><i>1</i>코드 보내기</h3><p class="hint">주문할 때 고른 도구(${esc((p.tools || []).join(', ') || '기타')})에 맞춘 방법입니다.</p>
   ${guides}
   <label>보내는 방법</label>${radios('cm', [['zip', 'ZIP 파일 올리기'], ['git', 'GitHub 주소 알려 주기'], ['none', '코드 없이 주소만으로 진단']], 'zip')}
   <div class="sub s-zip"><label class="drop" for="m4"><span id="m4t">.zip 파일을 골라 주세요 (${ZIP_MAX_MB}MB까지)</span><input id="m4" type="file" accept=".zip,application/zip"></label><p class="err" id="e-m4" role="alert"></p><p class="hint">.env 파일과 node_modules 폴더는 빼고 압축해 주세요.</p></div>
   <div class="sub s-git"><label for="m5">GitHub 저장소 주소</label><input id="m5" type="text" placeholder="github.com/아이디/저장소이름"><p class="err" id="e-m5" role="alert"></p><p class="hint">비공개 저장소라면 제출 후 초대할 계정을 안내해 드립니다. 개인 저장소 초대는 수정 권한까지 함께 열리니, 진단이 끝나면 꼭 초대를 해제해 주세요.</p></div>
   <div class="sub s-none"><p class="hint">서비스 주소만으로 밖에서 보이는 문제를 진단합니다. 코드가 있으면 훨씬 많은 문제를 찾을 수 있어요.</p><label for="m1">서비스 주소</label><input id="m1" type="url" inputmode="url" value="${esc(p.svcUrl || '')}" placeholder="https://"><p class="err" id="e-m1" role="alert"></p></div></div>
  <div class="qg"><h3 class="qn"><i>2</i>DB 구조 보내기 <span class="opt">선택</span></h3><p class="hint">실제 회원 데이터가 아니라, 어떤 표가 있고 누가 볼 수 있게 설정됐는지만 받습니다.</p>
   <label>어떤 DB를 쓰나요?</label>${radios('db', [['supabase', 'Supabase'], ['firebase', 'Firebase'], ['no', '없음·모르겠어요']], db)}
   <div class="sub s-sb"><ol class="steps"><li>supabase.com에서 프로젝트를 열고 왼쪽 메뉴의 <b>SQL Editor</b>를 누릅니다.</li><li>아래 내용을 복사해 붙여 넣고 <b>Run</b>을 누릅니다. 데이터는 바뀌지 않습니다.</li><li>나온 결과를 복사해 아래 칸에 붙여 넣습니다.</li></ol>
    <div class="sql"><p><span>SQL Editor에 붙여 넣을 내용</span><button type="button" class="cpy" data-act="copySql">복사</button></p><pre>${esc(SUPABASE_SQL)}</pre></div>
    <label for="m6">실행 결과 붙여 넣기</label><textarea id="m6" placeholder='{"tables": [...] 로 시작하는 결과'></textarea><p class="err" id="e-m6" role="alert"></p>
    <p class="hint">Settings → API 화면의 service_role 키는 절대 붙여 넣지 마세요.</p></div>
   <div class="sub s-fb"><ol class="steps"><li>Firebase 콘솔에서 Firestore Database, Storage, Realtime Database를 차례로 엽니다.</li><li>쓰는 것마다 <b>규칙(Rules)</b> 탭의 내용을 복사해, 이름과 함께 아래 칸에 붙여 넣습니다.</li></ol>
    <label for="m7">규칙 붙여 넣기</label><textarea id="m7" placeholder="[Firestore]&#10;rules_version = '2'; ..."></textarea><p class="err" id="e-m7" role="alert"></p></div>
   <div class="sub s-no"><p class="hint">괜찮습니다. 코드 안에 DB 구조가 들어 있는 경우가 많아, 코드로 확인합니다.</p></div></div>
  <div class="qg"><h3 class="qn"><i>3</i>점검용 계정 <span class="opt">선택</span></h3><p class="hint">로그인이 있는 서비스라면, 점검용으로 <b>새로 만든</b> 계정 2개를 알려 주세요. 평소 쓰는 계정은 안 됩니다. 진단이 끝나면 삭제해 주세요.</p>
   <label for="m8">점검용 계정</label><textarea id="m8" placeholder="계정1: test1@example.com / 점검용 비밀번호&#10;계정2: test2@example.com / 점검용 비밀번호"></textarea><p class="err" id="e-m8" role="alert"></p></div>
  <label class="cb" style="margin-top:24px"><input type="checkbox" id="fa"><span>자료를 제출하면 진단이 시작되어 환불할 수 없다는 것을 확인했습니다.</span></label><p class="err" id="e-fa" role="alert"></p>
  <button class="btn" style="margin-top:12px">자료 제출하고 진단 시작</button></form></div>`;
}

/** 자료 보내기 폼 연결: ZIP 고르기(브라우저에서 먼저 검사) · 제출 */
function bindMaterials(p: Project): void {
  const ff = document.getElementById('ff') as HTMLFormElement | null;
  if (!ff) return;
  const m4 = $<HTMLInputElement>('m4');
  /** 고른 ZIP 검사: 형식·용량·.env (올리기 전에 이유 안내) */
  const zipProblem = (f: File | undefined): string =>
    !f ? '코드 .zip 파일을 골라 주세요.'
      : /(^|\/)\.env/i.test(f.name) ? '.env 파일은 올리지 마세요. 비밀값이 들어 있는 파일입니다.'
      : !/\.zip$/i.test(f.name) ? '.zip 파일만 올릴 수 있습니다. 폴더를 압축해서 올려 주세요.'
      : f.size > ZIP_MAX_MB * 1048576 ? `파일이 ${fsize(f.size)}입니다. ${ZIP_MAX_MB}MB까지 올릴 수 있으니 node_modules 폴더를 빼고 다시 압축해 주세요.`
      : '';
  m4.onchange = () => {
    const f = m4.files?.[0], bad = zipProblem(f);
    $('m4t').textContent = f && !bad ? `${f.name} · ${fsize(f.size)}` : `.zip 파일을 골라 주세요 (${ZIP_MAX_MB}MB까지)`;
    m4.closest('.drop')!.classList.toggle('on', !!f && !bad);
    fieldErr(m4, f ? bad : '');
    if (bad) m4.value = '';
  };

  /* 검사: 오류는 각 칸 바로 아래에(진단 신청과 같은 방식). 제출하기를 누르면 모두 보여 주고 첫 오류 칸으로 스크롤·커서 이동,
     한 번 누른 뒤에는 고치는 대로 다시 검사. 보내는 방법·DB 종류에 따라 보이는 칸만 검사 (서버 routes/orders.ts 와 같은 규칙) */
  const v = (id: string) => $<HTMLInputElement>(id).value.trim();
  const fd = () => new FormData(ff);
  const shown = (id: string, need: string) => fd().get(id === 'm6' || id === 'm7' ? 'db' : 'cm') === need;
  const secret = (s: string) => (looksSecret(s) ? SECRET_MSG : '');
  const checks: [HTMLElement, () => string][] = [
    [m4, () => (shown('m4', 'zip') ? zipProblem(m4.files?.[0]) : '')],
    [$('m5'), () => !shown('m5', 'git') ? '' : !v('m5') ? 'GitHub 저장소 주소를 적어 주세요.' : v('m5').length > 500 ? '주소는 500자까지 쓸 수 있습니다.' : secret(v('m5'))],
    [$('m1'), () => !v('m1') ? (shown('m1', 'none') ? '코드 없이 진단하려면 서비스 주소가 필요합니다.' : '') : v('m1').length > 500 ? '주소는 500자까지 쓸 수 있습니다.' : secret(v('m1'))],
    [$('m6'), () => !shown('m6', 'supabase') ? '' : v('m6').length > 200000 ? 'DB 구조는 20만 자까지 붙여 넣을 수 있습니다.' : secret(v('m6'))],
    [$('m7'), () => !shown('m7', 'firebase') ? '' : v('m7').length > 200000 ? 'DB 규칙은 20만 자까지 붙여 넣을 수 있습니다.' : secret(v('m7'))],
    [$('m8'), () => (v('m8').length > 1000 ? '점검용 계정은 1,000자까지 쓸 수 있습니다.' : '')], // 비밀번호를 받는 칸이라 비밀값 검사 안 함
    [$('fa'), () => ($<HTMLInputElement>('fa').checked ? '' : '환불 안내를 확인하고 체크해 주세요.')],
  ];
  let tried = false;
  const validate = (): HTMLElement | null => {
    let first: HTMLElement | null = null;
    for (const [el, rule] of checks) {
      const m = rule();
      fieldErr(el, m);
      if (m && !first) first = el;
    }
    return first;
  };
  ff.addEventListener('input', () => { if (tried) validate(); });
  ff.addEventListener('change', e => { if (tried && e.target !== m4) validate(); });

  ff.onsubmit = e => {
    e.preventDefault();
    tried = true;
    const bad = validate();
    // 파일 칸은 화면에 숨겨져 있어(커스텀 상자) 상자로 이동
    if (bad === m4) { (m4.closest('.drop') as HTMLElement).scrollIntoView({ block: 'center' }); m4.focus({ preventScroll: true }); return; }
    if (bad) return goToError(bad);
    const f = fd();
    const cm = f.get('cm') as ProjectInfo['code'], db = f.get('db') as ProjectInfo['db'];
    const dbText = db === 'supabase' ? v('m6') : db === 'firebase' ? v('m7') : '';
    const file = m4.files?.[0];
    p.info = {
      code: cm,
      zip: cm === 'zip' && file ? { name: file.name, size: file.size } : undefined,
      repo: cm === 'git' ? v('m5') : undefined,
      url: v('m1') || p.svcUrl || undefined,
      db, dbText: dbText || undefined, accounts: v('m8') || undefined,
    };
    p.status = 'prep';
    p.prep = today();
    logTo(p, SUBMIT);
    save();
    render();
  };
}

/** 보고서 파일 주소 (서버 server/src/routes/orders.ts). 기본은 브라우저에서 열기, ?download=1 은 내려받기 */
const reportUrl = (id: string): string => `/api/orders/${encodeURIComponent(id)}/report`;

/* 데모(브라우저 안 저장)에는 실제 파일이 없어, 보고서 대신 한 쪽짜리 예시 PDF를 만들어 새 탭에서 열거나 내려받음.
   화면을 서버에 연결하면 DEMO를 false로 → 링크가 그대로 서버의 보고서를 엶(새 탭의 브라우저 PDF 화면 오른쪽 위에 저장 버튼) */
const DEMO = true;
function demoPdf(): string {
  const body = 'BT /F1 20 Tf 72 740 Td (Novalink demo report) Tj 0 -32 Td /F1 12 Tf (The real report PDF opens here.) Tj ET';
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>',
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>', '<</Length ' + body.length + '>>stream\n' + body + '\nendstream'];
  let pdf = '%PDF-1.4\n';
  const at: number[] = [];
  objs.forEach((o, i) => { at.push(pdf.length); pdf += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const x = pdf.length;
  pdf += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')
    + 'trailer\n<</Size ' + (objs.length + 1) + '/Root 1 0 R>>\nstartxref\n' + x + '\n%%EOF';
  return URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
}
function bindReport(p: Project): void {
  if (!DEMO || !p.report) return;
  view.querySelectorAll<HTMLAnchorElement>('[data-rpt]').forEach(a => (a.onclick = e => {
    e.preventDefault();
    const u = demoPdf();
    if (a.dataset.rpt === 'dl') { const d = document.createElement('a'); d.href = u; d.download = p.report!.name; d.click(); }
    else window.open(u, '_blank', 'noopener');
  }));
}

/* ───── 문의하기 ───── */

function inquiry(): string {
  const ico: Record<string, string> = {
    tel: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
    kakao: '<path d="M12 4C7 4 3 7.1 3 11c0 2.5 1.7 4.7 4.3 6L6.5 21l4.2-2.8c.4 0 .9.1 1.3.1 5 0 9-3.1 9-7s-4-7.3-9-7.3z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/>',
  };
  const ib = (k: string, t: string, act: string) => `<button class="qb" data-act="${act}"><span class="qi"><svg viewBox="0 0 24 24" aria-hidden="true">${ico[k]}</svg></span><b>${t}</b></button>`;
  return `<h1 style="font-size:28px">문의하기</h1>
  <div class="box qbox"><h2>결제·일반 문의</h2><p class="qd">결제, 환불, 진행 일정 같은 <b>간단한 문의만</b> 가능합니다.</p>
   <div class="qrow">${ib('tel', '전화 문의', 'qtel')}${ib('kakao', '1:1 카톡 문의', 'qkakao')}${ib('mail', '1:1 이메일 문의', 'qmail')}</div><div id="qmsg"></div></div>`;
}

/* ───── 회원 탈퇴 ─────
   약관 제4조: 진행 중인 진단(결제완료·보고서 준비중)이 있으면 끝나거나 환불된 뒤에 탈퇴
   실서비스(서버)에서 할 일: 비밀번호 다시 확인 → 회원 정보 즉시 삭제, 로그인 끊기,
   결제·환불 기록은 전자상거래법에 따라 5년 따로 보관(그 밖의 용도로 안 씀), 남은 진단 자료가 있으면 파기 */

/** 아직 끝나지 않은 진단 */
const ongoing = (ps: Project[]) => ps.filter(p => !p.refund && p.status !== 'done');

function withdraw(u: User, ps: Project[]): string {
  const open = ongoing(ps);
  const head = '<button class="lnk" data-tab="account" style="font-size:15px">← 회원 정보</button><h1 style="font-size:28px;margin-top:12px">회원 탈퇴</h1>';
  if (open.length) return `${head}<div class="box" style="max-width:560px"><h2 style="font-size:18px">진행 중인 진단이 있어 지금은 탈퇴할 수 없습니다</h2>
    <p style="color:var(--mut);font-size:15px;margin-top:6px">진단이 끝나거나 환불된 뒤에 탈퇴할 수 있습니다. 환불은 문의하기로 요청해 주세요.</p>
    <ul class="wd">${open.map(p => `<li>${esc(p.name)} · ${ST[p.status][0]}</li>`).join('')}</ul>
    <button class="btn sm" style="margin-top:20px" data-tab="projects">진단 프로젝트 내역 보기</button></div>`;
  return `${head}<form id="wf" novalidate style="max-width:560px">
    <ul class="wd"><li>이름, 이메일, 휴대폰 번호는 바로 지워집니다. 같은 이메일로 다시 가입하면 새 계정이 됩니다.</li>
    <li>신청 내역과 진단 보고서를 더 이상 볼 수 없습니다. 필요한 보고서는 탈퇴 전에 저장해 주세요.</li>
    <li>결제·환불 기록은 전자상거래법에 따라 5년 동안 따로 보관한 뒤 지웁니다.</li></ul>
    <input type="email" autocomplete="username" value="${esc(u.email)}" hidden>
    <label for="wp">비밀번호 확인</label><input id="wp" type="password" autocomplete="current-password"><p class="err" id="e-wp"></p>
    <label class="cb" style="margin-top:16px"><input type="checkbox" id="wc"><span>위 내용을 확인했으며 탈퇴에 동의합니다.</span></label><p class="err" id="e-wc"></p>
    <button class="btn" style="margin-top:20px">탈퇴하기</button></form>`;
}

function bindWithdraw(u: User): void {
  const f = document.getElementById('wf') as HTMLFormElement | null;
  if (!f) return;
  limitTyping($<HTMLInputElement>('wp'), LIMITS.password);
  f.onsubmit = e => {
    e.preventDefault();
    const wp = $<HTMLInputElement>('wp'), wc = $<HTMLInputElement>('wc');
    const m1 = !wp.value ? '비밀번호를 입력해 주세요.' : wp.value !== u.pw ? '비밀번호가 맞지 않습니다.' : '';
    const m2 = wc.checked ? '' : '안내를 확인하고 체크해 주세요.';
    fieldErr(wp, m1);
    fieldErr(wc, m2);
    if (m1 || m2) { goToError(m1 ? wp : wc); return; }
    // 데모: 회원 정보만 지우고, 신청·결제 기록(S.projects)은 관리자 화면의 보관 기록으로 남김
    S.users = S.users.filter(x => x !== u);
    S.session = null;
    ui.tab = 'projects';
    save();
    header();
    view.innerHTML = '<div class="auth" style="text-align:center"><h1>탈퇴했습니다</h1><p style="color:var(--mut);margin-top:8px">그동안 노바링크를 이용해 주셔서 감사합니다.</p><button class="btn full" style="margin-top:24px" data-route="home">홈으로</button></div>';
  };
}

/* ───── 마이페이지 틀 ───── */

export function mypage(): void {
  if (!need('mypage')) return;
  const u = me()!, ps = myProjects();
  let body: string;
  if (ui.tab === 'inquiry') body = inquiry();
  else if (ui.tab === 'account') body = `<h1 style="font-size:28px">회원 정보</h1><form id="af" novalidate style="max-width:440px"><label for="an">이름</label><input id="an" type="text" autocomplete="name" value="${esc(u.name)}"><p class="err" id="e-an"></p><label for="ae">이메일</label><input id="ae" type="email" value="${esc(u.email)}" disabled><label for="ap">휴대폰 번호</label><input id="ap" type="tel" autocomplete="tel-national" inputmode="numeric" value="${esc(u.phone)}"><p class="err" id="e-ap"></p><button class="btn" style="margin-top:20px">저장</button><div id="am"></div></form>
  <h2 style="font-size:20px;margin-top:56px">비밀번호 바꾸기</h2><form id="pf" novalidate style="max-width:440px"><input type="email" autocomplete="username" value="${esc(u.email)}" hidden>
  <label for="pc">지금 비밀번호</label><input id="pc" type="password" autocomplete="current-password"><p class="err" id="e-pc"></p>
  <label for="pn1">새 비밀번호</label><input id="pn1" type="password" autocomplete="new-password" aria-describedby="h-pn1"><p class="hint" id="h-pn1">${PASSWORD_RULE}</p><p class="err" id="e-pn1"></p>
  <label for="pn2">새 비밀번호 확인</label><input id="pn2" type="password" autocomplete="new-password"><p class="err" id="e-pn2"></p>
  <button class="btn" style="margin-top:20px">비밀번호 바꾸기</button><div id="pm"></div></form>
  <p style="margin-top:56px"><button class="lnk" data-tab="withdraw" style="font-size:14px;color:var(--mut);padding:4px 0">회원 탈퇴</button></p>`;
  else if (ui.tab === 'withdraw') body = withdraw(u, ps);
  else if (ui.sel && ps.find(p => p.id === ui.sel)) body = detail(ps.find(p => p.id === ui.sel)!);
  else body = `<h1 style="font-size:28px">진단 프로젝트 내역</h1>
  ${board(ps)}
  ${u.email === 'demo@novalink.kr' ? '<p class="fine">데모 계정의 프로젝트는 진행 상태를 보여 주기 위한 샘플입니다.</p>' : ''}`;
  const tab = ui.tab;
  view.innerHTML = `<div class="wrap app"><nav class="side" aria-label="마이페이지 메뉴"><p style="font-size:14px;color:var(--mut);padding:0 14px 10px">${esc(u.name)}님</p>
  <button class="${tab === 'projects' ? 'on' : ''}" data-tab="projects">진단 프로젝트 내역</button><button class="${tab === 'account' || tab === 'withdraw' ? 'on' : ''}" data-tab="account">회원 정보</button><button class="${tab === 'inquiry' ? 'on' : ''}" data-tab="inquiry">문의하기</button><button data-buy>새 진단 신청</button><button data-act="logout">로그아웃</button></nav>
  <section class="main">${body}</section></div>`;

  // 자료 보내기 폼 (결제완료 상태의 상세 화면)
  const sel = ps.find(x => x.id === ui.sel);
  if (sel && document.getElementById('ff')) bindMaterials(sel);
  if (sel) bindReport(sel);
  if (ui.tab === 'withdraw') bindWithdraw(u);

  // 비밀번호 바꾸기: 지금 비밀번호 확인 → 가입과 같은 규칙 (실서비스: POST /api/auth/password, 다른 기기 로그인은 끊김)
  const pf = document.getElementById('pf') as HTMLFormElement | null;
  if (pf) {
    const pc = $<HTMLInputElement>('pc'), p1 = $<HTMLInputElement>('pn1'), p2 = $<HTMLInputElement>('pn2');
    [pc, p1, p2].forEach(x => limitTyping(x, LIMITS.password));
    pf.onsubmit = e => {
      e.preventDefault();
      const r = checkPassword(p1.value);
      const errs: [HTMLInputElement, string][] = [
        [pc, !pc.value ? '지금 비밀번호를 입력해 주세요.' : pc.value !== u.pw ? '지금 비밀번호가 맞지 않습니다.' : ''],
        [p1, !r.ok ? r.msg : p1.value === pc.value ? '지금 비밀번호와 다른 비밀번호로 만들어 주세요.' : ''],
        [p2, !p2.value ? '새 비밀번호를 한 번 더 입력해 주세요.' : p1.value !== p2.value ? '비밀번호가 서로 다릅니다.' : ''],
      ];
      errs.forEach(([el, m]) => fieldErr(el, m));
      $('pm').innerHTML = '';
      const bad = errs.find(([, m]) => m);
      if (bad) { goToError(bad[0]); return; }
      u.pw = p1.value;
      save();
      pf.reset();
      $('pm').innerHTML = '<p class="ok">비밀번호를 바꿨습니다. 다른 기기에서는 다시 로그인해야 합니다.</p>';
    };
  }

  // 회원 정보 저장: 회원가입과 같은 규칙(validate.ts)을 통과한 정리된 값만 저장
  const af = document.getElementById('af') as HTMLFormElement | null;
  if (af) {
    limitTyping($<HTMLInputElement>('an'), LIMITS.name);
    phoneOnly($<HTMLInputElement>('ap'));
  }
  if (af) af.onsubmit = e => {
    e.preventDefault();
    const an = $<HTMLInputElement>('an'), ap = $<HTMLInputElement>('ap');
    const rn = checkName(an.value), rp = checkPhone(ap.value);
    fieldErr(an, rn.ok ? '' : rn.msg);
    fieldErr(ap, rp.ok ? '' : rp.msg);
    $('am').innerHTML = '';
    if (!rn.ok || !rp.ok) {
      goToError(!rn.ok ? an : ap);
      return;
    }
    an.value = u.name = rn.value;
    ap.value = u.phone = rp.value;
    save();
    header();
    $('am').innerHTML = '<p class="ok">저장되었습니다.</p>';
  };
}
