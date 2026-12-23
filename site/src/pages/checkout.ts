// 진단 신청·결제(#checkout). 체험판(demo.ts)은 실제 결제 없이 바로 결제완료
// 실서비스(http.ts): 금액은 서버가 정하고, 나이스페이 결제 결과를 서버가 승인 API 로 확인한 뒤에만 결제완료
// 신청자 정보는 회원 정보를 그대로 보여 주기만 함(칸만 회색, 고칠 수 없음). 연락처는 마이페이지 회원 정보에서만 바꿈
// 프로젝트 간단 정보: 디자인 초안(2026.12.02)의 번호 묶음 배치 + 기존 칸 이름(프로젝트 이름, 사용한 AI 도구 등)
import { pixelPaid } from '../lib/pixel';
import { TOOLS, STAGES, WORRIES, bankDueText, bankLine } from '../shared/data';
import { S, be, me, myProjects } from '../store';
import { view, modal, ui, need, go, goReplace, loadFailed } from '../router';
import { busy } from './auth';
import { esc, $ } from '../lib/util';
import { checkUrl, checkBizNo, checkEmail, checkPhone, looksSecret, SECRET_MSG } from '../shared/validate';
import { fieldErr, goToError, phoneOnly, isBulkInput } from '../lib/form';
import type { TaxInfo } from '../shared/types';

// 첫 번째 칩에 id(tool0 등)를 달아 오류 문구(e-tool0)와 이동 위치로 씀
const chips = (name: string, arr: string[], type: 'checkbox' | 'radio' = 'checkbox') =>
  `<div class="chips">${arr.map((v, i) => `<label><input type="${type}" name="${name}" value="${v}"${!i ? ` id="${name}0"` : ''}${type === 'radio' && !i ? ' checked' : ''}>${v}</label>`).join('')}</div>`;
/** 필수 칸 표시 (회원가입과 같은 빨간 *) */
const req = '<span class="req" aria-hidden="true">*</span>';
/** 칸 바로 아래 오류 문구 자리 */
const err = (id: string) => `<p class="err" id="e-${id}" role="alert"></p>`;

/** 결제 전 필수 동의 (개인정보 수집·이용은 회원가입 때 받음) */
const AGREE = [
  '진단할 서비스는 제가 직접 만들었거나 운영할 권한이 있습니다.',
  '진단은 알려 드린 주소에만 하며, 서비스를 멈추게 하거나 실제 데이터를 지우는 테스트는 하지 않는다는 점을 확인했습니다.',
  '진단은 모든 문제를 찾아낸다고 보장하지 않으며, 문제를 고치는 작업은 포함되지 않습니다.',
  '보낸 코드와 자료는 진단과 진단 후 문의·추가 작업 대응에만 쓰이고, 보고서 전달 후 180일이 지나면 파기됩니다.',
  '주문 내용과 <a href="#refund" target="_blank">환불 규정</a>을 확인했으며 결제에 동의합니다.',
];

export function checkout(): void {
  if (!need('checkout')) return;
  const u = me()!;
  // 관리자 계정은 진단을 신청하지 않음 (서버도 막음). 홈의 신청 버튼을 눌러 들어온 경우 안내
  if (u.admin) {
    view.innerHTML = `<div class="wrap" style="max-width:560px;padding-top:96px;padding-bottom:120px;text-align:center"><h1 style="font-size:26px">관리자 계정으로는 진단을 신청할 수 없습니다</h1>
    <p style="color:var(--mut);margin-top:10px">신청을 시험하려면 일반 회원 계정으로 로그인해 주세요.</p><div class="cta" style="justify-content:center;margin-top:28px"><button class="btn" data-route="admin">신청 관리로 가기</button></div></div>`;
    return;
  }
  view.innerHTML = `<div class="wrap" style="max-width:960px;padding-top:48px;padding-bottom:88px"><h1 style="font-size:32px">진단 신청</h1>
  <form id="f" novalidate style="display:flex;flex-wrap:wrap;gap:32px;margin-top:28px;align-items:flex-start">
  <div style="flex:999 1 420px">
  <div class="box locked" style="margin-top:0"><h2 style="font-size:18px">신청자 정보</h2>
  <label for="nm">이름</label><input id="nm" autocomplete="nl-nm" type="text" value="${esc(u.name)}" readonly tabindex="-1">
  <label for="em">이메일</label><input id="em" autocomplete="nl-em" type="email" value="${esc(u.email)}" readonly tabindex="-1">
  <label for="ph">휴대폰 번호</label><input id="ph" autocomplete="nl-ph" type="tel" value="${esc(u.phone)}" readonly tabindex="-1"></div>
  <div class="box"><h2 style="font-size:18px">프로젝트 간단 정보</h2>
  <div class="qg"><h3 class="qn"><i>1</i>프로젝트 정보</h3>
   <label for="pn">프로젝트 이름${req}</label><input id="pn" autocomplete="nl-pn" type="text" placeholder="예: 동네 카페 주문 웹" aria-required="true">${err('pn')}
   <label for="c1">서비스 주소 <span class="opt">선택</span></label><input id="c1" autocomplete="nl-c1" type="url" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="예: https://myapp.vercel.app">${err('c1')}
   <label for="c2">어떤 서비스인가요? <span class="opt">선택</span></label><textarea id="c2" autocomplete="nl-c2" placeholder="예: 동네 미용실 예약을 받는 웹입니다."></textarea>${err('c2')}
   <label>현재 상태${req}</label>${chips('stage', STAGES, 'radio')}</div>
  <div class="qg"><h3 class="qn"><i>2</i>사용한 AI 도구${req} <span class="opt">여러 개 선택 가능</span></h3>
   <p class="hint">결제 후 고른 도구에 맞는 코드 제출 방법을 안내합니다.</p>${chips('tool', TOOLS)}${err('tool0')}</div>
  <div class="qg"><h3 class="qn"><i>3</i>가장 걱정되는 점${req} <span class="opt">여러 개 선택 가능</span></h3>
   ${chips('worry', WORRIES)}${err('worry0')}
   <label for="c3">따로 알려 주고 싶은 점 <span class="opt">선택</span></label><textarea id="c3" autocomplete="nl-c3" placeholder="예: 결제 후 주문 내역이 가끔 안 남아요."></textarea>${err('c3')}
   <p class="co-next"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg><span><b>코드와 DB 구조</b>는 결제 후 마이페이지에서, 고른 도구에 맞는 방법으로 안내해 드립니다.</span></p></div></div>
  <div class="box"><h2 style="font-size:18px">결제 수단</h2><div class="chips" style="margin-top:12px"><label><input type="radio" name="pay" value="카드" checked>신용·체크카드</label><label><input type="radio" name="pay" value="계좌이체">계좌이체 (무통장입금)</label></div>
  <div class="co-tax">
   <label for="dep">입금자명${req}</label><input id="dep" autocomplete="nl-dep" type="text" value="${esc(u.name)}" aria-describedby="h-dep">
   <p class="hint" id="h-dep">통장에 찍히는 이름이에요. 회사 이름 등 다른 이름으로 보내면 바꿔 주세요.</p>${err('dep')}
   <label>증빙</label><div class="chips"><label><input type="radio" name="tax" value="없음" checked>발급 안 함</label><label><input type="radio" name="tax" value="현금영수증">현금영수증</label><label><input type="radio" name="tax" value="세금계산서">세금계산서 (사업자)</label></div>
   <div class="tx-cash"><label>현금영수증 받을 번호</label><div class="chips"><label><input type="radio" name="cby" value="phone" checked>휴대폰 번호</label><label><input type="radio" name="cby" value="biz">사업자등록번호 (지출증빙)</label></div>
    <div class="cb-phone"><label for="txp">휴대폰 번호${req}</label><input id="txp" autocomplete="nl-txp" type="tel" inputmode="numeric" placeholder="010-1234-5678">${err('txp')}</div>
    <div class="cb-biz"><label for="txq">사업자등록번호${req}</label><input id="txq" autocomplete="nl-txq" type="text" inputmode="numeric" placeholder="000-00-00000">${err('txq')}</div></div>
   <div class="tx-biz"><label for="txn">상호${req}</label><input id="txn" autocomplete="nl-txn" type="text">${err('txn')}
    <label for="txb">사업자등록번호${req}</label><input id="txb" autocomplete="nl-txb" type="text" inputmode="numeric" placeholder="000-00-00000">${err('txb')}
    <label for="txc">대표자${req}</label><input id="txc" autocomplete="nl-txc" type="text">${err('txc')}
    <label for="txe">세금계산서 받을 이메일${req}</label><input id="txe" autocomplete="nl-txe" type="email" value="${esc(u.email)}">${err('txe')}</div></div></div>
  </div>
  <aside style="flex:1 1 300px;margin-top:0" class="box co-sum"><h2 style="font-size:18px;margin-bottom:12px">주문 요약</h2>
  <p style="font-weight:600">바이브코딩 출시 전 전문 진단</p><p style="font-size:14px;color:var(--mut);margin-bottom:12px">실무 개발자 검토 · 7개 영역 진단 보고서<br>자료를 보낸 날부터 7영업일 안에 전달</p>
  <div class="sum"><span>상품 금액</span><span>110,000원</span></div><div class="sum"><span>부가세</span><span>11,000원</span></div><div class="sum tot"><span>결제 금액</span><span>121,000원</span></div>
  <div class="co-rf"><p>자료를 보내기 전까지는 <span><b>전액 환불</b>됩니다.</span></p><p>자료를 보내면 진단이 시작되어 <span><b>환불할 수 없습니다.</b></span></p></div>
  <div class="co-ag"><label class="cb"><input type="checkbox" id="agAll"><span>전체 동의</span></label>
  ${AGREE.map((t, i) => `<label class="cb"><input type="checkbox" class="ag"${!i ? ' id="ag0"' : ''}><span>[필수] ${t}</span></label>`).join('')}${err('ag0')}</div>
  <button class="btn full" id="paybtn" style="margin-top:12px">121,000원 결제하기</button></aside></form></div>`;

  const f = $<HTMLFormElement>('f'), pn = $<HTMLInputElement>('pn');
  const c1 = $<HTMLInputElement>('c1'), c2 = $<HTMLTextAreaElement>('c2'), c3 = $<HTMLTextAreaElement>('c3');
  const agAll = $<HTMLInputElement>('agAll'), ags = [...f.querySelectorAll<HTMLInputElement>('.ag')];
  agAll.onchange = () => ags.forEach(a => (a.checked = agAll.checked));
  ags.forEach(a => (a.onchange = () => (agAll.checked = ags.every(x => x.checked))));

  /* 무통장입금: 고르면 입금자명·증빙 칸이 보이고(CSS :has) 버튼이 "신청하기"로. 결제는 입금 확인 뒤 */
  const dep = $<HTMLInputElement>('dep'), txp = $<HTMLInputElement>('txp'), txq = $<HTMLInputElement>('txq');
  const txn = $<HTMLInputElement>('txn'), txb = $<HTMLInputElement>('txb'), txc = $<HTMLInputElement>('txc'), txe = $<HTMLInputElement>('txe');
  phoneOnly(txp);
  const cashBiz = () => (new FormData(f).get('cby') as string) === 'biz';
  // 고르는 버튼을 바꾸면 숨겨지는 칸은 비움 (적던 번호가 남아 있다 다시 나타나지 않게)
  const clear = (...els: HTMLInputElement[]) => els.forEach(el => { el.value = el.defaultValue; fieldErr(el, ''); });
  const bizEls = ['txn', 'txb', 'txc', 'txe'].map(id => $<HTMLInputElement>(id));
  f.querySelectorAll<HTMLInputElement>('input[name=cby]').forEach(r => r.addEventListener('change', () => clear(txp, txq)));
  f.querySelectorAll<HTMLInputElement>('input[name=tax]').forEach(r => r.addEventListener('change', () => clear(txp, txq, ...bizEls)));
  // 붙여넣기·자동완성(+82 10-… 등)은 바로, 직접 친 값은 칸을 벗어날 때 010-1234-5678 / 000-00-00000 모양으로 정리
  const tidyPhone = () => { const r = checkPhone(txp.value); if (r.ok) txp.value = r.value; };
  txp.addEventListener('input', e => { if (isBulkInput(e)) tidyPhone(); });
  txp.addEventListener('blur', tidyPhone);
  for (const el of [txq, $<HTMLInputElement>('txb')]) el.addEventListener('blur', () => { const r = checkBizNo(el.value); if (r.ok) el.value = r.value; });
  const isBank = () => (new FormData(f).get('pay') as string) === '계좌이체';
  const tax = () => (isBank() ? (new FormData(f).get('tax') as string) : '없음');
  const payBtn = $('paybtn');
  f.addEventListener('change', () => (payBtn.textContent = isBank() ? '신청하기' : '121,000원 결제하기'));

  /* 검사: 오류는 각 칸 바로 아래에. 결제하기를 누르면 모두 한 번에 보여 주고 첫 오류 칸으로 스크롤·커서 이동.
     한 번 누른 뒤에는 고치는 대로 다시 검사해 문구가 사라짐 (회원가입과 같은 방식). 규칙은 서버 routes/orders.ts 와 같음 */
  const picked = (name: string) => f.querySelectorAll(`input[name=${name}]:checked`).length > 0;
  const text = (el: HTMLInputElement | HTMLTextAreaElement, max: number, label: string, need = false) => {
    const v = el.value.trim();
    const batchim = (label.charCodeAt(label.length - 1) - 0xac00) % 28 > 0; // 받침 있으면 을·은, 없으면 를·는
    if (need && !v) return `${label}${batchim ? '을' : '를'} 입력해 주세요.`;
    if (v.length > max) return `${label}${batchim ? '은' : '는'} ${max.toLocaleString('ko-KR')}자까지 쓸 수 있습니다.`;
    return looksSecret(v) ? SECRET_MSG : '';
  };
  const checks: [HTMLElement, () => string][] = [
    [pn, () => text(pn, 60, '프로젝트 이름', true)],
    [c1, () => { if (!c1.value.trim()) return ''; const r = checkUrl(c1.value); return r.ok ? text(c1, 500, '서비스 주소') : r.msg; }],
    [c2, () => text(c2, 1000, '서비스 설명')],
    [$('tool0'), () => (picked('tool') ? '' : '사용한 AI 도구를 하나 이상 골라 주세요.')],
    [$('worry0'), () => (picked('worry') ? '' : '가장 걱정되는 점을 하나 이상 골라 주세요.')],
    [c3, () => text(c3, 1000, '따로 알려 주고 싶은 점')],
    // 무통장입금일 때만 (서버 routes/orders.ts 와 같은 규칙)
    [dep, () => (isBank() ? text(dep, 20, '입금자명', true) : '')],
    [txp, () => { if (tax() !== '현금영수증' || cashBiz()) return ''; const r = checkPhone(txp.value); return r.ok ? '' : r.msg; }],
    [txq, () => { if (tax() !== '현금영수증' || !cashBiz()) return ''; const r = checkBizNo(txq.value); return r.ok ? '' : r.msg; }],
    [txn, () => (tax() === '세금계산서' ? text(txn, 50, '상호', true) : '')],
    [txb, () => { if (tax() !== '세금계산서') return ''; const r = checkBizNo(txb.value); return r.ok ? '' : r.msg; }],
    [txc, () => (tax() === '세금계산서' ? text(txc, 30, '대표자 이름', true) : '')],
    [txe, () => { if (tax() !== '세금계산서') return ''; const r = checkEmail(txe.value); return r.ok ? '' : r.msg; }],
    [$('ag0'),() => (ags.every(a => a.checked) ? '' : '필수 항목에 모두 동의해 주세요.')],
  ];
  let tried = false;
  /** 모든 칸을 검사해 문구를 켜고 끔. 첫 번째 오류 칸(동의는 처음 빠진 체크박스)을 돌려줌 */
  const validate = (): HTMLElement | null => {
    let first: HTMLElement | null = null;
    for (const [el, rule] of checks) {
      const m = rule();
      fieldErr(el, m);
      if (m && !first) first = el.id === 'ag0' ? ags.find(a => !a.checked)! : el;
    }
    return first;
  };
  f.addEventListener('input', () => { if (tried) validate(); });
  f.addEventListener('change', () => { if (tried) validate(); });

  const payErr = document.createElement('p');
  payErr.className = 'err';
  payErr.setAttribute('role', 'alert');
  f.querySelector('aside')!.appendChild(payErr);

  /* 보내는 동안: 버튼을 막고 진행 창을 띄움(Esc 로 안 닫힘, main.ts). 끝나면 둘 다 풂 */
  let sending = false;
  const lock = (on: boolean) => { sending = on; busy(f, on); if (!on) modal.innerHTML = ''; };
  // 휴대폰에서 결제 화면으로 넘어갔다가 뒤로 가기로 돌아오면 멈춘 화면이 그대로 되살아나므로 풀어 줌
  addEventListener('pageshow', e => { if (e.persisted && sending && f.isConnected) lock(false); });

  f.onsubmit = async e => {
    e.preventDefault();
    if (sending) return;
    tried = true;
    payErr.textContent = '';
    const bad = validate();
    if (bad) { goToError(bad); return; }
    const fd = new FormData(f);
    const bank = isBank(), tx = tax();
    // 증빙 발급 정보: 고른 증빙에 필요한 칸만, 검사를 통과한 정리된 값으로 (서버가 같은 규칙으로 다시 검사)
    const taxInfo: TaxInfo | undefined = tx === '현금영수증' ? (cashBiz() ? { bizNo: (checkBizNo(txq.value) as { value: string }).value } : { phone: (checkPhone(txp.value) as { value: string }).value })
      : tx === '세금계산서' ? { bizName: txn.value.trim(), bizNo: (checkBizNo(txb.value) as { value: string }).value, ceo: txc.value.trim(), email: (checkEmail(txe.value) as { value: string }).value }
      : undefined;
    lock(true);
    modal.innerHTML = `<div class="modal" data-lock role="dialog" aria-modal="true" aria-label="${bank ? '신청 접수' : '결제 진행'}"><div style="text-align:center"><div class="spin"></div><p style="font-weight:600">${bank ? '신청을 접수하고 있습니다' : '결제를 진행하고 있습니다'}</p></div></div>`;
    // 신청 당시 연락처는 화면 칸이 아니라 회원 정보에서 (서버가 복사해 둠). 금액도 서버가 정함
    const r = await be.order({
      name: pn.value.trim(), svcUrl: c1.value.trim(), desc: c2.value.trim(), note: c3.value.trim(),
      stage: fd.get('stage') as string, tools: fd.getAll('tool') as string[], worries: fd.getAll('worry') as string[],
      method: fd.get('pay') as string, tax: tx, taxInfo, depositor: bank ? dep.value.trim() : undefined, agree: true,
    });
    lock(false);
    if (!r.ok) {
      // 서버가 짚은 칸이 있으면 그 칸 아래, 아니면 결제 버튼 아래
      const el = ({ name: pn, svcUrl: c1, tools: $('tool0'), worries: $('worry0'), agree: $('ag0'), dep, txp, txq, txn, txb, txc, txe } as Record<string, HTMLElement>)[r.field || ''];
      if (el) { fieldErr(el, r.error); goToError(el); } else payErr.textContent = r.error;
      return;
    }
    // 무통장입금은 바로 입금 안내 화면(pay-done 이 입금 대기면 계좌를 보여 줌), 카드는 결제 완료 화면
    ui.sel = r.id;
    // 신청 화면은 기록에서 바꿔 끼움 → 완료 화면에서 뒤로 가기를 눌러도 빈 신청서로 돌아가지 않음
    goReplace('pay-done');
  };
}

/* ───── 결제 결과 ─────
   실서비스: 나이스페이 결제창 → 돌아오는 주소(서버) → 서버가 승인 API로 금액·주문을 확인한 뒤에만 주문을 만들고
   성공이면 #pay-done, 실패·취소면 #pay-fail 로 보냄. 화면은 서버가 확인한 결과만 보여 줌 */

/** 결제 완료: 방금 결제한 신청. 나이스페이에서 돌아오면 서버가 /?order=주문번호#pay-done 으로 보냄 */
export function payDone(): void {
  if (!need('mypage')) return;
  const q = new URLSearchParams(location.search).get('order');
  if (q) {
    ui.sel = q;
    history.replaceState(null, '', location.pathname + location.hash); // 새로고침해도 주소에 주문번호가 남지 않게
  }
  if (S.loadFail) { view.innerHTML = `<div class="auth">${loadFailed()}</div>`; return; }
  const p = myProjects().find(x => x.id === ui.sel);
  if (!p) { go('mypage'); return; }
  if (p.status === 'wait' && p.bank) { view.innerHTML = bankInfo(p.id, p.name, p.bank.depositor, p.bank.due, true); return; }
  pixelPaid(p.id, p.leadId);
  view.innerHTML = `<div class="auth pay"><h1>결제가 완료되었습니다</h1>
  <dl class="pay-dl"><dt>주문번호</dt><dd>${esc(p.id)}</dd><dt>프로젝트</dt><dd>${esc(p.name)}</dd><dt>결제 금액</dt><dd>121,000원 (${esc(p.method || '카드')})</dd><dt>결제일</dt><dd>${esc(p.paid)}</dd></dl>
  <h2>이제 프로젝트 자료를 보내 주세요</h2>
  <p class="pay-p">자료를 받으면 실무 개발자가 진단을 시작하고, 7영업일 안에 보고서를 전달합니다. 자료를 보내기 전에는 전액 환불할 수 있습니다.</p>
  <button class="btn full" data-act="toProject">프로젝트 자료 보내기</button></div>`;
}

/** 무통장입금 안내 (신청 직후 화면 · 마이페이지 입금 대기 상세 공통). 같은 내용을 메일로도 보내요(서버) */
export function bankInfo(id: string, name: string, depositor: string, due: string, page: boolean): string {
  const dl = `<dl class="pay-dl"><dt>입금 계좌</dt><dd>${esc(bankLine())}</dd><dt>입금 금액</dt><dd>121,000원</dd><dt>입금자명</dt><dd>${esc(depositor)}</dd>${page ? `<dt>입금 기한</dt><dd>${bankDueText(due)}까지</dd>` : ''}<dt>주문번호</dt><dd>${esc(id)}</dd><dt>프로젝트</dt><dd>${esc(name)}</dd></dl>`;
  const note = `<p class="pay-p">입금이 확인되면 결제완료로 바뀌고, 그때부터 마이페이지에서 프로젝트 자료를 보낼 수 있어요.</p>`;
  if (!page) return dl + note;
  return `<div class="auth pay"><h1>신청이 접수되었습니다</h1><p class="pay-p" style="margin-top:8px">아래 계좌로 입금해 주세요.</p>${dl}${note}
  <button class="btn full" data-route="mypage">마이페이지로</button></div>`;
}

/** 결제 실패·취소 (실서비스는 결제대행사가 준 사유를 짧게 보여 줌, 내부 오류 코드는 숨김) */
export function payFail(): void {
  view.innerHTML = `<div class="auth pay"><h1>결제가 완료되지 않았습니다</h1>
  <p class="pay-p">결제를 취소했거나 카드사 승인이 되지 않았습니다. 돈은 빠져나가지 않았으니 다시 시도해 주세요.</p>
  <button class="btn full" data-buy>다시 결제하기</button>
  <p class="pay-q">같은 문제가 계속되면 070-7537-0823 또는 connect@novalink.co.kr 로 알려 주세요.</p></div>`;
}
