// 진단 신청·결제(#checkout). 데모라 실제 결제는 없음
// 실서비스: 금액은 서버에서 정하고, PG 결제 결과를 서버에서 검증한 뒤 주문 생성
import { TOOLS } from '../data';
import { me, myProjects, save } from '../store';
import { view, modal, ui, need } from '../router';
import { esc, today, $ } from '../util';

export function checkout(): void {
  if (!need('checkout')) return;
  const u = me()!;
  view.innerHTML = `<div class="wrap" style="max-width:960px;padding-top:48px;padding-bottom:88px"><h1 style="font-size:32px">진단 신청</h1>
  <form id="f" novalidate style="display:flex;flex-wrap:wrap;gap:32px;margin-top:28px;align-items:flex-start">
  <div style="flex:999 1 420px">
  <div class="box" style="margin-top:0"><h2 style="font-size:18px">신청자 정보</h2>
  <label for="nm">이름</label><input id="nm" type="text" value="${esc(u.name)}">
  <label for="em">이메일</label><input id="em" type="email" value="${esc(u.email)}">
  <label for="ph">휴대폰 번호</label><input id="ph" type="tel" value="${esc(u.phone)}"></div>
  <div class="box"><h2 style="font-size:18px">프로젝트 간단 정보</h2>
  <label for="pn">프로젝트 이름</label><input id="pn" type="text" placeholder="예: 동네 카페 주문 웹">
  <label>사용한 AI 도구 (여러 개 선택 가능)</label><div class="chips">${TOOLS.map(t => `<label><input type="checkbox" name="tool" value="${t}">${t}</label>`).join('')}</div>
  <label>배포 여부</label><div class="chips"><label><input type="radio" name="dep" value="배포 전" checked>아직 배포 전</label><label><input type="radio" name="dep" value="배포함">이미 배포함</label></div>
  <p style="font-size:14px;color:var(--mut);margin-top:12px">저장소·배포 주소는 결제 후 마이페이지에서 보내 주시면 됩니다.</p></div>
  <div class="box"><h2 style="font-size:18px">결제 수단</h2><div class="chips" style="margin-top:12px"><label><input type="radio" name="pay" value="카드" checked>신용·체크카드</label><label><input type="radio" name="pay" value="간편결제">간편결제</label><label><input type="radio" name="pay" value="계좌이체">계좌이체</label></div>
  <label>증빙</label><div class="chips"><label><input type="radio" name="tax" value="없음" checked>필요 없음</label><label><input type="radio" name="tax" value="현금영수증">현금영수증</label><label><input type="radio" name="tax" value="세금계산서">세금계산서</label></div></div>
  </div>
  <aside style="flex:1 1 300px;margin-top:0" class="box co-sum"><h2 style="font-size:18px;margin-bottom:12px">주문 요약</h2>
  <p style="font-weight:600">바이브코딩 출시 전 전문 진단</p><p style="font-size:14px;color:var(--mut);margin-bottom:12px">실무 개발자 검토 · 7개 영역 진단 보고서</p>
  <div class="sum"><span>상품 금액</span><span>110,000원</span></div><div class="sum"><span>부가세</span><span>11,000원</span></div><div class="sum tot"><span>결제 금액</span><span>121,000원</span></div>
  <label class="cb" style="margin-top:16px"><input type="checkbox" id="ag"> 주문 내용과 <a href="#refund" target="_blank">환불 규정</a>을 확인했으며 결제에 동의합니다.</label>
  <p class="err" id="er" role="alert"></p><button class="btn full" style="margin-top:12px">121,000원 결제하기</button>
  <p style="font-size:13px;color:var(--mut);margin-top:12px">프로토타입이라 실제 결제는 일어나지 않습니다.</p></aside></form></div>`;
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
      });
      save();
      ui.sel = id;
      modal.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="결제 완료"><div style="text-align:center"><p style="font-size:40px;line-height:1">✓</p><h2 style="font-size:24px;margin-top:8px">결제가 완료되었습니다</h2><p style="color:var(--mut);margin:8px 0 22px">다음 단계: 마이페이지에서 프로젝트 자료를 보내 주세요. 자료를 받으면 진단을 시작합니다.</p><button class="btn full" data-act="toProject">프로젝트 자료 보내기</button></div></div>`;
    }, 1100);
  };
}
