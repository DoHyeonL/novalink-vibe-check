// 관리자(#admin): 신청 목록 → 신청 상세(보고서 올리기·자료 파기·환불)
// 하는 일은 네 가지뿐: 신청과 자료 보기 / 보고서 올리고 전달 / 진단 자료 파기 / 환불 처리
//
// 실서비스(서버)에서 반드시 지킬 것
// - 관리자 여부는 서버가 로그인 토큰으로 판단. 이 화면의 확인(me().admin)은 화면 보여 주기용일 뿐 보안이 아니에요
// - 상태 변경·환불·파기는 서버 API에서 권한을 다시 확인하고, 처리 기록(log)도 서버가 남겨요
// - 환불은 나이스페이 취소 API를 서버에서 호출한 뒤 성공했을 때만 기록
// - 보고서 파일은 비공개 저장소에 두고, 본인·관리자만 열 수 있는 짧은 만료 주소로 보여 줘요
import { S, me, save, logTo } from '../store';
import { view, ui, need, render } from '../router';
import type { Project, User } from '../types';
import { esc, $, today, dueDay, fsize, parseDay, fmtDay } from '../util';

/** 보고서 파일 한도 (PDF만). 넘으면 올리기 전에 막고 이유를 알려 줘요 */
const REPORT_MAX = 20 * 1024 * 1024;
/** 진단 자료 파기 기한: 보고서 전달 후 14일 (약관 제8조) */
const PURGE_DAYS = 14;
const DOC_ICON = '<svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>';
const REFUND_REASONS = ['고객 요청 (자료 제출 전)', '보고서 전달 기한(7영업일) 초과', '회사 사정으로 진단 불가', '자료 보완 요청에 7일 동안 응답 없음', '약속한 내용과 다르게 진단함'];

type Row = { email: string; p: Project; user?: User };

const rows = (): Row[] =>
  Object.entries(S.projects)
    .flatMap(([email, ps]) => ps.map(p => ({ email, p, user: S.users.find(u => u.email === email) })))
    .sort((a, b) => b.p.paid.localeCompare(a.p.paid));

/** 목록 탭: 이름, 해당하는지 */
const TABS: [string, string, (p: Project) => boolean][] = [
  ['prep', '진단 중', p => !p.refund && p.status === 'prep'],
  ['paid', '자료 대기', p => !p.refund && p.status === 'paid'],
  ['done', '전달완료', p => !p.refund && p.status === 'done'],
  ['refund', '환불', p => !!p.refund],
  ['all', '전체', () => true],
];

/** 오늘부터 날짜까지 남은 날 (지났으면 음수) */
const daysLeft = (day: string) => {
  const t = parseDay(today()).getTime();
  return Math.round((parseDay(day).getTime() - t) / 86400000);
};
const purgeDue = (p: Project) => {
  const d = parseDay(p.done!);
  d.setDate(d.getDate() + PURGE_DAYS);
  return fmtDay(d);
};
/** 기한 표시: D-3 / 오늘까지 / 2일 지남(빨강) */
const dday = (day: string, label: string) => {
  const n = daysLeft(day);
  const txt = n > 0 ? `D-${n}` : n === 0 ? '오늘까지' : `${-n}일 지남`;
  return `<span class="${n < 0 ? 'late' : n <= 1 ? 'soon' : ''}">${label} ${esc(day)} · ${txt}</span>`;
};

/** 목록 한 줄의 "다음 할 일" */
function next(p: Project): string {
  if (p.refund) return `<span class="mut">${esc(p.refund.at)} 환불</span>`;
  if (p.status === 'paid') return '<span class="mut">고객 자료를 기다리는 중</span>';
  if (p.status === 'prep') return dday(dueDay(p.prep!), '전달 기한');
  if (p.purged) return `<span class="mut">${esc(p.purged)} 자료 파기함</span>`;
  return dday(purgeDue(p), '자료 파기');
}

const stateName = (p: Project) => (p.refund ? '환불' : { paid: '결제완료', prep: '보고서 준비중', done: '보고서 전달완료' }[p.status]);

function list(): string {
  const all = rows();
  const tab = TABS.find(t => t[0] === ui.adTab) || TABS[0];
  const shown = all.filter(r => tab[2](r.p));
  const tabs = TABS.map(([k, l, f]) => `<button class="${k === tab[0] ? 'on' : ''}" data-adtab="${k}">${l}<em>${all.filter(r => f(r.p)).length}</em></button>`).join('');
  const body = shown.length
    ? shown.map(({ email, p, user }) => `<tr data-adopen="${esc(p.id)}" tabindex="0">
        <td class="mono">${esc(p.id)}</td>
        <td><b>${esc(p.name)}</b></td>
        <td>${esc(p.applicant?.name || user?.name || '-')}<small>${esc(email)}${user ? '' : ' · 탈퇴'}</small></td>
        <td>${esc(p.paid)}</td>
        <td>${next(p)}</td></tr>`).join('')
    : '<tr><td colspan="5" class="empty">해당하는 신청이 없습니다.</td></tr>';
  return `<h1>신청 관리</h1>
  <nav class="ad-tabs" aria-label="상태별 보기">${tabs}</nav>
  <div class="ad-table"><table><thead><tr><th>주문번호</th><th>프로젝트</th><th>고객</th><th>결제일</th><th>다음 할 일</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

function detail(r: Row): string {
  const { p, email, user } = r;
  const a = p.applicant;
  const info = p.info;
  const kv = (rows: [string, string][]) => `<dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
  const link = (v?: string) => (v ? (/^https?:\/\//.test(v) ? `<a href="${esc(v)}" target="_blank" rel="noopener noreferrer">${esc(v)}</a>` : esc(v)) : '-');

  // 오른쪽: 지금 상태에서 할 일 하나
  let act: string;
  if (p.refund) {
    act = `<h2>환불 완료</h2><p class="mut">${esc(p.refund.at)} · ${esc(p.refund.reason)}</p>`;
  } else if (p.status === 'paid') {
    act = `<h2>고객 자료를 기다리고 있습니다</h2><p class="mut">결제 ${esc(p.paid)}. 고객이 자료를 내면 진단 중으로 바뀝니다.</p>${refundForm()}`;
  } else if (p.status === 'prep') {
    act = `<h2>보고서 올리기</h2><p>${dday(dueDay(p.prep!), '전달 기한')}</p>
    <form id="rpf" novalidate>
    <label class="drop" id="drop" for="rpfile"><input id="rpfile" type="file" accept="application/pdf,.pdf" aria-describedby="e-rpfile">
      <span class="drop-i" aria-hidden="true">${DOC_ICON}</span><b>보고서 PDF를 끌어다 놓거나<br>눌러서 고르세요</b><small>PDF 한 개 · 20MB까지</small></label>
    <div class="drop-f" id="dropf" hidden><span class="drop-i" aria-hidden="true">${DOC_ICON}</span><div><b id="dropn"></b><small id="drops"></small></div><button type="button" class="drop-x" id="dropx">지우기</button></div>
    <p class="err" id="e-rpfile"></p>
    <button class="btn full" style="margin-top:16px">올리고 고객에게 전달</button>
    <p class="mut sm">전달하면 고객 마이페이지에 보고서가 열리고 이메일·알림톡으로 안내됩니다.</p></form>${refundForm()}`;
  } else if (p.purged) {
    act = `<h2>처리 끝</h2><p class="mut">${esc(p.done)} 보고서 전달, ${esc(p.purged)} 진단 자료 파기.</p>`;
  } else {
    act = `<h2>진단 자료 파기</h2><p>${dday(purgeDue(p), '파기 기한')}</p>
    <form id="pgf" novalidate><label class="cb"><input type="checkbox" id="pgc"><span>저장소 접근 권한을 반납했고, 받은 파일과 접근 정보를 지웠습니다.</span></label><p class="err" id="e-pgc"></p>
    <button class="btn full" style="margin-top:16px">파기 처리</button>
    <p class="mut sm">파기하면 제출 자료가 지워지고, 고객에게 파기 일시와 권한 회수 방법을 안내합니다.</p></form>`;
  }

  return `<button class="lnk back" data-adback>← 신청 목록</button>
  <div class="ad-h"><h1>${esc(p.name)}</h1><span class="badge s-${p.refund ? 'paid' : p.status}">${stateName(p)}</span></div>
  <div class="ad-grid"><div>
    <section><h2>고객</h2>${kv([
      ['이름', esc(a?.name || user?.name || '-')],
      ['이메일', esc(a?.email || email)],
      ['휴대폰', esc(a?.phone || user?.phone || '-')],
      ['회원 상태', user ? '가입 중' : '탈퇴 (결제 기록만 보관)'],
    ])}</section>
    <section><h2>주문</h2>${kv([
      ['주문번호', `<span class="mono">${esc(p.id)}</span>`],
      ['결제일', esc(p.paid)],
      ['결제 금액', '121,000원 (VAT 포함)'],
      ['결제 수단', esc(p.method)],
      ['증빙', esc(p.tax || '-')],
      ['사용 도구', esc((p.tools || []).join(', ') || '-')],
      ['배포 여부', esc(p.deploy || '-')],
    ])}</section>
    <section><h2>제출 자료</h2>${p.purged ? `<p class="mut">${esc(p.purged)}에 파기했습니다.</p>` : info ? kv([
      ['자료 제출일', esc(p.prep || '-')],
      ['배포 주소', link(info.url)],
      ['저장소·링크', link(info.repo)],
      ['외부 서비스', esc(info.svc || '-')],
      ['걱정되는 점', esc(info.worry || '-')],
    ]) : '<p class="mut">아직 제출하지 않았습니다.</p>'}</section>
    ${p.report ? `<section><h2>보고서</h2>${kv([['파일', esc(p.report.name)], ['크기', fsize(p.report.size)], ['전달일', esc(p.report.at)]])}</section>` : ''}
    <section><h2>처리 기록</h2>${(p.log || []).length ? `<ol class="ad-log">${[...p.log!].reverse().map(l => `<li><span>${esc(l.at)}</span>${esc(l.what)}<small>${l.by === email ? '고객' : '관리자'} · ${esc(l.by)}</small></li>`).join('')}</ol>` : '<p class="mut">기록이 없습니다.</p>'}</section>
  </div><aside class="ad-act">${act}</aside></div>`;
}

/** 환불 처리 (접어 두는 보조 동작) */
function refundForm(): string {
  return `<details class="ad-rf"><summary>환불 처리</summary><form id="rff" novalidate>
    <label for="rfr">사유</label><select id="rfr">${REFUND_REASONS.map(r => `<option>${r}</option>`).join('')}</select>
    <p class="mut sm">결제 금액 121,000원 전액을 결제한 수단으로 취소합니다.</p>
    <button class="btn ghost full" style="margin-top:12px">전액 환불</button></form></details>`;
}

export function admin(): void {
  if (!need('admin')) return;
  const u = me()!;
  if (!u.admin) {
    view.innerHTML = '<div class="auth"><h1>접근 권한이 없습니다</h1><p style="color:var(--mut);margin-top:8px">관리자 계정으로 로그인해 주세요.</p><button class="btn full" style="margin-top:24px" data-route="home">홈으로</button></div>';
    return;
  }
  const r = ui.adSel ? rows().find(x => x.p.id === ui.adSel) : undefined;
  view.innerHTML = `<div class="wrap adm">${r ? detail(r) : list()}</div>`;

  // 목록: 탭 · 줄 열기 (마우스·키보드)
  view.querySelectorAll<HTMLElement>('[data-adtab]').forEach(b => (b.onclick = () => { ui.adTab = b.dataset.adtab!; render(); }));
  view.querySelectorAll<HTMLElement>('[data-adopen]').forEach(tr => {
    const open = () => { ui.adSel = tr.dataset.adopen!; render(); window.scrollTo(0, 0); };
    tr.onclick = open;
    tr.onkeydown = e => { if (e.key === 'Enter') open(); };
  });
  const back = view.querySelector<HTMLElement>('[data-adback]');
  if (back) back.onclick = () => { ui.adSel = null; render(); };
  if (!r) return;
  const p = r.p;

  // 보고서 올리기: 브라우저에서 먼저 형식·크기 검사
  const rpf = document.getElementById('rpf') as HTMLFormElement | null;
  if (rpf) {
    const fi = $<HTMLInputElement>('rpfile'), drop = $('drop'), row = $('dropf');
    let picked: File | null = null;
    const check = () => {
      const f = picked;
      const m = !f ? '보고서 파일을 골라 주세요.'
        : !/\.pdf$/i.test(f.name) && f.type !== 'application/pdf' ? 'PDF 파일만 올릴 수 있습니다.'
        : f.size > REPORT_MAX ? `20MB까지 올릴 수 있습니다. 지금 파일은 ${fsize(f.size)}입니다. 이미지를 줄여 다시 저장해 주세요.`
        : '';
      $('e-rpfile').textContent = m;
      drop.classList.toggle('bad', !!m);
      return m ? null : f!;
    };
    // 고른 파일: 통과하면 파일 줄(이름·크기·지우기)로 바꿔 보여 주고, 아니면 상자에 오류 표시
    const pick = (f: File | null) => {
      picked = f;
      const ok = f && check();
      row.hidden = !ok;
      drop.hidden = !!ok;
      if (ok) { $('dropn').textContent = ok.name; $('drops').textContent = fsize(ok.size); }
      if (!f) { fi.value = ''; $('e-rpfile').textContent = ''; drop.classList.remove('bad'); }
    };
    fi.onchange = () => pick(fi.files?.[0] || null);
    $('dropx').onclick = () => { pick(null); fi.focus(); };
    // 끌어다 놓기
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); pick(e.dataTransfer?.files[0] || null); };
    rpf.onsubmit = e => {
      e.preventDefault();
      const f = check();
      if (!f) { drop.hidden = false; row.hidden = true; fi.focus(); return; }
      p.report = { name: f.name, size: f.size, at: today() }; // 데모: 파일 자체는 저장하지 않음
      p.status = 'done';
      p.done = today();
      logTo(p, `보고서 전달 (${f.name}, ${fsize(f.size)})`);
      save();
      render();
    };
  }

  // 진단 자료 파기
  const pgf = document.getElementById('pgf') as HTMLFormElement | null;
  if (pgf) pgf.onsubmit = e => {
    e.preventDefault();
    const c = $<HTMLInputElement>('pgc');
    $('e-pgc').textContent = c.checked ? '' : '권한 반납과 파일 삭제를 마친 뒤 체크해 주세요.';
    if (!c.checked) return;
    p.info = undefined;
    p.purged = today();
    logTo(p, '진단 자료 파기 (저장소 권한 반납, 받은 파일·접근 정보 삭제)');
    save();
    render();
  };

  // 환불
  const rff = document.getElementById('rff') as HTMLFormElement | null;
  if (rff) rff.onsubmit = e => {
    e.preventDefault();
    if (!confirm(`${p.name} 결제 121,000원을 전액 환불할까요? 되돌릴 수 없습니다.`)) return;
    const reason = $<HTMLSelectElement>('rfr').value;
    p.refund = { at: today(), reason };
    logTo(p, `전액 환불 · ${reason}`);
    save();
    render();
  };
}
