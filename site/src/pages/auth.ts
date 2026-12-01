// 로그인(#login) · 회원가입(#signup)
import { S, save } from '../store';
import { view, ui, go } from '../router';
import { $ } from '../util';

/** 로그인·가입 후 원래 가려던 화면(없으면 마이페이지)으로 */
const back = () => {
  const r = ui.after || 'mypage';
  ui.after = null;
  go(r);
};

export function login(): void {
  view.innerHTML = `<div class="auth"><h1>로그인</h1><p style="color:var(--mut);margin-top:8px">진단 신청과 진행 상황 확인을 위해 로그인해 주세요.</p>
  <form id="f" novalidate><label for="em">이메일</label><input id="em" type="email" autocomplete="email" required>
  <label for="pw">비밀번호</label><input id="pw" type="password" autocomplete="current-password" required>
  <p class="err" id="er" role="alert"></p><button class="btn full" style="margin-top:20px">로그인</button></form>
  <p style="text-align:center;margin-top:20px;font-size:15px;color:var(--mut)">아직 회원이 아니신가요? <button class="lnk" data-route="signup">회원가입</button></p>
  <p class="demo">데모 계정: demo@novalink.kr / demo1234 (진행 상태별 샘플 프로젝트 3건이 들어 있습니다)</p></div>`;
  const em = $<HTMLInputElement>('em'), pw = $<HTMLInputElement>('pw');
  $<HTMLFormElement>('f').onsubmit = e => {
    e.preventDefault();
    const u = S.users.find(x => x.email === em.value.trim().toLowerCase() && x.pw === pw.value);
    if (!u) {
      $('er').textContent = '이메일 또는 비밀번호가 맞지 않습니다.';
      return;
    }
    S.session = u.email;
    save();
    back();
  };
}

export function signup(): void {
  view.innerHTML = `<div class="auth"><h1>회원가입</h1><p style="color:var(--mut);margin-top:8px">가입하면 진단 신청 내역과 진행 상황을 마이페이지에서 볼 수 있습니다.</p>
  <form id="f" novalidate><label for="nm">이름</label><input id="nm" type="text" autocomplete="name">
  <label for="em">이메일</label><input id="em" type="email" autocomplete="email">
  <label for="ph">휴대폰 번호</label><input id="ph" type="tel" autocomplete="tel" placeholder="010-0000-0000">
  <label for="pw">비밀번호</label><input id="pw" type="password" autocomplete="new-password" placeholder="8자 이상">
  <label for="pw2">비밀번호 확인</label><input id="pw2" type="password" autocomplete="new-password">
  <div style="margin-top:20px;border:1px solid var(--ln);border-radius:12px;padding:8px 16px">
  <label class="cb"><input type="checkbox" id="all"> <b>전체 동의</b></label>
  <label class="cb"><input type="checkbox" class="ag" data-req> [필수] 이용약관 동의 <a class="cb-v" href="#terms" target="_blank">보기</a></label>
  <label class="cb"><input type="checkbox" class="ag" data-req> [필수] 개인정보 수집·이용 동의 <a class="cb-v" href="#privacy" target="_blank">보기</a></label>
  <label class="cb"><input type="checkbox" class="ag"> [선택] 진단 소식 및 혜택 알림 수신</label></div>
  <p class="err" id="er" role="alert"></p><button class="btn full" style="margin-top:20px">가입하기</button></form>
  <p style="text-align:center;margin-top:20px;font-size:15px;color:var(--mut)">이미 회원이신가요? <button class="lnk" data-route="login">로그인</button></p></div>`;
  const nm = $<HTMLInputElement>('nm'), em = $<HTMLInputElement>('em'), ph = $<HTMLInputElement>('ph'),
    pw = $<HTMLInputElement>('pw'), pw2 = $<HTMLInputElement>('pw2'), all = $<HTMLInputElement>('all');
  // 전체 동의 ↔ 개별 동의 연동
  const ags = [...document.querySelectorAll<HTMLInputElement>('.ag')];
  all.onchange = () => ags.forEach(a => (a.checked = all.checked));
  ags.forEach(a => (a.onchange = () => (all.checked = ags.every(x => x.checked))));
  $<HTMLFormElement>('f').onsubmit = e => {
    e.preventDefault();
    const email = em.value.trim().toLowerCase();
    let m = '';
    if (!nm.value.trim()) m = '이름을 입력해 주세요.';
    else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) m = '이메일 형식을 확인해 주세요.';
    else if (S.users.some(u => u.email === email)) m = '이미 가입된 이메일입니다.';
    else if (!/^01[0-9]-?\d{3,4}-?\d{4}$/.test(ph.value.trim())) m = '휴대폰 번호를 확인해 주세요.';
    else if (pw.value.length < 8) m = '비밀번호는 8자 이상이어야 합니다.';
    else if (pw.value !== pw2.value) m = '비밀번호가 서로 다릅니다.';
    else if (ags.filter(a => a.dataset.req !== undefined).some(a => !a.checked)) m = '필수 약관에 동의해 주세요.';
    if (m) {
      $('er').textContent = m;
      return;
    }
    S.users.push({ email, pw: pw.value, name: nm.value.trim(), phone: ph.value.trim() });
    S.session = email;
    save();
    back();
  };
}
