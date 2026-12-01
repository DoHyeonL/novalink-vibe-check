// 마이페이지(#mypage): 진단 프로젝트 내역·상세 / 회원 정보 / 문의하기
import { BCOL, ST } from '../data';
import { S, me, myProjects, save, logTo, SUBMIT } from '../store';
import { view, modal, ui, need, header, render } from '../router';
import type { Project, User } from '../types';
import { esc, $, dueDay, fsize, today } from '../util';
import { fieldErr, goToError, limitTyping, phoneOnly } from '../form';
import { LIMITS, checkName, checkPhone } from '../validate';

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
    return `<div class="bcol c${i + 1}"><div class="bh"><img class="bi" src="${ic}" alt="" width="28" height="28"><b>${l}</b><em>${its.length}</em></div>${cards}${i < 2 ? arrow : ''}</div>`;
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
  else if (p.status === 'paid') act = `<div class="box" style="border:2px solid var(--ink)"><h3 style="font-size:18px">프로젝트 자료를 보내 주세요</h3><p style="color:var(--mut);font-size:15px;margin-top:4px">자료를 받으면 실무 개발자가 진단을 시작합니다.</p>
    <form id="ff" novalidate><label for="u1">배포 주소 (있다면)</label><input id="u1" type="url" placeholder="https://">
    <label for="u2">저장소 주소 또는 공유 링크</label><input id="u2" type="text" placeholder="github.com/… 또는 압축 파일 공유 링크">
    <label for="u3">사용 중인 외부 서비스</label><input id="u3" type="text" placeholder="예: Supabase, Firebase, Stripe, 토스페이먼츠">
    <label for="u4">가장 걱정되는 점</label><textarea id="u4" placeholder="예: 결제가 안전한지 궁금합니다."></textarea>
    <label class="cb" style="margin-top:20px"><input type="checkbox" id="fa"><span>자료를 제출하면 진단이 시작되어 환불할 수 없다는 것을 확인했습니다.</span></label>
    <p class="err" id="fe" role="alert"></p><button class="btn" style="margin-top:12px">자료 제출하고 진단 시작</button></form></div>`;
  else if (p.status === 'prep') act = `<div class="box"><h3 style="font-size:18px">실무 개발자가 진단하고 있습니다</h3><p style="color:var(--mut);font-size:15px;margin-top:4px">보고서가 준비되면 담당 개발자가 전화로 알려 드립니다. <b>${esc(dueDay(p.prep || p.paid))}</b>까지 전달해 드립니다.</p></div>`;
  else if (p.status === 'done') act = `<div class="box" style="border:2px solid var(--ink)"><h3 style="font-size:18px">진단 보고서가 도착했습니다</h3><p style="color:var(--mut);font-size:15px;margin-top:4px">출시 판단과 우선순위별 문제 목록을 확인해 보세요.</p>
    <div class="cta" style="margin-top:18px"><button class="btn" data-act="report">보고서 보기</button></div>
    <div class="brief"><span class="bri" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg></span><div><b>진단 결과 브리핑 전화가 갑니다</b><p>고객님의 프로젝트를 직접 진단한 실무 개발자가 <b>1:1로 진단 결과를 브리핑</b>해 드립니다. 보고서를 보며 궁금하셨던 기술적인 질문은 이때 편하게 물어봐 주세요.</p><p>브리핑은 보고서 전달 후 30일 안에 <b>1회 무료</b>로 진행되며, <b>070</b>으로 시작하는 번호로 연락드립니다. 꼭 받아 주세요.</p></div></div></div>`;
  return `<button class="lnk" data-act="back" style="font-size:15px">← 진단 프로젝트 내역</button>
  <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;align-items:center;margin-top:12px"><h2 style="font-size:26px">${esc(p.name)}</h2><span class="badge ${ST[p.status][1]}">${ST[p.status][0]}</span></div>
  ${stepper(p)}${act}
  <div class="box"><h3 style="font-size:17px;margin-bottom:14px">주문 정보</h3><dl class="kv"><dt>주문번호</dt><dd>${esc(p.id)}</dd><dt>결제일</dt><dd>${esc(p.paid)}</dd><dt>결제 금액</dt><dd>121,000원 (VAT 포함)</dd><dt>결제 수단</dt><dd>${esc(p.method)}</dd><dt>사용 도구</dt><dd>${esc((p.tools || []).join(', ') || '-')}</dd></dl></div>
  ${info ? `<div class="box"><h3 style="font-size:17px;margin-bottom:14px">제출한 자료</h3><dl class="kv"><dt>배포 주소</dt><dd>${esc(info.url || '-')}</dd><dt>저장소</dt><dd>${esc(info.repo || '-')}</dd>${info.svc ? `<dt>외부 서비스</dt><dd>${esc(info.svc)}</dd>` : ''}<dt>걱정되는 점</dt><dd>${esc(info.worry || '-')}</dd></dl></div>` : ''}`;
}

export function reportModal(): void {
  const r = myProjects().find(x => x.id === ui.sel)?.report;
  modal.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="진단 보고서"><div><div style="display:flex;justify-content:space-between;align-items:center"><h2 style="font-size:22px">진단 보고서</h2><button class="ico" data-act="close" aria-label="닫기" style="background:none;border:0;font-size:24px;cursor:pointer">×</button></div>
  ${r ? `<p style="margin-top:16px">${esc(r.name)} · ${fsize(r.size)} · ${esc(r.at)} 등록</p><p class="fine">실서비스에서는 여기서 보고서를 열고 내려받습니다.</p>` : '<p style="margin-top:16px;color:var(--mut)">보고서 파일을 준비하고 있습니다.</p>'}</div></div>`;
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

  // 자료 제출 폼 (결제완료 상태의 상세 화면)
  const ff = document.getElementById('ff') as HTMLFormElement | null;
  if (ff) ff.onsubmit = e => {
    e.preventDefault();
    const u1 = $<HTMLInputElement>('u1'), u2 = $<HTMLInputElement>('u2');
    if (!u2.value.trim() && !u1.value.trim()) {
      $('fe').textContent = '배포 주소나 저장소 주소 중 하나는 입력해 주세요.';
      return;
    }
    if (!$<HTMLInputElement>('fa').checked) {
      $('fe').textContent = '환불 안내를 확인하고 체크해 주세요.';
      return;
    }
    const p = ps.find(x => x.id === ui.sel)!;
    p.info = { url: u1.value.trim(), repo: u2.value.trim(), svc: $<HTMLInputElement>('u3').value.trim(), worry: $<HTMLTextAreaElement>('u4').value.trim() };
    p.status = 'prep';
    p.prep = today();
    logTo(p, SUBMIT);
    save();
    render();
  };
  if (ui.tab === 'withdraw') bindWithdraw(u);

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
