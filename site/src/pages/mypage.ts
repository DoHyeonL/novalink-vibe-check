// 마이페이지(#mypage): 진단 프로젝트 내역·상세 / 회원 정보 / 문의하기
import { bankDueText } from '../shared/data';
import { bankInfo } from './checkout';
import { BCOL, ST, GUIDES, SUPABASE_SQL, DB_SHAPE, ZIP_MAX_MB, ZIP_MAX_TEXT, guideKey, BANKS, ACCOUNT_DIGITS, refundHolders, holderOk, holderErr } from '../shared/data';
import { S, be, me, myProjects, loadMe } from '../store';
import { type Me, EXPIRED } from '../api/backend';
import { view, modal, ui, need, header, render, ask, onBackdrop, go, loadFailed } from '../router';
import type { Project, ProjectInfo } from '../shared/types';
import { esc, $, dueDay, fsize } from '../lib/util';
import { busy } from './auth';
import { BIZ } from '../shared/biz';
import { fieldErr, goToError, limitTyping, phoneOnly } from '../lib/form';
import { LIMITS, PASSWORD_RULE, checkName, checkPassword, checkPhone, checkRepo, checkUrl, looksSecret, SECRET_MSG } from '../shared/validate';

/* ───── 프로젝트 내역 (상태별 3열 보드) ───── */

function board(ps: Project[]): string {
  const arrow = '<span class="barr" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M4.5 2.5L8 6l-3.5 3.5"/></svg></span>';
  const cols = BCOL.map(([k, l, ic], i) => {
    // 입금 대기(무통장입금)는 첫 칸(결제완료)에 함께 보여요
    const its = ps.filter(p => p.status === k || (k === 'paid' && p.status === 'wait'));
    const cards = its.map(p => {
      if (p.cancel) return `<div class="bcard"><b>${esc(p.name)}</b><small>${esc(p.cancel.at)} 신청 취소</small><button class="pill pk2" data-open="${esc(p.id)}">취소 내역 보기</button></div>`;
      if (p.status === 'wait') return `<div class="bcard"><b>${esc(p.name)}</b><small>입금 기한 ${esc(p.bank?.due || '')}</small><button class="pill pk1" data-open="${esc(p.id)}">입금 안내 보기</button></div>`;
      const d = p.refund ? `${esc(p.refund.at)} 환불` : k === 'paid' ? `${esc(p.paid)} 결제` : k === 'prep' ? `${esc(p.prep || p.paid)} 진단 시작` : `${esc(p.done || '')} 전달`;
      const b = p.refund
        ? `<button class="pill pk2" data-open="${esc(p.id)}">환불 내역 보기</button>`
        : k === 'paid'
        ? p.refundReq ? `<button class="pill pk2" data-open="${esc(p.id)}">환불 요청 보기</button>` : `<button class="pill pk1" data-open="${esc(p.id)}">자료 보내기</button>`
        : k === 'prep'
          ? p.hold ? `<button class="pill pk1" data-open="${esc(p.id)}">보완 요청 보기</button>` : `<button class="pill pk2" data-open="${esc(p.id)}">진행 상황 보기</button>`
          : `<button class="pill pk3" data-open="${esc(p.id)}">보고서 보기</button>`;
      // 자료 보완 요청: 목록에서도 바로 눈에 띄게 빨간 표시
      const hold = p.refund ? '' : k === 'prep' && p.hold ? `<p class="bc-hold">자료 보완 요청 · ${esc(p.hold.at)}</p>`
        : k === 'paid' && p.refundReq ? `<p class="bc-hold">환불 요청 · ${esc(p.refundReq.at)}</p>` : '';
      return `<div class="bcard"><b>${esc(p.name)}</b><small>${d}</small>${hold}${b}</div>`;
    }).join('');
    return `<div class="bcol c${i + 1}"><div class="bh"><span class="bi"><svg viewBox="0 0 24 24" aria-hidden="true">${ic}</svg></span><b>${l}</b><em>${its.length}</em></div>${cards}${i < 2 ? arrow : ''}</div>`;
  }).join('');
  if (ps.length) return `<div class="bd">${cols}</div>`;
  return `<div class="bwrap"><div class="bd ghost" aria-hidden="true">${cols}</div><div class="bover"><b>아직 신청한 진단이 없습니다</b><p>AI로 만든 서비스, 출시 전에 실무 개발자에게 확인받아 보세요.</p><button class="btn" data-buy>110,000원에 진단 신청하기</button></div></div>`;
}

/* ───── 프로젝트 상세 ───── */

/* 진행 단계: 막대 하나 + 단계마다 동그라미(지나온 단계 채움, 지금 단계는 퍼지는 링) + 아래 단계 이름 3개. 결제완료 0% → 보고서 준비중 50% → 보고서 전달완료 100% */
function stepper(p: Project): string {
  const at = ({ paid: 0, prep: 1, done: 2 } as Record<string, number>)[p.status] ?? 0;
  const steps: [string, string | undefined][] = [[p.status === 'wait' ? '입금 대기' : '결제완료', p.status === 'wait' ? '' : p.paid], ['보고서 준비중', p.prep], ['보고서 전달완료', p.done]];
  return `<div class="step"><div class="step-bar" role="progressbar" aria-label="진행 단계" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${at * 50}"><i style="width:${at * 50}%"></i>${steps.map((_, k) => `<em class="${k === at ? 'now' : k < at ? 'past' : 'next'}" style="left:${k * 50}%"></em>`).join('')}</div><ol>${steps.map(([name, day], k) =>
    `<li class="${k === at ? 'now' : k < at ? 'past' : 'next'}"${k === at ? ' aria-current="step"' : ''}><b>${name}</b><span>${esc(day || '')}</span></li>`).join('')}</ol></div>`;
}

/* 환불 요청 (자료를 내기 전만). 「자료 제출하고 진단 시작」 옆 검은 버튼 → 창(모달)에서 사유와 (계좌이체면) 돌려받을 계좌. 관리자가 확인 후 환불 */
function refundAsk(p: Project): string {
  const bank = p.method === '계좌이체';
  return `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="rqT"><div><form id="rqf" novalidate>
    <h3 id="rqT" class="rq-t">환불을 요청할까요?</h3>
    <p class="rq-d">자료를 내기 전이라 전액(121,000원) 환불받을 수 있습니다. 확인 후 3영업일 안에 ${bank ? '아래 계좌로 환불해 드립니다' : '결제를 취소해 드립니다'}. 요청하면 자료를 낼 수 없습니다.</p>
    <div class="rq-in"><label for="rqr">사유 (선택)</label><input id="rqr" autocomplete="nl-rqr" type="text" maxlength="200" placeholder="예: 일정이 바뀌었어요"><p class="err" id="e-rqr" role="alert"></p>
    ${bank ? `<label for="rqb">은행</label><select id="rqb"><option value="">은행을 골라 주세요</option>${BANKS.map(b => `<option>${b}</option>`).join('')}</select><p class="err" id="e-rqb" role="alert"></p>
    <label for="rqn">계좌번호</label><input id="rqn" autocomplete="nl-rqn" type="text" inputmode="numeric" maxlength="30" placeholder="숫자만 입력" aria-describedby="h-rqn"><p class="hint" id="h-rqn">하이픈(-) 없이 숫자만 입력해 주세요.</p><p class="err" id="e-rqn" role="alert"></p>
    <label for="rqh">예금주</label><input id="rqh" autocomplete="nl-rqh" type="text" maxlength="40" value="${esc(p.applicant?.name || me()?.name || '')}"><p class="err" id="e-rqh" role="alert"></p>
    <p class="hint">${p.taxInfo?.bizName ? '신청하신 분 본인 또는 사업자 명의' : '신청하신 분 본인 명의'} 계좌로만 환불할 수 있습니다. 계좌번호와 예금주가 통장과 정확히 같은지 한 번 더 확인해 주세요. 잘못 적으면 환불이 늦어질 수 있습니다.</p>` : ''}
    </div><div class="rq-ok" hidden><p class="rq-d">이 계좌로 121,000원을 환불받을까요?</p><p class="rq-acc" id="rqa"></p><p class="hint">계좌가 틀리면 「고치기」를 눌러 주세요.</p></div>
    <p class="err" id="e-rqf" role="alert"></p><div class="ask-b" style="margin-top:20px"><button type="button" class="btn ghost" id="rqx">닫기</button><button class="btn" id="rqs">${bank ? '다음' : '환불 요청하기'}</button></div></form></div></div>`;
}

function bindRefundAsk(p: Project): void {
  const open = document.getElementById('rqo');
  if (!open) return;
  open.onclick = () => {
    // ZIP 을 올리는 중이면 먼저 묻고 올리기를 멈춤 (환불을 요청하면 자료를 낼 수 없어 계속 올릴 이유가 없음)
    if (!uploading) return show();
    void ask('ZIP 파일을 올리고 있어요', '환불을 요청하려면 올리기를 멈춰야 해요.', '올리기 멈추기', '계속 올리기').then(ok => { if (ok) { discard(); show(); } });
  };
  const show = () => {
    modal.innerHTML = refundAsk(p);
    const f = $<HTMLFormElement>('rqf');
    const close = () => { removeEventListener('keydown', esc_, true); modal.innerHTML = ''; open.focus({ preventScroll: true }); };
    const esc_ = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    addEventListener('keydown', esc_, true);
    $('rqx').onclick = close;
    onBackdrop(modal.firstElementChild as HTMLElement, close);
    $<HTMLInputElement>(p.method === '계좌이체' ? 'rqb' : 'rqr').focus();
    bindRefundForm(p, f, close);
  };
}

function bindRefundForm(p: Project, f: HTMLFormElement, close: () => void): void {
  const v = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value.trim() ?? '';
  const bank = p.method === '계좌이체';
  const owners = refundHolders(p.applicant?.name || me()?.name || '', p.taxInfo?.bizName);
  const inp = f.querySelector<HTMLElement>('.rq-in')!, okBox = f.querySelector<HTMLElement>('.rq-ok')!;
  const sub = $('rqs'), x = $('rqx');
  /** 입력 ↔ 확인 단계 (계좌이체만). 확인 단계에서 「고치기」 → 입력으로 */
  const step = (confirm: boolean) => {
    inp.hidden = confirm; okBox.hidden = !confirm;
    sub.textContent = confirm ? '환불 요청하기' : '다음';
    x.textContent = confirm ? '고치기' : '닫기';
  };
  if (bank) {
    // 계좌번호: 숫자만 (붙여 넣은 하이픈·공백은 지움). 은행마다 하이픈 자리가 달라 자동으로 넣지 않음
    const n = $<HTMLInputElement>('rqn');
    n.addEventListener('input', e => { if (!(e as InputEvent).isComposing) n.value = n.value.replace(/\D/g, ''); });
    x.onclick = () => { if (!okBox.hidden) step(false); else close(); };
  }
  f.onsubmit = async e => {
    e.preventDefault();
    $('e-rqf').textContent = '';
    if (bank && okBox.hidden) {
      const digits = v('rqn').replace(/\D/g, '');
      const errs: [string, string][] = [
        ['rqb', v('rqb') ? '' : '은행을 골라 주세요.'],
        ['rqn', !digits ? '계좌번호를 입력해 주세요.' : digits.length < ACCOUNT_DIGITS.min || digits.length > ACCOUNT_DIGITS.max ? '계좌번호를 확인해 주세요. 은행 계좌번호는 보통 10~14자리입니다.' : ''],
        ['rqh', !v('rqh') ? '예금주를 적어 주세요.' : !holderOk(v('rqh'), owners) ? holderErr(owners) : ''],
      ];
      errs.forEach(([id, m]) => fieldErr($(id), m));
      const bad = errs.find(([, m]) => m);
      if (bad) { $(bad[0]).focus(); return; }
      $('rqa').textContent = `${v('rqb')} ${digits} ${v('rqh')}`;
      step(true);
      sub.focus();
      return;
    }
    busy(f, true);
    const r = await be.refundRequest(p.id, { reason: v('rqr'), bank: v('rqb'), number: v('rqn'), holder: v('rqh') });
    busy(f, false);
    if (!r.ok) {
      const id = ({ reason: 'rqr', bank: 'rqb', number: 'rqn', holder: 'rqh' } as Record<string, string>)[r.field || ''];
      if (id) { if (bank) step(false); fieldErr($(id), r.error); $(id).focus(); } else $('e-rqf').textContent = r.error;
      return;
    }
    close();
    discard(); // 적던 자료는 더 낼 수 없으니 "나갈까요?" 확인이 남지 않게
    void render().then(() => window.scrollTo(0, 0));
  };
}

function detail(p: Project): string {
  const info = p.info;
  let act = '';
  if (p.cancel) act = `<div class="box"><h3 style="font-size:18px">신청을 취소했습니다</h3><p style="color:var(--mut);font-size:15px;margin-top:4px">${esc(p.cancel.at)} · ${esc(p.cancel.why)}. 다시 진단받으려면 새로 신청해 주세요.</p></div>`;
  else if (p.refund) act = `<div class="box"><h3 style="font-size:18px">환불했습니다</h3><p style="color:var(--mut);font-size:15px;margin-top:4px">${p.method === '계좌이체' ? `${esc(p.refund.at)}에 알려 주신 계좌로 121,000원을 환불했습니다.` : `${esc(p.refund.at)}에 결제를 취소했습니다. 카드사 사정에 따라 실제 반영까지 며칠 걸릴 수 있습니다.`}</p></div>`;
  else if (p.status === 'wait' && p.bank) act = `<div class="box wt"><h3>입금 대기 중</h3><p class="wt-d">${bankDueText(p.bank.due)}까지 입금해 주세요</p>${bankInfo(p.id, p.name, p.bank.depositor, p.bank.due, false)}<button type="button" class="btn ghost sm" id="bcx" style="margin-top:16px">신청 취소</button></div>`;
  else if (p.status === 'paid' && p.refundReq) act = `<div class="box" role="status"><h3 style="font-size:18px">환불을 요청했습니다</h3><p style="color:var(--mut);font-size:15px;margin-top:4px;line-height:1.6">${esc(p.refundReq.at)}에 요청하셨습니다. 확인 후 3영업일 안에 ${p.method === '계좌이체' ? `알려 주신 계좌(${esc(p.refundReq.account || '')})로 121,000원을 환불해 드립니다.` : '결제를 취소해 드립니다. 카드사 사정에 따라 실제 반영까지 며칠 더 걸릴 수 있습니다.'} 계속 진단받으시려면 전화나 문의하기로 알려 주세요. 요청을 취소해 드립니다.</p></div>`;
  else if (p.status === 'paid') act = materialsForm(p);
  else if (p.hold) act = `<div class="box hold" role="status"><h3>자료 보완이 필요합니다</h3><p class="hold-l">담당 개발자의 요청 내용</p><p class="hold-m">${esc(p.hold.what)}</p><p class="hold-d">보완해 주시면 진단을 이어 갑니다. 보완을 기다리는 동안은 보고서 전달 기한이 멈춥니다. 보완할 내용은 전화나 카카오톡으로 알려 주시고, 코드 파일은 ${esc(BIZ.mail || "")}로 보내 주세요.</p></div>`;
  else if (p.status === 'prep') act = `<div class="box"><h3 style="font-size:18px">실무 개발자가 진단하고 있습니다</h3><p style="color:var(--mut);font-size:15px;margin-top:4px">보고서가 준비되면 카카오톡과 이메일로 알려 드립니다. <b>${esc(dueDay(p.prep || p.paid, p.paused))}</b>까지 전달해 드립니다.</p></div>`;
  else if (p.status === 'done') act = `<div class="box" style="border:2px solid var(--ink)"><h3 style="font-size:18px">진단 보고서가 도착했습니다</h3><p style="color:var(--mut);font-size:15px;margin-top:4px">출시 판단과 우선순위별 문제 목록을 확인해 보세요.</p>
    <div class="cta" style="margin-top:18px">${p.report ? `<a class="btn" href="${reportUrl(p.id)}" target="_blank" rel="noopener" data-rpt>보고서 보기</a><a class="btn lm" href="${reportUrl(p.id)}?download=1" data-rpt="dl">PDF 내려받기</a>` : '<p style="color:var(--mut)">보고서 파일을 준비하고 있습니다.</p>'}</div>
    <div class="brief"><span class="bri" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg></span><div><b>보고서를 보다 궁금한 점이 생기면</b><p>마이페이지 <b>문의하기</b>로 남겨 주세요. 진단한 개발자가 직접 답해 드립니다.</p><p>보고서에 나온 문제를 고치는 작업이 필요하면 따로 견적을 드립니다.</p></div></div></div>`;
  return `<button class="lnk" data-act="back" style="font-size:15px">← 진단 프로젝트 내역</button>
  <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;align-items:center;margin-top:12px"><h2 style="font-size:26px">${esc(p.name)}</h2><span class="badge ${p.cancel ? 's-paid' : p.hold && p.status === 'prep' && !p.refund ? 's-hold' : ST[p.status][1]}">${p.cancel ? '신청 취소' : p.hold && p.status === 'prep' && !p.refund ? '자료 보완 필요' : ST[p.status][0]}</span></div>
  ${p.cancel ? '' : stepper(p)}${act}
  <div class="box"><h3 style="font-size:17px;margin-bottom:14px">주문 정보</h3><dl class="kv">${rows([
    ['주문번호', p.id], [p.status === 'wait' ? '신청일' : '결제일', p.status === 'wait' ? p.applied : p.paid], ['결제 금액', '121,000원 (VAT 포함)'], ['결제 수단', p.method === '계좌이체' ? '계좌이체 (무통장입금)' : p.method],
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
    ['코드 ZIP', i.zip && `${i.zip.name} (${fsize(i.zip.size)})`],
    ['GitHub 저장소', i.repo],
    ['서비스 주소', i.url],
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
  return `<div class="box mt-box" style="border:2px solid var(--ink)"><h3 class="mt-h">프로젝트 자료를 보내 주세요</h3><p class="mt-lead">결제 때 적어 주신 서비스 정보는 받았습니다. 이제 코드와 DB 구조만 보내 주시면 됩니다.</p>
  <p class="mt-warn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17h.01"/></svg><span><b>비밀번호, API 키(sk-로 시작하는 긴 문자 등), .env 파일은 어디에도 적거나 올리지 마세요.</b> 진단에 필요하지 않습니다.</span></p>
  <form id="ff" class="mf" novalidate>
  <div class="qg"><h3 class="qn"><i>1</i><span>코드 보내기<span class="req" aria-hidden="true">*</span></span></h3><p class="hint">ZIP 파일, GitHub 주소, 서비스 주소 중 <b>하나 이상</b> 보내 주세요. 여러 개를 함께 보내도 됩니다.</p>
   ${guides}
   <label>보내는 방법</label>${radios('cm', [['zip', 'ZIP 파일'], ['git', 'GitHub 주소'], ['none', '서비스 주소']], 'zip')}
   <div class="sub s-zip"><label class="drop" for="m4"><span id="m4t">.zip 파일을 골라 주세요 (${ZIP_MAX_TEXT}까지)</span><input id="m4" type="file" accept=".zip,application/zip,application/x-zip-compressed"></label><p class="err" id="e-m4" role="alert"></p><div class="zst" id="zst" hidden></div><p class="hint">.env 파일과 node_modules 폴더는 빼고 압축해 주세요. 폴더가 여러 개라면 한 폴더에 모아 압축해 주세요.</p></div>
   <div class="sub s-git"><label for="m5">GitHub 저장소 주소</label><input id="m5" autocomplete="nl-m5" type="text" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="github.com/아이디/저장소이름"><p class="err" id="e-m5" role="alert"></p><p class="co-next mt-note"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg><span>비공개 저장소라면 제출 후 초대할 계정을 안내해 드립니다. 개인 저장소 초대는 수정 권한까지 함께 열리니, <b class="mt-red">진단이 끝나면 꼭 초대를 해제해 주세요.</b></span></p></div>
   <div class="sub s-none"><label for="m1">서비스 주소</label><input id="m1" autocomplete="nl-m1" type="url" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="https://myapp.vercel.app"><p class="err" id="e-m1" role="alert"></p><p class="co-next mt-note"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg><span>서비스 주소만 보내면 밖에서 보이는 문제를 진단합니다. <b>코드가 있으면 훨씬 많은 문제를 찾을 수 있어요.</b></span></p></div>
   <div class="att" id="att" aria-live="polite"></div><p class="err" id="e-cm" role="alert"></p></div>
  <div class="qg"><h3 class="qn"><i>2</i><span>DB 구조 보내기<span class="req" aria-hidden="true">*</span></span></h3><p class="hint">실제 회원 데이터가 아니라, 어떤 표가 있고 누가 볼 수 있게 설정됐는지만 받습니다.</p>
   <label>어떤 DB를 쓰나요?</label>${radios('db', [['supabase', 'Supabase'], ['firebase', 'Firebase'], ['no', '없음·모르겠어요']], '')}<p class="err" id="e-db" role="alert"></p>
   <div class="sub s-sb"><ol class="steps"><li>supabase.com에서 프로젝트를 열고 왼쪽 메뉴의 <b>SQL Editor</b>를 누릅니다.</li><li>아래 내용을 복사해 붙여 넣고 <b>Run</b>을 누릅니다. 데이터는 바뀌지 않습니다.</li><li>나온 결과를 복사해 아래 칸에 붙여 넣습니다.</li></ol>
    <div class="sql"><p><span>SQL Editor에 붙여 넣을 내용</span><button type="button" class="cpy" data-act="copySql">복사</button></p><pre>${esc(SUPABASE_SQL)}</pre></div>
    <label for="m6">실행 결과 붙여 넣기</label><textarea id="m6" autocomplete="nl-m6" placeholder='{"tables": [...] 로 시작하는 결과'></textarea><p class="err" id="e-m6" role="alert"></p>
    <p class="hint">Settings → API 화면의 service_role 키는 절대 붙여 넣지 마세요.</p></div>
   <div class="sub s-fb"><ol class="steps"><li>Firebase 콘솔에서 Firestore Database, Storage, Realtime Database를 차례로 엽니다.</li><li>쓰는 것마다 <b>규칙(Rules)</b> 탭의 내용을 복사해, 이름과 함께 아래 칸에 붙여 넣습니다.</li></ol>
    <label for="m7">규칙 붙여 넣기</label><textarea id="m7" autocomplete="nl-m7" placeholder="[Firestore]&#10;rules_version = '2'; ..."></textarea><p class="err" id="e-m7" role="alert"></p></div>
   <div class="sub s-no"><p class="hint">괜찮습니다. 코드 안에 DB 구조가 들어 있는 경우가 많아, 코드로 확인합니다.</p></div></div>
  <div class="qg"><h3 class="qn"><i>3</i><span>점검용 계정 <span class="opt">(선택)</span></span></h3><p class="hint">로그인이 있는 서비스라면, 점검용으로 <b>새로 만든</b> 계정 2개를 알려 주세요. 평소 쓰는 계정은 안 됩니다. 진단이 끝나면 삭제해 주세요.</p>
   <label for="m8">점검용 계정</label><textarea id="m8" autocomplete="nl-m8" placeholder="계정1: test1@example.com / 점검용 비밀번호&#10;계정2: test2@example.com / 점검용 비밀번호"></textarea><p class="err" id="e-m8" role="alert"></p></div>
  <label class="cb" style="margin-top:24px"><input type="checkbox" id="fa"><span>자료를 제출하면 바로 진단이 시작되어, 그 뒤에는 환불되지 않는다는 점을 확인했어요.</span></label><p class="err" id="e-fa" role="alert"></p>
  <div class="fbtns"><button class="btn" id="fsub">자료 제출하고 진단 시작</button><button type="button" class="btn dk" id="rqo">환불 요청</button></div></form></div>`;
}

/** 자료 보내기 폼 연결: ZIP 고르기(브라우저에서 먼저 검사) · 보낼 코드 알약 · 제출
   코드는 ZIP·GitHub·서비스 주소 중 채운 것을 모두 보냄. 위의 "보내는 방법"은 칸을 바꿔 보여 주는 탭일 뿐이라
   지금 어느 탭이 눌려 있든 제출 내용과 상관없음 (서버 routes/orders.ts readInfo 와 같은 규칙) */
function bindMaterials(p: Project): void {
  const ff = document.getElementById('ff') as HTMLFormElement | null;
  if (!ff) return;
  const m4 = $<HTMLInputElement>('m4'), m5 = $<HTMLInputElement>('m5'), m1 = $<HTMLInputElement>('m1');
  const drop = m4.closest('.drop') as HTMLElement;
  /** 고른 ZIP (검사를 통과한 것만 남김) */
  let zip: File | undefined;
  /** 고른 ZIP 검사: 형식·용량·.env (올리기 전에 이유 안내) */
  const zipProblem = (f: File): string =>
    /(^|\/)\.env/i.test(f.name) ? '.env 파일은 올리지 마세요. 비밀값이 들어 있는 파일입니다.'
      : !/\.zip$/i.test(f.name) ? '.zip 파일만 올릴 수 있습니다. 폴더를 압축해서 올려 주세요.'
      : f.size > ZIP_MAX_MB * 1048576 ? `파일이 ${fsize(f.size)}입니다. ${ZIP_MAX_TEXT}까지 올릴 수 있으니 node_modules 폴더를 빼고 다시 압축해 주세요.`
      : !f.size ? '빈 파일입니다. 다시 압축해서 올려 주세요.'
      : f.name.length > 200 ? '파일 이름이 너무 길어요. 이름을 짧게 바꿔 다시 골라 주세요.'
      : looksSecret(f.name) ? SECRET_MSG
      : '';
  /* ZIP 은 고르는 즉시 올리기 시작: 상자 바로 아래에 진행률, 다 올라가면 진행률을 치우고, 끊기면 "다시 올리기".
     올리는 동안에도 다른 칸은 계속 쓸 수 있고, 제출은 다 올라간 뒤에만 됨 */
  let zipState: 'up' | 'done' | 'fail' = 'done';
  let job: { abort: () => void } | null = null;
  /** 잘못 고른 파일 안내 (검사 때 지우지 않고 남겨 둠) */
  let pickErr = '';
  const zst = $('zst');
  const stop = () => { job?.abort(); if (uploading === job) uploading = null; job = null; };
  const ZIP_FAIL = '올리다가 끊겼어요. 인터넷 연결을 확인하고 "다시 올리기"를 눌러 주세요.';
  /** 지금 보여 줄 실패 이유 (연결 끊김이 아니라 거절된 것이면 그 이유) */
  let zipFail = ZIP_FAIL;
  const startUpload = () => {
    const f = zip!;
    stop();
    fieldErr(m4, pickErr);
    zipState = 'up';
    zst.hidden = false;
    zst.className = 'zst';
    zst.innerHTML = `<div class="upl-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="ZIP 파일 올리기"><i style="width:0%"></i></div>
      <p class="upl-s"><b id="zpct">0%</b> · <span id="zamt">0B / ${fsize(f.size)}</span> · 다 올라갈 때까지 이 창을 닫지 마세요.</p>`;
    const pb = zst.querySelector<HTMLElement>('.upl-bar')!, fill = pb.querySelector<HTMLElement>('i')!;
    const me = uploadZip(p, f, frac => {
      const n = Math.min(100, Math.floor(frac * 100));
      fill.style.width = `${n}%`;
      pb.setAttribute('aria-valuenow', String(n));
      $('zpct').textContent = `${n}%`;
      $('zamt').textContent = `${fsize(Math.round(f.size * Math.min(1, frac)))} / ${fsize(f.size)}`;
    });
    job = uploading = me;
    me.done.then(() => {
      if (job !== me) return;
      job = null;
      if (uploading === me) uploading = null;
      zipState = 'done';
      zst.hidden = true; // 다 올라가면 진행률은 치움
      if (tried) validate();
    }, (e: unknown) => {
      if (job !== me) return; // 다른 파일로 바꾸거나 빼서 취소한 경우
      job = null;
      if (uploading === me) uploading = null;
      if (!zst.isConnected) return;
      zipState = 'fail';
      zipFail = e instanceof Refused ? e.message : ZIP_FAIL;
      zst.className = 'zst bad';
      zst.innerHTML = '<button type="button" class="btn sm ghost" id="zre">다시 올리기</button>';
      $('zre').onclick = startUpload;
      fieldErr(m4, zipFail);
    });
  };
  const showZip = () => {
    $('m4t').textContent = zip ? `${zip.name} · ${fsize(zip.size)}` : `.zip 파일을 골라 주세요 (${ZIP_MAX_TEXT}까지)`;
    drop.classList.toggle('on', !!zip);
    if (!zip) zst.hidden = true;
  };
  m4.onchange = async () => {
    const f = m4.files?.[0];
    if (!f) return; // 고르기 창을 그냥 닫으면 전에 고른 파일 그대로
    let bad = zipProblem(f);
    // 이름만 .zip 으로 바꾼 파일 막기: zip 파일은 앞 두 글자가 PK
    if (!bad) {
      const head = new Uint8Array(await f.slice(0, 2).arrayBuffer());
      if (head[0] !== 0x50 || head[1] !== 0x4b) bad = '압축(zip) 파일이 아닌 것 같아요. 폴더를 오른쪽 클릭해 다시 압축해 주세요.';
    }
    pickErr = bad && zip ? `${bad} 전에 고른 파일은 그대로 두었어요.` : bad;
    fieldErr(m4, pickErr);
    m4.value = ''; // 같은 파일을 다시 골라도 알 수 있게
    if (!bad) { zip = f; ff.dataset.dirty = '1'; showZip(); startUpload(); }
    pills();
    if (tried) validate();
  };

  /* 보낼 코드 알약: 지금 채워진 것만, 모두 같은 색 (주소가 틀리면 칸 아래 오류 문구로 알려 줌) */
  const v = (el: HTMLInputElement | HTMLTextAreaElement) => el.value.trim();
  const pills = () => {
    const items: [string, string][] = [];
    if (zip) items.push(['zip', 'ZIP 파일']);
    if (v(m5)) items.push(['git', 'GitHub']);
    if (v(m1)) items.push(['none', '서비스 주소']);
    $('att').innerHTML = items.length
      ? `<span class="att-l">보낼 코드</span>${items.map(([k, l]) => `<button type="button" class="att-p" data-cm="${k}">${esc(l)}</button>`).join('')}`
      : '';
  };
  // 알약을 누르면 그 탭으로
  $('att').onclick = e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-cm]');
    if (b) showTab(b.dataset.cm!);
  };
  const showTab = (k: string) => {
    const r = ff.querySelector<HTMLInputElement>(`input[name=cm][value=${k}]`)!;
    r.checked = true;
  };
  [m5, m1].forEach(el => el.addEventListener('input', pills));
  // 주소 칸은 칸을 벗어날 때 바로 검사 (제출 전에도 틀린 걸 알 수 있게). 고치는 동안에는 오류를 지움
  const one = (el: HTMLInputElement) => checks.find(c => c[0] === el)![1];
  [m5, m1].forEach(el => {
    el.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); fieldErr(el, one(el)()); } });
    el.addEventListener('change', () => fieldErr(el, one(el)()));
    el.addEventListener('input', () => { if (!tried && el.getAttribute('aria-invalid')) fieldErr(el, one(el)()); });
  });

  /* 검사: 오류는 각 칸 바로 아래에(진단 신청과 같은 방식). 제출하기를 누르면 모두 보여 주고 첫 오류 칸으로 스크롤·커서 이동,
     한 번 누른 뒤에는 고치는 대로 다시 검사. 오류가 다른 탭 칸에 있으면 그 탭을 열고 이동 */
  const fd = () => new FormData(ff);
  const secret = (s: string) => (looksSecret(s) ? SECRET_MSG : '');
  // Supabase·Firebase를 골랐으면 결과(규칙)는 필수. 못 구하면 "없음·모르겠어요"를 고르면 됨
  const area = (id: string, max: number, what: string, empty: string) => () => {
    const t = v($<HTMLTextAreaElement>(id));
    return !t ? empty : t.length > max ? `${what} ${max.toLocaleString('ko-KR')}자까지 붙여 넣을 수 있습니다.` : secret(t) || (shape[id].test(t) ? '' : shapeMsg[id]);
  };
  // 붙여 넣은 내용이 그 DB의 결과 모양인지 (엉뚱한 글을 붙여 넣은 경우)
  const shape: Record<string, RegExp> = { m6: DB_SHAPE.supabase, m7: DB_SHAPE.firebase };
  const shapeMsg: Record<string, string> = {
    m6: 'SQL 실행 결과가 아닌 것 같아요. Run을 누른 뒤 아래에 나온 결과 칸을 복사해 붙여 넣어 주세요.',
    m7: 'Firebase 규칙이 아닌 것 같아요. 규칙(Rules) 탭의 내용을 그대로 복사해 붙여 넣어 주세요.',
  };
  const dbIs = (k: string) => fd().get('db') === k;
  const checks: [HTMLElement, () => string, string?][] = [
    [m4, () => (!zip ? '' : zipState === 'up' ? 'ZIP 파일을 올리고 있어요. 다 올라간 뒤에 제출해 주세요.' : zipState === 'fail' ? zipFail : ''), 'zip'],
    [m5, () => { if (!v(m5)) return ''; const r = checkRepo(v(m5)); return r.ok ? secret(v(m5)) : r.msg; }, 'git'],
    [m1, () => { if (!v(m1)) return ''; const r = checkUrl(v(m1)); return r.ok ? secret(v(m1)) : r.msg; }, 'none'],
    [$('e-cm'), () => (zip || v(m5) || v(m1) ? '' : 'ZIP 파일, GitHub 주소, 서비스 주소 중 하나 이상 보내 주세요.')],
    [$('e-db'), () => (fd().get('db') ? '' : '쓰는 DB를 골라 주세요. 없거나 모르면 "없음·모르겠어요"를 골라 주세요.')],
    [$('m6'), () => (dbIs('supabase') ? area('m6', 200000, 'DB 구조는', '실행 결과를 붙여 넣어 주세요. 잘 안 되면 "없음·모르겠어요"를 골라 주세요.')() : '')],
    [$('m7'), () => (dbIs('firebase') ? area('m7', 200000, 'DB 규칙은', '규칙을 붙여 넣어 주세요. 잘 안 되면 "없음·모르겠어요"를 골라 주세요.')() : '')],
    [$('m8'), () => (v($<HTMLTextAreaElement>('m8')).length > 1000 ? '점검용 계정은 1,000자까지 쓸 수 있습니다.' : '')], // 비밀번호를 받는 칸이라 비밀값 검사 안 함
    [$('fa'), () => ($<HTMLInputElement>('fa').checked ? '' : '환불 안내를 확인하고 체크해 주세요.')],
  ];
  let tried = false;
  /** 모든 칸 검사. 첫 오류 [칸, 탭] */
  const validate = (): [HTMLElement, string?] | null => {
    let first: [HTMLElement, string?] | null = null;
    for (const [el, rule, tab] of checks) {
      const m = rule();
      if (el.id === 'e-cm' || el.id === 'e-db') el.textContent = m;
      else if (el === m4) fieldErr(m4, m || pickErr); // 잘못 고른 파일 안내는 남기되 제출은 막지 않음
      else fieldErr(el, m);
      if (m && !first) first = [el, tab];
    }
    return first;
  };
  // 적은 게 생기면 표시 → 다른 화면으로 가거나 창을 닫을 때 한 번 묻기
  ff.addEventListener('input', e => {
    const t = e.target;
    if (t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && !['radio', 'checkbox', 'file'].includes(t.type))) ff.dataset.dirty = '1';
  });
  ff.addEventListener('input', e => { if (tried && e.target !== m4) validate(); });
  ff.addEventListener('change', e => { if (tried && e.target !== m4) validate(); });

  let sending = false;
  ff.onsubmit = async e => {
    e.preventDefault();
    if (sending) return;
    tried = true;
    const bad = validate();
    if (bad) {
      const [el, tab] = bad;
      if (tab) showTab(tab);
      if (el.id === 'e-cm' || el.id === 'e-db') {
        const r = el.closest('.qg')!.querySelector<HTMLInputElement>('.chips input')!;
        r.closest('.chips')!.scrollIntoView({ block: 'center' });
        r.focus({ preventScroll: true });
        return;
      }
      return goToError(el);
    }
    const db = fd().get('db') as ProjectInfo['db'];
    const dbText = db === 'supabase' ? v($<HTMLTextAreaElement>('m6')) : db === 'firebase' ? v($<HTMLTextAreaElement>('m7')) : '';
    const repo = v(m5) ? (checkRepo(v(m5)) as { value: string }).value : undefined;
    const url = v(m1) ? (checkUrl(v(m1)) as { value: string }).value : undefined;
    sending = true;
    busy(ff, true);
    const r = await be.submit(p.id, { repo, url, db, dbText: dbText || undefined, accounts: v($<HTMLTextAreaElement>('m8')) || undefined },
      zip ? { name: zip.name, size: zip.size } : undefined);
    busy(ff, false);
    sending = false;
    if (!r.ok) {
      // 서버가 짚은 칸 아래에 (ZIP·동의 등). 칸을 모르면 제출 버튼 위 확인 칸 아래에
      const el = r.field === 'zip' ? m4 : $('fa');
      fieldErr(el, r.error);
      goToError(el);
      return;
    }
    delete ff.dataset.dirty;
    render();
    window.scrollTo(0, 0); // 제출하면 바뀐 상태(보고서 준비중)가 보이게 맨 위로
  };
  pills();
}

/** 지금 올리는 중인 ZIP (다른 화면으로 가면 취소) */
let uploading: { abort: () => void } | null = null;

/** 자료 보내기 화면을 떠나도 되는지. 올리는 중이거나 적은 게 있으면 한 번 묻고, 나가기로 하면 올리기 취소·표시 지움 */
export const mustAsk = (): boolean => !!uploading || !!document.querySelector('#ff[data-dirty]');
/** 자료 보내기 화면을 떠날 때: 물어볼 게 없으면 바로 then(), 있으면 확인 창을 띄우고 나가기를 고르면 올리기 취소·표시 지우고 then() */
export function leave(then: () => void): void {
  if (!mustAsk()) return then();
  const up = !!uploading;
  ask(
    up ? 'ZIP 파일을 올리고 있어요' : '이 화면을 나갈까요?',
    up ? '지금 나가면 올리기가 취소되고 자료도 제출되지 않아요.' : '적어 둔 자료는 저장되지 않아요.',
    '나가기', up ? '계속 올리기' : '계속 작성하기',
  ).then(go => {
    if (!go) return;
    uploading?.abort();
    uploading = null;
    const ff = document.querySelector<HTMLElement>('#ff[data-dirty]');
    if (ff) delete ff.dataset.dirty;
    then();
  });
}

/** 로그인이 끝나 이어 갈 수 없을 때: 묻지 않고 올리기 취소·표시 지움 */
export function discard(): void {
  uploading?.abort();
  uploading = null;
  document.querySelector<HTMLElement>('#ff[data-dirty]')?.removeAttribute('data-dirty');
}

// 자료 보내기 폼에 적던 내용이 있거나 올리는 중이면 창을 닫거나 새로고침할 때 브라우저가 한 번 물어봄
addEventListener('beforeunload', e => { if (uploading || document.querySelector('#ff[data-dirty]')) { e.preventDefault(); e.returnValue = ''; } });

/** 연결은 됐는데 서버·저장소가 받지 않음. 문구를 고객에게 그대로 보여 줌 */
class Refused extends Error {}
const NOT_SAVED = '파일을 올리지 못했습니다. "다시 올리기"를 눌러 주세요.';

/* ───── ZIP 올리기 (고르는 즉시. 진행률·끊기면 다시 올리기는 bindMaterials) ─────
   실서비스: 서버(POST /api/orders/:id/upload)에서 올릴 곳(S3 서명 양식)을 받아 브라우저가 S3로 바로 올림. 1GB는 몇 분 걸릴 수 있음
   데모: 서버가 없어 같은 화면을 흉내만 냄(초당 약 40MB). 인터넷이 끊기면(navigator.onLine) 실패로 보여 줌
   onProgress 는 0~1 (올라간 비율) */
function uploadZip(p: Project, f: File, onProgress: (frac: number) => void): { done: Promise<void>; abort: () => void } {
  if (be.demo) {
    let t = 0, stop = () => {};
    const done = new Promise<void>((ok, fail) => {
      const total = f.size, step = Math.max(total / 40, 40 * 1048576 / 10);
      let sent = 0;
      stop = () => { clearInterval(t); fail(new Error('abort')); };
      t = setInterval(() => {
        if (!navigator.onLine) { clearInterval(t); fail(new Error('offline')); return; }
        sent = Math.min(total, sent + step);
        onProgress(sent / total);
        if (sent >= total) { clearInterval(t); ok(); }
      }, 100) as unknown as number;
    });
    return { done, abort: () => stop() };
  }
  const ctl = new AbortController();
  let x: XMLHttpRequest | null = null;
  const done = fetch(`/api/orders/${encodeURIComponent(p.id)}/upload`, {
    method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: f.name, size: f.size }), signal: ctl.signal,
  }).then(async r => {
    if (r.status === 401) dispatchEvent(new Event(EXPIRED));
    if (!r.ok) throw new Refused((await r.json().catch(() => ({}))).error || NOT_SAVED);
    const { url, fields } = await r.json() as { url: string; fields: Record<string, string> };
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    fd.append('file', f);
    await new Promise<void>((ok, fail) => {
      x = new XMLHttpRequest();
      x.open('POST', url);
      // 보내는 양에는 서명 칸도 들어 있어 파일 크기가 아니라 전체(e.total)로 나눔
      x.upload.onprogress = e => onProgress(e.lengthComputable ? Math.min(1, e.loaded / e.total) : 0);
      x.onload = () => (x!.status >= 200 && x!.status < 300 ? ok() : fail(new Refused(NOT_SAVED)));
      x.onerror = x.ontimeout = x.onabort = () => fail(new Error('network'));
      x.send(fd);
    });
  });
  return { done, abort: () => { ctl.abort(); x?.abort(); } };
}

/** 보고서 파일 주소 (서버 server/src/routes/orders.ts). 기본은 브라우저에서 열기, ?download=1 은 내려받기 */
const reportUrl = (id: string): string => `/api/orders/${encodeURIComponent(id)}/report`;

/** 보고서 보기·내려받기 (서버: 주인·관리자만 열림. 체험판: 한 쪽짜리 예시 PDF) */
function bindReport(p: Project): void {
  if (!p.report) return;
  view.querySelectorAll<HTMLAnchorElement>('[data-rpt]').forEach(a => (a.onclick = e => {
    e.preventDefault();
    be.openReport(p, a.dataset.rpt === 'dl');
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

/** 1:1 이메일 문의: 메일 앱을 열지 않고 사이트 안에서 써서 보냄 (서버가 connect@ 로 보내고, 답장은 가입 이메일로) */
export function mailForm(): void {
  const box = document.getElementById('qmsg');
  if (!box) return;
  if (box.querySelector('#qf')) { $<HTMLInputElement>('qs').focus(); return; }
  box.innerHTML = `<form id="qf" class="qf" novalidate>
    <label for="qs">제목</label><input id="qs" autocomplete="nl-qs" type="text" maxlength="80" placeholder="예: 환불 일정 문의"><p class="err" id="e-qs" role="alert"></p>
    <label for="qm">문의 내용</label><textarea id="qm" autocomplete="nl-qm" maxlength="2000" rows="6" placeholder="주문번호가 있으면 함께 적어 주세요."></textarea><p class="err" id="e-qm" role="alert"></p>
    <p class="hint">답변은 가입한 이메일(${esc(me()?.email || '')})로 보내 드립니다.</p>
    <p class="err" id="e-qf" role="alert"></p><button class="btn" style="margin-top:16px">문의 보내기</button></form>`;
  const f = $<HTMLFormElement>('qf'), qs = $<HTMLInputElement>('qs'), qm = $<HTMLTextAreaElement>('qm');
  qs.focus();
  f.onsubmit = async e => {
    e.preventDefault();
    $('e-qf').textContent = '';
    const m1 = qs.value.trim() ? '' : '제목을 입력해 주세요.';
    const m2 = qm.value.trim().length >= 5 ? '' : '문의 내용을 5자 이상 적어 주세요.';
    fieldErr(qs, m1); fieldErr(qm, m2);
    if (m1 || m2) { goToError(m1 ? qs : qm); return; }
    busy(f, true);
    const r = await be.inquiry(qs.value.trim(), qm.value.trim());
    busy(f, false);
    if (!r.ok) {
      const el = r.field === 'subject' ? qs : r.field === 'message' ? qm : null;
      if (el) { fieldErr(el, r.error); goToError(el); } else $('e-qf').textContent = r.error;
      return;
    }
    box.innerHTML = `<p class="ok" role="status">문의를 보냈습니다. 가입한 이메일로 답변해 드립니다.</p>`;
  };
}

/* ───── 회원 탈퇴 ─────
   약관 제4조: 진행 중인 진단(결제완료·보고서 준비중)이 있으면 끝나거나 환불된 뒤에 탈퇴
   실서비스(서버)에서 할 일: 비밀번호 다시 확인 → 회원 정보 즉시 삭제, 로그인 끊기,
   결제·환불 기록은 전자상거래법에 따라 5년 따로 보관(그 밖의 용도로 안 씀), 남은 진단 자료가 있으면 파기 */

/** 아직 끝나지 않은 진단 */
const ongoing = (ps: Project[]) => ps.filter(p => !p.refund && !p.cancel && p.status !== 'done');

function withdraw(u: Me, ps: Project[]): string {
  const open = ongoing(ps);
  const head = '<button class="lnk" data-tab="account" style="font-size:15px">← 회원 정보</button><h1 style="font-size:28px;margin-top:12px">회원 탈퇴</h1>';
  if (open.length) return `${head}<div class="box" style="max-width:560px"><h2 style="font-size:18px">진행 중인 진단이 있어 지금은 탈퇴할 수 없습니다</h2>
    <p style="color:var(--mut);font-size:15px;margin-top:6px">진단이 끝나거나 환불된 뒤에 탈퇴할 수 있습니다. 환불은 문의하기로 요청해 주세요.</p>
    <ul class="wd">${open.map(p => `<li>${esc(p.name)} · ${ST[p.status][0]}</li>`).join('')}</ul>
    <button class="btn sm" style="margin-top:20px" data-tab="projects">진단 프로젝트 내역 보기</button></div>`;
  return `${head}<form id="wf" novalidate style="max-width:560px">
    <ul class="wd"><li>이름, 이메일, 휴대폰 번호는 바로 지워집니다. 같은 이메일로 다시 가입하면 새 계정이 됩니다.</li>
    <li>신청 내역을 더 이상 볼 수 없고, 진단 보고서 파일도 함께 지워집니다. 필요한 보고서는 탈퇴 전에 저장해 주세요.</li>
    <li>결제·환불 기록은 전자상거래법에 따라 5년 동안 따로 보관한 뒤 지웁니다.</li></ul>
    <input type="email" autocomplete="username" value="${esc(u.email)}" hidden>
    <label for="wp">비밀번호 확인</label><input id="wp" type="password" autocomplete="current-password"><p class="err" id="e-wp"></p>
    <label class="cb" style="margin-top:16px"><input type="checkbox" id="wc"><span>위 내용을 확인했으며 탈퇴에 동의합니다.</span></label><p class="err" id="e-wc"></p>
    <button class="btn" style="margin-top:20px">탈퇴하기</button></form>`;
}

function bindWithdraw(): void {
  const f = document.getElementById('wf') as HTMLFormElement | null;
  if (!f) return;
  limitTyping($<HTMLInputElement>('wp'), LIMITS.password);
  f.onsubmit = async e => {
    e.preventDefault();
    const wp = $<HTMLInputElement>('wp'), wc = $<HTMLInputElement>('wc');
    const m1 = !wp.value ? '비밀번호를 입력해 주세요.' : '';
    const m2 = wc.checked ? '' : '안내를 확인하고 체크해 주세요.';
    fieldErr(wp, m1);
    fieldErr(wc, m2);
    if (m1 || m2) { goToError(m1 ? wp : wc); return; }
    // 회원 정보만 지우고, 결제 기록은 전자상거래법에 따라 따로 보관 (서버가 처리)
    busy(f, true);
    const r = await be.withdraw(wp.value);
    busy(f, false);
    if (!r.ok) {
      // 그사이 새 진단이 생겼으면 화면을 다시 그려 목록을 보여 줌
      if ('open' in r && r.open?.length) { void render(); return; }
      fieldErr(wp, r.error);
      goToError(wp);
      return;
    }
    S.user = null;
    S.projects = [];
    ui.tab = 'projects';
    header();
    view.innerHTML = '<div class="auth" style="text-align:center"><h1>탈퇴했습니다</h1><p style="color:var(--mut);margin-top:8px">그동안 노바링크를 이용해 주셔서 감사합니다.</p><button class="btn full" style="margin-top:24px" data-route="home">홈으로</button></div>';
  };
}

/* ───── 마이페이지 틀 ───── */

export function mypage(): void {
  if (!need('mypage')) return;
  const u = me()!, ps = myProjects();
  // 관리자 계정은 탈퇴 화면이 없음 (서버도 막음)
  if (u.admin && ui.tab === 'withdraw') ui.tab = 'account';
  let body: string;
  if (ui.tab === 'inquiry') body = inquiry();
  else if (ui.tab === 'account') body = `<h1 style="font-size:28px">회원 정보</h1><form id="af" novalidate style="max-width:440px"><label for="an">이름</label><input id="an" autocomplete="nl-an" type="text" value="${esc(u.name)}"><p class="err" id="e-an"></p><label for="ae">이메일</label><input id="ae" autocomplete="nl-ae" type="email" value="${esc(u.email)}" disabled><label for="ap">휴대폰 번호</label><input id="ap" autocomplete="nl-ap" type="tel" inputmode="numeric" value="${esc(u.phone)}"><p class="err" id="e-ap"></p><button class="btn" style="margin-top:20px">저장</button><div id="am"></div></form>
  <h2 style="font-size:20px;margin-top:56px">비밀번호 바꾸기</h2><form id="pf" novalidate style="max-width:440px"><input type="email" autocomplete="username" value="${esc(u.email)}" hidden>
  <label for="pc">지금 비밀번호</label><input id="pc" type="password" autocomplete="current-password"><p class="err" id="e-pc"></p>
  <label for="pn1">새 비밀번호</label><input id="pn1" type="password" autocomplete="new-password" aria-describedby="h-pn1"><p class="hint" id="h-pn1">${PASSWORD_RULE}</p><p class="err" id="e-pn1"></p>
  <label for="pn2">새 비밀번호 확인</label><input id="pn2" type="password" autocomplete="new-password"><p class="err" id="e-pn2"></p>
  <button class="btn" style="margin-top:20px">비밀번호 바꾸기</button><div id="pm"></div></form>
  ${u.admin ? '' : '<p style="margin-top:56px"><button class="lnk" data-tab="withdraw" style="font-size:14px;color:var(--mut);padding:4px 0">회원 탈퇴</button></p>'}`;
  else if (S.loadFail) body = loadFailed();
  else if (ui.tab === 'withdraw') body = withdraw(u, ps);
  else if (ui.sel && ps.find(p => p.id === ui.sel)) body = detail(ps.find(p => p.id === ui.sel)!);
  else body = `<h1 style="font-size:28px">진단 프로젝트 내역</h1>
  ${board(ps)}
  ${be.demo && u.email === 'demo@novalink.kr' ? '<p class="fine">데모 계정의 프로젝트는 진행 상태를 보여 주기 위한 샘플입니다.</p>' : ''}`;
  const tab = ui.tab;
  view.innerHTML = `<div class="wrap app"><nav class="side" aria-label="마이페이지 메뉴"><p style="font-size:14px;color:var(--mut);padding:0 14px 10px">${esc(u.name)}님</p>
  <button class="${tab === 'projects' ? 'on' : ''}" data-tab="projects">진단 프로젝트 내역</button><button class="${tab === 'account' || tab === 'withdraw' ? 'on' : ''}" data-tab="account">회원 정보</button><button class="${tab === 'inquiry' ? 'on' : ''}" data-tab="inquiry">문의하기</button><button data-buy>새 진단 신청</button><button data-act="logout">로그아웃</button></nav>
  <section class="main">${body}</section></div>`;

  // 자료 보내기 폼 (결제완료 상태의 상세 화면)
  const sel = ps.find(x => x.id === ui.sel);
  if (sel && document.getElementById('ff')) bindMaterials(sel);
  if (sel) bindReport(sel);
  // 입금 전 신청 취소 (실서비스: POST /api/orders/:id/cancel)
  const bcx = document.getElementById('bcx');
  if (sel && bcx) bcx.onclick = async () => {
    if (!(await ask('신청을 취소할까요?', '입금 전이라 바로 취소돼요. 이미 입금하셨다면 취소하지 말고 문의해 주세요.', '신청 취소', '돌아가기'))) return;
    const r = await be.cancel(sel.id);
    if (!r.ok) {
      bcx.parentElement!.querySelector('.err')?.remove();
      bcx.insertAdjacentHTML('afterend', `<p class="err" role="alert">${esc(r.error)}</p>`);
      return;
    }
    void render();
  };
  if (sel) bindRefundAsk(sel);
  if (ui.tab === 'withdraw') bindWithdraw();

  // 비밀번호 바꾸기: 지금 비밀번호 확인 → 가입과 같은 규칙 (실서비스: POST /api/auth/password, 다른 기기 로그인은 끊김)
  const pf = document.getElementById('pf') as HTMLFormElement | null;
  if (pf) {
    const pc = $<HTMLInputElement>('pc'), p1 = $<HTMLInputElement>('pn1'), p2 = $<HTMLInputElement>('pn2');
    [pc, p1, p2].forEach(x => limitTyping(x, LIMITS.password));
    pf.onsubmit = async e => {
      e.preventDefault();
      const r = checkPassword(p1.value);
      const errs: [HTMLInputElement, string][] = [
        [pc, !pc.value ? '지금 비밀번호를 입력해 주세요.' : ''],
        [p1, !r.ok ? r.msg : p1.value === pc.value ? '지금 비밀번호와 다른 비밀번호로 만들어 주세요.' : ''],
        [p2, !p2.value ? '새 비밀번호를 한 번 더 입력해 주세요.' : p1.value !== p2.value ? '비밀번호가 서로 다릅니다.' : ''],
      ];
      $('pm').innerHTML = '';
      // 새 비밀번호가 틀렸어도 지금 비밀번호가 맞는지 같이 알려 줌 (하나 고치고 나서야 다른 오류가 나오지 않게). 서버는 확인만 하고 바꾸지 않음
      if (pc.value && errs.some(([, m]) => m)) {
        busy(pf, true);
        const k = await be.changePassword(pc.value, p1.value, true);
        busy(pf, false);
        if (!k.ok) errs[0][1] = k.error;
      }
      errs.forEach(([el, m]) => fieldErr(el, m));
      const bad = errs.find(([, m]) => m);
      if (bad) { goToError(bad[0]); return; }
      busy(pf, true);
      const c = await be.changePassword(pc.value, p1.value);
      busy(pf, false);
      if (!c.ok) {
        const el = c.field === 'password' ? p1 : pc;
        fieldErr(el, c.error);
        goToError(el);
        return;
      }
      // 서버가 이 기기까지 로그아웃시킴 → 안내 후 로그인 화면, 다시 로그인하면 회원 정보로
      pf.reset();
      await ask('비밀번호를 바꿨어요', '바뀐 비밀번호로 다시 로그인해 주세요.', '로그인하기', '');
      S.user = null; S.projects = []; S.admin = [];
      ui.after = 'mypage';
      go('login');
    };
  }

  // 회원 정보 저장: 회원가입과 같은 규칙(validate.ts)을 통과한 정리된 값만 저장
  const af = document.getElementById('af') as HTMLFormElement | null;
  if (af) {
    limitTyping($<HTMLInputElement>('an'), LIMITS.name);
    phoneOnly($<HTMLInputElement>('ap'));
  }
  if (af) af.onsubmit = async e => {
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
    busy(af, true);
    const r = await be.updateMe(rn.value, rp.value);
    busy(af, false);
    if (!r.ok) {
      const el = r.field === 'phone' ? ap : an;
      fieldErr(el, r.error);
      goToError(el);
      return;
    }
    await loadMe();
    an.value = rn.value;
    ap.value = rp.value;
    header();
    $('am').innerHTML = '<p class="ok">저장되었습니다.</p>';
  };
}
