// 진단 신청·결제(#checkout). 체험판(demo.ts)은 실제 결제 없이 바로 결제완료
// 실서비스(http.ts): 금액은 서버가 정하고, 나이스페이 결제 결과를 서버가 승인 API 로 확인한 뒤에만 결제완료
// 신청자 정보는 회원 정보를 그대로 보여 주기만 함(칸만 회색, 고칠 수 없음). 연락처는 마이페이지 회원 정보에서만 바꿈
// 프로젝트 간단 정보: 디자인 초안(2026.12.02)의 번호 묶음 배치 + 기존 칸 이름(프로젝트 이름, 사용한 AI 도구 등)
import { TOOLS, STAGES, WORRIES } from '../data';
import { be, me, myProjects } from '../store';
import { view, modal, ui, need, go } from '../router';
import { esc, $ } from '../util';
import { looksSecret, SECRET_MSG } from '../validate';
import { fieldErr, goToError } from '../form';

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
  '보낸 코드와 자료는 진단에만 쓰이고, 보고서 전달 후 파기됩니다.',
  '주문 내용과 <a href="#refund" target="_blank">환불 규정</a>을 확인했으며 결제에 동의합니다.',
];

export function checkout(): void {
  if (!need('checkout')) return;
  const u = me()!;
  view.innerHTML = `<div class="wrap" style="max-width:960px;padding-top:48px;padding-bottom:88px"><h1 style="font-size:32px">진단 신청</h1>
  <form id="f" novalidate style="display:flex;flex-wrap:wrap;gap:32px;margin-top:28px;align-items:flex-start">
  <div style="flex:999 1 420px">
  <div class="box locked" style="margin-top:0"><h2 style="font-size:18px">신청자 정보</h2>
  <label for="nm">이름</label><input id="nm" type="text" value="${esc(u.name)}" readonly tabindex="-1">
  <label for="em">이메일</label><input id="em" type="email" value="${esc(u.email)}" readonly tabindex="-1">
  <label for="ph">휴대폰 번호</label><input id="ph" type="tel" value="${esc(u.phone)}" readonly tabindex="-1"></div>
  <div class="box"><h2 style="font-size:18px">프로젝트 간단 정보</h2>
  <div class="qg"><h3 class="qn"><i>1</i>프로젝트 정보</h3>
   <label for="pn">프로젝트 이름${req}</label><input id="pn" type="text" placeholder="예: 동네 카페 주문 웹" aria-required="true">${err('pn')}
   <label for="c1">서비스 주소 <span class="opt">선택</span></label><input id="c1" type="url" inputmode="url" placeholder="예: https://myapp.vercel.app">${err('c1')}
   <label for="c2">어떤 서비스인가요? <span class="opt">선택</span></label><textarea id="c2" placeholder="예: 동네 미용실 예약을 받는 웹입니다."></textarea>${err('c2')}
   <label>현재 상태${req}</label>${chips('stage', STAGES, 'radio')}</div>
  <div class="qg"><h3 class="qn"><i>2</i>사용한 AI 도구${req} <span class="opt">여러 개 선택 가능</span></h3>
   <p class="hint">결제 후 고른 도구에 맞는 코드 제출 방법을 안내합니다.</p>${chips('tool', TOOLS)}${err('tool0')}</div>
  <div class="qg"><h3 class="qn"><i>3</i>가장 걱정되는 점${req} <span class="opt">여러 개 선택 가능</span></h3>
   ${chips('worry', WORRIES)}${err('worry0')}
   <label for="c3">따로 알려 주고 싶은 점 <span class="opt">선택</span></label><textarea id="c3" placeholder="예: 결제 후 주문 내역이 가끔 안 남아요."></textarea>${err('c3')}
   <p class="co-next"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg><span><b>코드와 DB 구조</b>는 결제 후 마이페이지에서, 고른 도구에 맞는 방법으로 안내해 드립니다.</span></p></div></div>
  <div class="box"><h2 style="font-size:18px">결제 수단</h2><div class="chips" style="margin-top:12px"><label><input type="radio" name="pay" value="카드" checked>신용·체크카드</label><label><input type="radio" name="pay" value="간편결제">간편결제</label><label><input type="radio" name="pay" value="계좌이체">계좌이체</label></div>
  <label>증빙</label><div class="chips"><label><input type="radio" name="tax" value="없음" checked>필요 없음</label><label><input type="radio" name="tax" value="현금영수증">현금영수증</label><label><input type="radio" name="tax" value="세금계산서">세금계산서</label></div></div>
  </div>
  <aside style="flex:1 1 300px;margin-top:0" class="box co-sum"><h2 style="font-size:18px;margin-bottom:12px">주문 요약</h2>
  <p style="font-weight:600">바이브코딩 출시 전 전문 진단</p><p style="font-size:14px;color:var(--mut);margin-bottom:12px">실무 개발자 검토 · 7개 영역 진단 보고서<br>자료를 보낸 날부터 7영업일 안에 전달</p>
  <div class="sum"><span>상품 금액</span><span>110,000원</span></div><div class="sum"><span>부가세</span><span>11,000원</span></div><div class="sum tot"><span>결제 금액</span><span>121,000원</span></div>
  <div class="co-rf"><p>자료를 보내기 전까지는 <span><b>전액 환불</b>됩니다.</span></p><p>자료를 보내면 진단이 시작되어 <span><b>환불할 수 없습니다.</b></span></p></div>
  <div class="co-ag"><label class="cb"><input type="checkbox" id="agAll"><span>전체 동의</span></label>
  ${AGREE.map((t, i) => `<label class="cb"><input type="checkbox" class="ag"${!i ? ' id="ag0"' : ''}><span>[필수] ${t}</span></label>`).join('')}${err('ag0')}</div>
  <button class="btn full" style="margin-top:12px">121,000원 결제하기</button></aside></form></div>`;

  const f = $<HTMLFormElement>('f'), pn = $<HTMLInputElement>('pn');
  const c1 = $<HTMLInputElement>('c1'), c2 = $<HTMLTextAreaElement>('c2'), c3 = $<HTMLTextAreaElement>('c3');
  const agAll = $<HTMLInputElement>('agAll'), ags = [...f.querySelectorAll<HTMLInputElement>('.ag')];
  agAll.onchange = () => ags.forEach(a => (a.checked = agAll.checked));
  ags.forEach(a => (a.onchange = () => (agAll.checked = ags.every(x => x.checked))));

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
    [c1, () => text(c1, 500, '서비스 주소')],
    [c2, () => text(c2, 1000, '서비스 설명')],
    [$('tool0'), () => (picked('tool') ? '' : '사용한 AI 도구를 하나 이상 골라 주세요.')],
    [$('worry0'), () => (picked('worry') ? '' : '가장 걱정되는 점을 하나 이상 골라 주세요.')],
    [c3, () => text(c3, 1000, '따로 알려 주고 싶은 점')],
    [$('ag0'), () => (ags.every(a => a.checked) ? '' : '필수 항목에 모두 동의해 주세요.')],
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

  f.onsubmit = async e => {
    e.preventDefault();
    tried = true;
    payErr.textContent = '';
    const bad = validate();
    if (bad) { goToError(bad); return; }
    const fd = new FormData(f);
    modal.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-label="결제 진행"><div style="text-align:center"><div class="spin"></div><p style="font-weight:600">결제를 진행하고 있습니다</p></div></div>';
    // 신청 당시 연락처는 화면 칸이 아니라 회원 정보에서 (서버가 복사해 둠)
    const r = await be.order({
      name: pn.value.trim(), svcUrl: c1.value.trim(), desc: c2.value.trim(), note: c3.value.trim(),
      stage: fd.get('stage') as string, tools: fd.getAll('tool') as string[], worries: fd.getAll('worry') as string[],
      method: fd.get('pay') as string, tax: fd.get('tax') as string, agree: true,
    });
    modal.innerHTML = '';
    if (!r.ok) {
      // 서버가 짚은 칸이 있으면 그 칸 아래, 아니면 결제 버튼 아래
      const el = ({ name: pn, svcUrl: c1, tools: $('tool0'), worries: $('worry0'), agree: $('ag0') } as Record<string, HTMLElement>)[r.field || ''];
      if (el) { fieldErr(el, r.error); goToError(el); } else payErr.textContent = r.error;
      return;
    }
    ui.sel = r.id;
    go('pay-done');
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
  const p = myProjects().find(x => x.id === ui.sel);
  if (!p) { go('mypage'); return; }
  view.innerHTML = `<div class="auth pay"><h1>결제가 완료되었습니다</h1>
  <dl class="pay-dl"><dt>주문번호</dt><dd>${esc(p.id)}</dd><dt>프로젝트</dt><dd>${esc(p.name)}</dd><dt>결제 금액</dt><dd>121,000원 (${esc(p.method || '카드')})</dd><dt>결제일</dt><dd>${esc(p.paid)}</dd></dl>
  <h2>이제 프로젝트 자료를 보내 주세요</h2>
  <p class="pay-p">자료를 받으면 실무 개발자가 진단을 시작하고, 7영업일 안에 보고서를 전달합니다. 자료를 보내기 전에는 전액 환불할 수 있습니다.</p>
  <button class="btn full" data-act="toProject">프로젝트 자료 보내기</button></div>`;
}

/** 결제 실패·취소 (실서비스는 결제대행사가 준 사유를 짧게 보여 줌, 내부 오류 코드는 숨김) */
export function payFail(): void {
  view.innerHTML = `<div class="auth pay"><h1>결제가 완료되지 않았습니다</h1>
  <p class="pay-p">결제를 취소했거나 카드사 승인이 되지 않았습니다. 돈은 빠져나가지 않았으니 다시 시도해 주세요.</p>
  <button class="btn full" data-buy>다시 결제하기</button>
  <p class="pay-q">같은 문제가 계속되면 070-7537-0823 또는 connect@novalink.co.kr 로 알려 주세요.</p></div>`;
}
