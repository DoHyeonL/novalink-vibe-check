// 진단 신청·결제(#checkout). 데모라 실제 결제는 없음
// 실서비스: 금액은 서버에서 정하고, PG 결제 결과를 서버에서 검증한 뒤 주문 생성
// 신청자 정보는 회원 정보를 그대로 보여 주기만 함(칸만 회색, 고칠 수 없음). 연락처는 마이페이지 회원 정보에서만 바꿈
import { TOOLS } from '../data';
import { me, myProjects, save, logTo, PAID } from '../store';
import { view, modal, ui, need, go } from '../router';
import { esc, today, $ } from '../util';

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
  <label for="pn">프로젝트 이름</label><input id="pn" type="text" placeholder="예: 동네 카페 주문 웹">
  <label>사용한 AI 도구 (여러 개 선택 가능)</label><div class="chips">${TOOLS.map(t => `<label><input type="checkbox" name="tool" value="${t}">${t}</label>`).join('')}</div>
  <label>배포 여부</label><div class="chips"><label><input type="radio" name="dep" value="배포 전" checked>아직 배포 전</label><label><input type="radio" name="dep" value="배포함">이미 배포함</label></div>
  <p class="co-next"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg><span><b>저장소·배포 주소</b>는 결제 후 마이페이지에서 보내 주시면 됩니다.</span></p></div>
  <div class="box"><h2 style="font-size:18px">결제 수단</h2><div class="chips" style="margin-top:12px"><label><input type="radio" name="pay" value="카드" checked>신용·체크카드</label><label><input type="radio" name="pay" value="간편결제">간편결제</label></div>
  <label>증빙</label><div class="chips"><label><input type="radio" name="tax" value="없음" checked>필요 없음</label><label><input type="radio" name="tax" value="현금영수증">현금영수증</label><label><input type="radio" name="tax" value="세금계산서">세금계산서</label></div></div>
  </div>
  <aside style="flex:1 1 300px;margin-top:0" class="box co-sum"><h2 style="font-size:18px;margin-bottom:12px">주문 요약</h2>
  <p style="font-weight:600">바이브코딩 출시 전 전문 진단</p><p style="font-size:14px;color:var(--mut);margin-bottom:12px">실무 개발자 검토 · 7개 영역 진단 보고서<br>자료를 보낸 날부터 7영업일 안에 전달</p>
  <div class="sum"><span>상품 금액</span><span>110,000원</span></div><div class="sum"><span>부가세</span><span>11,000원</span></div><div class="sum tot"><span>결제 금액</span><span>121,000원</span></div>
  <div class="co-rf"><p>자료를 보내기 전까지는 <span><b>전액 환불</b>됩니다.</span></p><p>자료를 보내면 진단이 시작되어 <span><b>환불할 수 없습니다.</b></span></p></div>
  <label class="cb" style="margin-top:10px"><input type="checkbox" id="ag"><span>주문 내용과 <a href="#refund" target="_blank">환불 규정</a>을 확인했으며 결제에 동의합니다.</span></label>
  <p class="err" id="er" role="alert"></p><button class="btn full" style="margin-top:12px">121,000원 결제하기</button></aside></form></div>`;
  const f = $<HTMLFormElement>('f'), pn = $<HTMLInputElement>('pn'), ag = $<HTMLInputElement>('ag');
  f.onsubmit = e => {
    e.preventDefault();
    let m = '';
    if (!pn.value.trim()) m = '프로젝트 이름을 입력해 주세요.';
    else if (!ag.checked) m = '결제 동의에 체크해 주세요.';
    if (m) {
      $('er').textContent = m;
      return;
    }
    const fd = new FormData(f);
    modal.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-label="결제 진행"><div style="text-align:center"><div class="spin"></div><p style="font-weight:600">결제를 진행하고 있습니다</p></div></div>';
    setTimeout(() => {
      const id = 'NL-' + Date.now().toString().slice(-6);
      myProjects().unshift({
        id, name: pn.value.trim(), status: 'paid', paid: today(),
        method: fd.get('pay') as string, tax: fd.get('tax') as string, deploy: fd.get('dep') as string, tools: fd.getAll('tool') as string[],
        // 신청 당시 연락처 (화면 칸이 아니라 회원 정보에서 가져옴 → 나중에 회원 정보를 바꿔도 남음)
        applicant: { name: u.name, email: u.email, phone: u.phone },
      });
      logTo(myProjects()[0], PAID);
      save();
      ui.sel = id;
      modal.innerHTML = '';
      go('pay-done');
    }, 1100);
  };
}

/* ───── 결제 결과 ─────
   실서비스: 나이스페이 결제창 → 돌아오는 주소(서버) → 서버가 승인 API로 금액·주문을 확인한 뒤에만 주문을 만들고
   성공이면 #pay-done, 실패·취소면 #pay-fail 로 보냄. 화면은 서버가 확인한 결과만 보여 줌 */

/** 결제 완료 (데모: 방금 결제한 신청) */
export function payDone(): void {
  if (!need('mypage')) return;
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
