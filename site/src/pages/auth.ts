// 로그인(#login) · 회원가입(#signup) · 비밀번호 찾기(#find)
import { be, me, loadMe } from '../store';
import { view, ui, goReplace } from '../router';
import { $, esc } from '../lib/util';
import { pixelSignup } from '../lib/pixel';
import { fieldErr, goToError, isBulkInput, limitTyping, phoneOnly } from '../lib/form';
import { LIMITS, PASSWORD_RULE, checkEmail, checkName, checkPassword, checkPhone, type Check } from '../shared/validate';

/** 누르는 동안 버튼을 막아 두 번 보내지 않게 (끝나면 풀기) */
export const busy = (f: HTMLFormElement, on: boolean): void => {
  f.querySelectorAll<HTMLButtonElement>('button:not([type=button])').forEach(b => (b.disabled = on));
};

/** 로그인·가입 후 원래 가려던 화면(없으면 마이페이지)으로 */
const back = async () => {
  await loadMe();
  const r = ui.after || (me()?.admin ? 'admin' : 'mypage');
  ui.after = null;
  // 로그인·가입 화면은 기록에서 바꿔 끼움 → 다음 화면에서 뒤로 가기를 눌러도 로그인 화면으로 돌아가지 않음
  goReplace(r);
};

/** 이미 로그인했는데 로그인·가입·찾기 화면에 오면(뒤로 가기 등) 내 화면으로 */
const signedIn = (): boolean => {
  const u = me();
  if (u) goReplace(u.admin ? 'admin' : 'mypage');
  return !!u;
};

export function login(): void {
  if (signedIn()) return;
  // 로그인이 끝나 이리로 온 경우(main.ts EXPIRED)는 안내 문장만 바꿔 한 번 보여 줌
  const intro = ui.expired ? '로그인 시간이 지났습니다. 다시 로그인하면 보던 화면으로 돌아갑니다.' : '진단 신청과 진행 상황 확인을 위해 로그인해 주세요.';
  ui.expired = false;
  view.innerHTML = `<div class="auth"><h1>로그인</h1><p style="color:var(--mut);margin-top:8px">${intro}</p>
  <form id="f" novalidate><label for="em">이메일</label><input id="em" autocomplete="nl-em" type="email" autocapitalize="off" spellcheck="false" required>
  <label for="pw">비밀번호</label><input id="pw" type="password" autocomplete="off" required>
  <p class="err" id="er" role="alert"></p><button class="btn full" style="margin-top:20px">로그인</button></form>
  <p class="fnd"><button class="lnk" data-route="find-email">이메일 찾기</button><button class="lnk" data-route="find">비밀번호 찾기</button></p>
  <p style="text-align:center;margin-top:8px;font-size:15px;color:var(--mut)">아직 회원이 아니신가요? <button class="lnk" data-route="signup">회원가입</button></p>
  ${be.demo ? '<p class="demo">체험 계정: demo@novalink.kr / demo1234 (진행 상태별 샘플 프로젝트 3건)</p>' : ''}</div>`;
  const em = $<HTMLInputElement>('em'), pw = $<HTMLInputElement>('pw');
  limitTyping(em, LIMITS.email);
  limitTyping(pw, LIMITS.password);
  const f = $<HTMLFormElement>('f');
  f.onsubmit = async e => {
    e.preventDefault();
    $('er').textContent = '';
    busy(f, true);
    const r = await be.login(em.value, pw.value);
    busy(f, false);
    if (!r.ok) {
      $('er').textContent = r.error;
      return;
    }
    await back();
  };
}

/* 회원가입: 필수 칸은 빨간 *, 오류는 칸 바로 아래. 가입하기를 누르면 첫 번째 오류 칸으로 스크롤·커서 이동
   이름·이메일·휴대폰은 검사를 통과한 "정리된 값"만 저장해요 (규칙은 validate.ts) */
export function signup(): void {
  if (signedIn()) return;
  const req = '<span class="req" aria-hidden="true">*</span>';
  view.innerHTML = `<div class="auth"><h1>회원가입</h1><p style="color:var(--mut);margin-top:8px">가입하면 진단 신청 내역과 진행 상황을 마이페이지에서 볼 수 있습니다.</p>
  <form id="f" novalidate><label for="nm">이름${req}</label><input id="nm" autocomplete="nl-nm" type="text" aria-required="true"><p class="err" id="e-nm"></p>
  <label for="em">이메일${req}</label><input id="em" autocomplete="nl-em" type="email" inputmode="email" autocapitalize="off" spellcheck="false" aria-required="true" placeholder="name@example.com"><p class="err" id="e-em"></p>
  <label for="ph">휴대폰 번호${req}</label><input id="ph" autocomplete="nl-ph" type="tel" inputmode="numeric" aria-required="true" placeholder="010-0000-0000"><p class="err" id="e-ph"></p>
  <label for="pw">비밀번호${req}</label><input id="pw" type="password" autocomplete="new-password" aria-required="true" aria-describedby="h-pw"><p class="hint" id="h-pw">${PASSWORD_RULE}</p><p class="err" id="e-pw"></p>
  <label for="pw2">비밀번호 확인${req}</label><input id="pw2" type="password" autocomplete="new-password" aria-required="true"><p class="err" id="e-pw2"></p>
  <div style="margin-top:20px;border:1px solid var(--ln);border-radius:12px;padding:8px 16px">
  <label class="cb"><input type="checkbox" id="all"> <b>전체 동의</b></label>
  <label class="cb"><input type="checkbox" class="ag" id="ag0" data-req> [필수] 만 14세 이상입니다</label>
  <label class="cb"><input type="checkbox" class="ag" id="ag1" data-req> [필수] 이용약관 동의 <a class="cb-v" href="#terms" target="_blank">보기</a></label>
  <label class="cb"><input type="checkbox" class="ag" id="ag2" data-req> [필수] 개인정보 수집·이용 동의 <button type="button" class="cb-v" data-pv="pv2" aria-expanded="false" aria-controls="pv2">보기</button></label>
  <div class="pv" id="pv2" hidden><table><tr><th>목적</th><td>회원 확인과 로그인, 진단 진행과 결과 안내</td></tr><tr><th>항목</th><td>이름, 이메일, 휴대폰 번호, 비밀번호</td></tr><tr><th>보유 기간</th><td>탈퇴할 때까지 (결제 기록은 전자상거래법에 따라 5년)</td></tr></table><p>동의하지 않을 수 있어요. 다만 동의하지 않으면 가입할 수 없어요. 자세한 내용은 <a href="#privacy" target="_blank">개인정보처리방침</a>에 있어요.</p></div>
  <label class="cb"><input type="checkbox" class="ag"> [선택] 진단 소식 및 혜택 알림 수신 <button type="button" class="cb-v" data-pv="pv3" aria-expanded="false" aria-controls="pv3">보기</button></label>
  <div class="pv" id="pv3" hidden><table><tr><th>목적</th><td>진단 소식과 혜택 안내 (이메일·문자)</td></tr><tr><th>항목</th><td>이메일, 휴대폰 번호</td></tr><tr><th>보유 기간</th><td>동의를 철회하거나 탈퇴할 때까지</td></tr></table><p>동의하지 않아도 서비스는 그대로 이용할 수 있고, 언제든 철회할 수 있어요.</p></div></div><p class="err" id="e-ag0"></p>
  <button class="btn full" style="margin-top:20px">가입하기</button></form>
  <p style="text-align:center;margin-top:20px;font-size:15px;color:var(--mut)">이미 회원이신가요? <button class="lnk" data-route="login">로그인</button></p></div>`;
  const nm = $<HTMLInputElement>('nm'), em = $<HTMLInputElement>('em'), ph = $<HTMLInputElement>('ph'),
    pw = $<HTMLInputElement>('pw'), pw2 = $<HTMLInputElement>('pw2'), all = $<HTMLInputElement>('all');
  // 동의 내용 보기: 체크는 건드리지 않고 그 아래에 펼침
  document.querySelectorAll<HTMLButtonElement>('[data-pv]').forEach(b => (b.onclick = e => {
    e.preventDefault();
    const box = $(b.dataset.pv!);
    box.hidden = !box.hidden;
    b.setAttribute('aria-expanded', String(!box.hidden));
    b.textContent = box.hidden ? '보기' : '닫기';
  }));
  // 전체 동의 ↔ 개별 동의 연동
  const ags = [...document.querySelectorAll<HTMLInputElement>('.ag')];
  const reqAgs = ags.filter(a => a.dataset.req !== undefined);
  let submitted = false; // 가입하기를 한 번 누른 뒤에는 빈 칸도 오류 표시
  // 칸별 최대 글자 수 (직접 칠 때는 더 안 써짐, 붙여넣기로 넘치면 검사에서 안내)
  limitTyping(nm, LIMITS.name);
  limitTyping(em, LIMITS.email);
  phoneOnly(ph); // 휴대폰: 숫자만, 11자리까지
  limitTyping(pw, LIMITS.password);
  limitTyping(pw2, LIMITS.password);
  const agErr = () => fieldErr(reqAgs[0], submitted && reqAgs.some(a => !a.checked) ? '필수 항목에 모두 동의해 주세요.' : '');
  all.onchange = () => { ags.forEach(a => (a.checked = all.checked)); agErr(); };
  ags.forEach(a => (a.onchange = () => { all.checked = ags.every(x => x.checked); agErr(); }));

  // 칸별 검사: 오류 문구(통과면 '')를 돌려주고, 통과한 값은 정리된 모양으로 칸에 다시 넣음
  const tidy = (el: HTMLInputElement, r: Check) => {
    if (r.ok && el.value !== r.value) el.value = r.value;
    return r.ok ? '' : r.msg;
  };
  const rules: [HTMLInputElement, () => string][] = [
    [nm, () => tidy(nm, checkName(nm.value))],
    [em, () => {
      const m = tidy(em, checkEmail(em.value));
      return m;
    }],
    [ph, () => tidy(ph, checkPhone(ph.value))],
    [pw, () => { const r = checkPassword(pw.value); return r.ok ? '' : r.msg; }],
    [pw2, () => (!pw2.value ? '비밀번호를 한 번 더 입력해 주세요.' : pw.value !== pw2.value ? '비밀번호가 서로 다릅니다.' : '')],
  ];
  const run = (el: HTMLInputElement, rule: () => string) => {
    const m = rule();
    fieldErr(el, m);
    return m;
  };
  for (const [el, rule] of rules) {
    // 칸을 벗어날 때 검사 (아직 아무것도 안 쓴 칸은 가입하기 전까지 조용히)
    el.addEventListener('blur', () => { if (el.value || submitted) run(el, rule); });
    el.addEventListener('input', e => {
      // 휴대폰: 붙여넣기·자동완성(+82 10-… 등)은 바로 010-…으로 정리
      if (el === ph && isBulkInput(e)) { const r = checkPhone(ph.value); if (r.ok) ph.value = r.value; }
      // 이미 오류가 떠 있는 칸은 고치는 대로 다시 검사 (맞게 고치면 문구가 바로 사라짐)
      if (el.hasAttribute('aria-invalid')) run(el, rule);
      if (el === pw && pw2.hasAttribute('aria-invalid')) run(pw2, rules[4][1]);
    });
  }

  const form = $<HTMLFormElement>('f');
  form.onsubmit = async e => {
    e.preventDefault();
    submitted = true;
    const bad = rules.filter(([el, rule]) => run(el, rule)).map(([el]) => el);
    agErr();
    const agBad = reqAgs.find(a => !a.checked);
    if (agBad) bad.push(agBad);
    if (bad.length) {
      goToError(bad[0]);
      return;
    }
    busy(form, true);
    const r = await be.signup({ name: nm.value, email: em.value, phone: ph.value, password: pw.value, marketing: ags[3].checked });
    busy(form, false);
    if (!r.ok) {
      // 서버가 알려 준 칸 아래에 (이미 가입된 이메일 등), 칸이 없으면 동의 칸 아래에
      const el = ({ name: nm, email: em, phone: ph, password: pw } as Record<string, HTMLInputElement>)[r.field || ''] || reqAgs[0];
      fieldErr(el, r.error);
      goToError(el);
      return;
    }
    pixelSignup(r.eventId);
    await back();
  };
}

/* ───── 이메일(아이디) 찾기: 가입 때 쓴 이름 + 휴대폰 번호 → 일부만 가린 이메일 ─────
   이메일이 곧 아이디. 전체 주소는 서버도 보내지 않음(no****@gmail.com). 찾기 횟수는 서버가 제한 */
export function findEmail(): void {
  if (signedIn()) return;
  view.innerHTML = `<div class="auth"><h1>이메일 찾기</h1><p style="color:var(--mut);margin-top:8px">가입할 때 입력한 이름과 휴대폰 번호를 넣어 주세요.</p>
  <form id="f" novalidate><label for="nm">이름</label><input id="nm" autocomplete="nl-nm" type="text"><p class="err" id="e-nm"></p>
  <label for="ph">휴대폰 번호</label><input id="ph" autocomplete="nl-ph" type="tel" inputmode="numeric" placeholder="010-0000-0000"><p class="err" id="e-ph"></p>
  <p class="err" id="er" role="alert"></p><button class="btn full" style="margin-top:20px">이메일 찾기</button></form>
  <div id="res" role="status"></div>
  <p class="fnd"><button class="lnk" data-route="login">로그인</button><button class="lnk" data-route="find">비밀번호 찾기</button></p></div>`;
  const f = $<HTMLFormElement>('f'), nm = $<HTMLInputElement>('nm'), ph = $<HTMLInputElement>('ph');
  limitTyping(nm, LIMITS.name);
  phoneOnly(ph);
  f.onsubmit = async e => {
    e.preventDefault();
    $('er').textContent = '';
    $('res').innerHTML = '';
    const rn = checkName(nm.value), rp = checkPhone(ph.value);
    fieldErr(nm, rn.ok ? '' : rn.msg);
    fieldErr(ph, rp.ok ? '' : rp.msg);
    if (!rn.ok || !rp.ok) { goToError(!rn.ok ? nm : ph); return; }
    busy(f, true);
    const r = await be.findEmail(rn.value, rp.value);
    busy(f, false);
    if (!r.ok) {
      const el = r.field === 'name' ? nm : r.field === 'phone' ? ph : null;
      if (el) { fieldErr(el, r.error); goToError(el); } else $('er').textContent = r.error;
      return;
    }
    $('res').innerHTML = r.emails.length
      ? `<div class="fnd-r"><p>가입한 이메일입니다.</p><ul>${r.emails.map(m => `<li>${esc(m)}</li>`).join('')}</ul><button class="btn full" data-route="login">로그인하기</button></div>`
      : `<div class="fnd-r"><p>입력한 정보로 가입한 회원이 없습니다. 이름과 번호를 다시 확인하거나 새로 가입해 주세요.</p><button class="btn full ghost" data-route="signup">회원가입</button></div>`;
  };
}

/* ───── 비밀번호 찾기: 한 화면에서 이메일 → 인증번호 → 새 비밀번호 ─────
   이메일만 넣고 바로 바꾸게 하면 남의 계정을 가로챌 수 있어서, 메일로 받은 인증번호를 확인한 뒤에 바꿔요.
   실서비스(서버)에서 지킬 것
   - 가입 여부와 관계없이 같은 안내 (이메일로 회원 여부를 알아낼 수 없게)
   - 인증번호는 서버가 만든 6자리 난수, 5분 유효, 한 번만 사용, 5번 틀리면 새로 받기, 같은 이메일·IP 요청 횟수 제한
   - 바꾸면 다른 기기의 로그인을 모두 끊고, 바꿨다는 알림 메일 보내기 */
const CODE_MIN = 5;

/** 인증번호 칸 오른쪽 남은 시간(05:00 → 00:00, 빨강). 다시 받으면 처음부터. 화면을 떠나면 저절로 멈춤 */
let timer = 0;
function countdown(cd: HTMLInputElement, out: HTMLElement, onEnd: () => void): void {
  clearInterval(timer);
  const end = Date.now() + CODE_MIN * 60_000;
  const tick = () => {
    if (!out.isConnected) { clearInterval(timer); return; }
    const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    out.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    out.setAttribute('aria-label', `남은 시간 ${Math.floor(s / 60)}분 ${s % 60}초`);
    if (!s) { clearInterval(timer); onEnd(); }
  };
  tick();
  timer = window.setInterval(tick, 1000);
}

export function find(): void {
  if (signedIn()) return;
  let email = '', token = '';
  view.innerHTML = `<div class="auth"><h1>비밀번호 찾기</h1><p style="color:var(--mut);margin-top:8px">가입한 이메일로 인증번호를 보내 드립니다. 확인하면 이 화면에서 바로 새 비밀번호를 만들 수 있습니다.</p>
  <form id="f1" novalidate><label for="em">이메일</label><div class="fx"><input id="em" autocomplete="nl-em" type="email" inputmode="email" autocapitalize="off" spellcheck="false" placeholder="name@example.com"><button class="btn sm" id="send">인증번호 받기</button></div><p class="err" id="e-em"></p></form>
  <form id="f2" novalidate hidden><p class="ok" role="status" id="sent"></p>
  <label for="cd">인증번호</label><div class="fx"><span class="cd-w"><input id="cd" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6자리 숫자"><span class="cd-t" id="cdt" role="timer"></span></span><button class="btn sm" id="cdok">확인</button></div><p class="err" id="e-cd"></p><div id="demo"></div></form>
  <form id="f3" novalidate hidden><p class="ok" role="status">인증되었습니다. 새 비밀번호를 만들어 주세요.</p><input type="email" autocomplete="username" id="un" hidden>
  <label for="pw">새 비밀번호</label><input id="pw" type="password" autocomplete="new-password" aria-describedby="h-pw"><p class="hint" id="h-pw">${PASSWORD_RULE}</p><p class="err" id="e-pw"></p>
  <label for="pw2">새 비밀번호 확인</label><input id="pw2" type="password" autocomplete="new-password"><p class="err" id="e-pw2"></p>
  <button class="btn full" style="margin-top:20px">비밀번호 바꾸기</button></form>
  <p style="text-align:center;margin-top:20px;font-size:15px;color:var(--mut)">비밀번호가 생각나셨나요? <button class="lnk" data-route="login">로그인</button></p></div>`;
  const em = $<HTMLInputElement>('em'), cd = $<HTMLInputElement>('cd'), pw = $<HTMLInputElement>('pw'), pw2 = $<HTMLInputElement>('pw2');
  const f1 = $<HTMLFormElement>('f1'), f2 = $<HTMLFormElement>('f2'), f3 = $<HTMLFormElement>('f3');
  limitTyping(em, LIMITS.email);
  limitTyping(pw, LIMITS.password);
  limitTyping(pw2, LIMITS.password);
  cd.addEventListener('input', () => { cd.value = cd.value.replace(/\D/g, '').slice(0, 6); });

  // 1단계: 인증번호 보내기 (다시 누르면 새 번호)
  f1.onsubmit = async e => {
    e.preventDefault();
    const r = checkEmail(em.value);
    fieldErr(em, r.ok ? '' : r.msg);
    if (!r.ok) { goToError(em); return; }
    email = em.value = r.value;
    busy(f1, true);
    const s = await be.resetSend(email);
    busy(f1, false);
    if (!s.ok) { fieldErr(em, s.error); goToError(em); return; }
    $('send').textContent = '다시 받기';
    $('sent').innerHTML = `${esc(email)} 주소로 가입되어 있다면 인증번호를 보냈습니다. 메일이 보이지 않으면 스팸함도 확인해 주세요.`;
    $<HTMLButtonElement>('cdok').disabled = false;
    countdown(cd, $('cdt'), () => {
      // 시간이 지나면 확인 버튼을 막고 다시 받게 안내 (서버도 5분이 지난 번호는 거절)
      $<HTMLButtonElement>('cdok').disabled = true;
      fieldErr(cd, '인증 시간이 지났습니다. 인증번호를 다시 받아 주세요.');
    });
    // 데모: 실제 메일 대신 화면에 번호를 보여 줌 (실서비스는 메일로만)
    $('demo').innerHTML = s.demoCode ? `<p class="demo">데모: 실제 메일은 보내지 않습니다. 인증번호 <b>${s.demoCode}</b></p>` : '';
    fieldErr(cd, '');
    cd.value = '';
    f2.hidden = false;
    cd.focus();
  };

  // 2단계: 인증번호 확인
  f2.onsubmit = async e => {
    e.preventDefault();
    // 유효 시간(5분)·틀린 횟수(5번)·한 번만 쓰기는 서버(데모는 demo.ts)가 확인
    let m = /^\d{6}$/.test(cd.value) ? '' : '인증번호 6자리를 입력해 주세요.';
    if (!m) {
      busy(f2, true);
      const v = await be.resetVerify(email, cd.value);
      busy(f2, false);
      if (v.ok) token = v.resetToken;
      else m = v.error;
    }
    fieldErr(cd, m);
    if (m) { cd.focus(); return; }
    em.readOnly = true;
    clearInterval(timer);
    $('send').style.display = 'none'; // 인증 끝나면 다시 받기 숨김
    f2.hidden = true;
    $<HTMLInputElement>('un').value = email;
    f3.hidden = false;
    pw.focus();
  };

  // 3단계: 새 비밀번호
  f3.onsubmit = async e => {
    e.preventDefault();
    const r = checkPassword(pw.value);
    const m1 = r.ok ? '' : r.msg;
    const m2 = !pw2.value ? '비밀번호를 한 번 더 입력해 주세요.' : pw.value !== pw2.value ? '비밀번호가 서로 다릅니다.' : '';
    fieldErr(pw, m1);
    fieldErr(pw2, m2);
    if (m1 || m2) { goToError(m1 ? pw : pw2); return; }
    busy(f3, true);
    const c = await be.resetConfirm(email, token, pw.value);
    busy(f3, false);
    if (!c.ok) { fieldErr(c.field === 'password' ? pw : pw2, c.error); goToError(c.field === 'password' ? pw : pw2); return; }
    await loadMe(); // 이 기기의 로그인도 끊겼을 수 있음
    view.innerHTML = '<div class="auth" style="text-align:center"><h1>비밀번호를 바꿨습니다</h1><p style="color:var(--mut);margin-top:8px">새 비밀번호로 로그인해 주세요.</p><button class="btn full" style="margin-top:24px" data-route="login">로그인</button></div>';
  };
}
