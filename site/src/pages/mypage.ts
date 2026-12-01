// 마이페이지(#mypage): 진단 프로젝트 내역·상세 / 회원 정보 / 문의하기
import { BCOL, ST, TIMES } from '../data';
import { S, me, myProjects, save } from '../store';
import { view, modal, ui, need, header, render } from '../router';
import type { Project, User } from '../types';
import { esc, today, $ } from '../util';

/* ───── 프로젝트 내역 (상태별 3열 보드) ───── */

function board(ps: Project[]): string {
  const cols = BCOL.map(([k, l, ic], i) => {
    const its = ps.filter(p => p.status === k);
    const cards = its.map(p => {
      const d = k === 'paid' ? `${esc(p.paid)} 결제` : k === 'prep' ? `${esc(p.prep || p.paid)} 진단 시작` : `${esc(p.done || '')} 전달`;
      const b = k === 'paid'
        ? `<button class="pill pk1" data-open="${esc(p.id)}">자료 보내기 →</button>`
        : k === 'prep'
          ? `<button class="pill pk2" data-open="${esc(p.id)}">진행 상황 보기</button>`
          : `<button class="pill pk3" data-open="${esc(p.id)}">보고서 보기 →</button>`;
      return `<div class="bcard"><b>${esc(p.name)}</b><small>${d}</small>${b}</div>`;
    }).join('');
    return `<div class="bcol c${i + 1}"><div class="bh"><span class="bi"><svg viewBox="0 0 24 24" aria-hidden="true">${ic}</svg></span><b>${l}</b><em>${its.length}</em></div>${cards}</div>`;
  }).join('');
  const arrows = '<span class="barr" style="left:calc(33.33% - 10px)" aria-hidden="true"></span><span class="barr" style="left:calc(66.66% - 4px)" aria-hidden="true"></span>';
  if (ps.length) return `<div class="bd">${cols}${arrows}</div>`;
  return `<div class="bwrap"><div class="bd ghost" aria-hidden="true">${cols}${arrows}</div><div class="bover"><b>아직 신청한 진단이 없습니다</b><p>AI로 만든 서비스, 출시 전에 실무 개발자에게 확인받아 보세요.</p><button class="btn" data-buy>110,000원에 진단 신청하기</button></div></div>`;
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
  if (p.status === 'paid') act = `<div class="box" style="border:2px solid var(--ink)"><h3 style="font-size:18px">프로젝트 자료를 보내 주세요</h3><p style="color:var(--mut);font-size:15px;margin-top:4px">자료를 받으면 실무 개발자가 진단을 시작합니다.</p>
    <form id="ff" novalidate><label for="u1">배포 주소 (있다면)</label><input id="u1" type="url" placeholder="https://">
    <label for="u2">저장소 주소 또는 공유 링크</label><input id="u2" type="text" placeholder="github.com/… 또는 압축 파일 공유 링크">
    <label for="u3">사용 중인 외부 서비스</label><input id="u3" type="text" placeholder="예: Supabase, Firebase, Stripe, 토스페이먼츠">
    <label for="u4">가장 걱정되는 점</label><textarea id="u4" placeholder="예: 결제가 안전한지 궁금합니다."></textarea>
    <p class="err" id="fe" role="alert"></p><button class="btn" style="margin-top:16px">자료 제출하고 진단 시작</button></form></div>`;
  if (p.status === 'prep') act = `<div class="box"><h3 style="font-size:18px">실무 개발자가 진단하고 있습니다</h3><p style="color:var(--mut);font-size:15px;margin-top:4px">보고서가 준비되면 이메일과 알림톡으로 알려 드립니다. 예상 전달일은 운영 정책 확정 후 표시됩니다.</p>
    <button class="lnk" data-act="demoDone" style="font-size:14px;color:var(--mut)">데모: 보고서 전달 처리해 보기</button></div>`;
  if (p.status === 'done') act = `<div class="box" style="border:2px solid var(--ink)"><h3 style="font-size:18px">진단 보고서가 도착했습니다</h3><p style="color:var(--mut);font-size:15px;margin-top:4px">출시 판단과 우선순위별 문제 목록을 확인해 보세요.</p>
    <div class="cta" style="margin-top:18px"><button class="btn" data-act="report">보고서 보기</button></div>
    <div class="brief"><span class="bri" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg></span><div><b>진단 결과 브리핑 전화가 갑니다</b><p>고객님의 프로젝트를 직접 진단한 실무 개발자가 <b>1:1로 진단 결과를 브리핑</b>해 드립니다. 보고서를 보며 궁금하셨던 기술적인 질문은 이때 편하게 물어봐 주세요.</p><p>브리핑은 <b>1회 무료</b>로 진행되며, <b>070</b>으로 시작하는 번호로 연락드립니다. 꼭 받아 주세요.</p></div></div></div>`;
  return `<button class="lnk" data-act="back" style="font-size:15px">← 진단 프로젝트 내역</button>
  <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;align-items:center;margin-top:12px"><h2 style="font-size:26px">${esc(p.name)}</h2><span class="badge ${ST[p.status][1]}">${ST[p.status][0]}</span></div>
  ${stepper(p)}${act}
  <div class="box"><h3 style="font-size:17px;margin-bottom:14px">주문 정보</h3><dl class="kv"><dt>주문번호</dt><dd>${esc(p.id)}</dd><dt>결제일</dt><dd>${esc(p.paid)}</dd><dt>결제 금액</dt><dd>121,000원 (VAT 포함)</dd><dt>결제 수단</dt><dd>${esc(p.method)}</dd><dt>사용 도구</dt><dd>${esc((p.tools || []).join(', ') || '-')}</dd></dl></div>
  ${info ? `<div class="box"><h3 style="font-size:17px;margin-bottom:14px">제출한 자료</h3><dl class="kv"><dt>배포 주소</dt><dd>${esc(info.url || '-')}</dd><dt>저장소</dt><dd>${esc(info.repo || '-')}</dd>${info.svc ? `<dt>외부 서비스</dt><dd>${esc(info.svc)}</dd>` : ''}<dt>걱정되는 점</dt><dd>${esc(info.worry || '-')}</dd></dl></div>` : ''}`;
}

export function reportModal(): void {
  modal.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="진단 보고서"><div><div style="display:flex;justify-content:space-between;align-items:center"><h2 style="font-size:22px">진단 보고서</h2><button class="ico" data-act="close" aria-label="닫기" style="background:none;border:0;font-size:24px;cursor:pointer">×</button></div>
  <div class="ph" style="min-height:260px;margin-top:16px"><p>보고서 보기 화면 자리<br>보고서 형식 확정 후 넣습니다</p></div></div></div>`;
}

/** 데모: 보고서 전달 처리 */
export function demoDone(): void {
  const p = myProjects().find(x => x.id === ui.sel)!;
  p.status = 'done';
  p.done = today();
  save();
  render();
}

/* ───── 문의하기 · 상담 예약 달력 ───── */
// 상담 예약 폼(rf)은 지금 화면에 나오지 않아요(초안 그대로). 예약 기능을 켤 때 inquiry()가 form을 돌려주게 하면 돼요.

const cal = { y: undefined as number | undefined, m: 0, date: null as string | null };
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** 예약 가능한 날: 내일 이후 평일 */
const okDay = (d: Date) => {
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  const w = d.getDay();
  return d > t && w !== 0 && w !== 6;
};

function calHTML(): string {
  const t = new Date();
  if (cal.y === undefined) { cal.y = t.getFullYear(); cal.m = t.getMonth(); }
  if (!cal.date) {
    const d = new Date();
    do d.setDate(d.getDate() + 1); while (!okDay(d));
    cal.date = ymd(d);
  }
  const calY = cal.y, calM = cal.m;
  const first = new Date(calY, calM, 1), n = new Date(calY, calM + 1, 0).getDate(), pad = first.getDay();
  const canPrev = calY > t.getFullYear() || (calY === t.getFullYear() && calM > t.getMonth());
  let cells = '';
  for (let i = 0; i < pad; i++) cells += '<span></span>';
  for (let i = 1; i <= n; i++) {
    const d = new Date(calY, calM, i), v = ymd(d), ok = okDay(d);
    cells += `<button type="button" class="cd${v === cal.date ? ' on' : ''}" data-act="cday" data-d="${v}" ${ok ? '' : 'disabled'} aria-pressed="${v === cal.date}">${i}</button>`;
  }
  return `<div class="ch2"><button type="button" class="cn" data-act="cprev" ${canPrev ? '' : 'disabled'} aria-label="이전 달">‹</button><b>${calY}년 ${calM + 1}월</b><button type="button" class="cn" data-act="cnext" aria-label="다음 달">›</button></div><div class="cw"><span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div><div class="cg">${cells}</div>`;
}
const drawCal = () => {
  const c = document.getElementById('cal');
  if (c) c.innerHTML = calHTML();
};

/** 달력 버튼(data-act: cday·cprev·cnext·rsv) 처리 */
export const calAct = {
  pick(d: string) { cal.date = d; drawCal(); },
  prev() { if (--cal.m < 0) { cal.m = 11; cal.y!--; } drawCal(); },
  next() { if (++cal.m > 11) { cal.m = 0; cal.y!++; } drawCal(); },
  reset() { cal.date = null; cal.y = undefined; },
};

function inquiry(u: User, ps: Project[]): string {
  const done = ps.filter(p => p.status === 'done');
  const ico: Record<string, string> = {
    tel: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
    kakao: '<path d="M12 4C7 4 3 7.1 3 11c0 2.5 1.7 4.7 4.3 6L6.5 21l4.2-2.8c.4 0 .9.1 1.3.1 5 0 9-3.1 9-7s-4-7.3-9-7.3z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/>',
  };
  const ib = (k: string, t: string, act: string) => `<button class="qb" data-act="${act}"><span class="qi"><svg viewBox="0 0 24 24" aria-hidden="true">${ico[k]}</svg></span><b>${t}</b></button>`;
  let form = '';
  if (ui.rsv && done.length) {
    form = `<form id="rf" class="rf" novalidate>
   <label for="rp">문의할 프로젝트</label><select id="rp">${done.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select>
   <label>상담 방식</label><div class="chips"><label><input type="radio" name="rm" value="전화" checked>전화</label><label><input type="radio" name="rm" value="카카오톡">카카오톡</label></div>
   <label>날짜</label><div class="cal" id="cal">${calHTML()}</div>
   <label>시간</label><div class="chips">${TIMES.map((t, i) => `<label><input type="radio" name="rt" value="${t}" ${i ? '' : 'checked'}>${t}</label>`).join('')}</div>
   <label for="rq">미리 알려 주실 내용 (선택)</label><textarea id="rq" placeholder="예: 보고서의 결제 항목을 어떻게 고치면 될지 궁금합니다."></textarea>
   <div class="cta" style="margin-top:20px"><button class="btn">예약 신청하기</button><button type="button" class="lnk" data-act="rcancel">취소</button></div></form>`;
  }
  void u; void form; // 예약 폼은 아직 화면에 안 씀(위 설명)
  return `<h1 style="font-size:28px">문의하기</h1>
  <div class="box qbox"><h2>결제·일반 문의</h2><p class="qd">결제, 환불, 진행 일정 같은 <b>간단한 문의만</b> 가능합니다.</p>
   <div class="qrow">${ib('tel', '전화 문의', 'qtel')}${ib('kakao', '1:1 카톡 문의', 'qkakao')}${ib('mail', '1:1 이메일 문의', 'qmail')}</div><div id="qmsg"></div></div>`;
}

function bindInquiry(u: User, ps: Project[]): void {
  const f = document.getElementById('rf') as HTMLFormElement | null;
  if (!f) return;
  f.onsubmit = e => {
    e.preventDefault();
    const fd = new FormData(f);
    const p = ps.find(x => x.id === $<HTMLSelectElement>('rp').value)!;
    const d = new Date(cal.date + 'T00:00');
    S.resv = S.resv || {};
    (S.resv[u.email] = S.resv[u.email] || []).push({
      name: p.name, method: fd.get('rm') as string,
      date: `${d.getMonth() + 1}/${d.getDate()} (${'일월화수목금토'[d.getDay()]})`,
      time: fd.get('rt') as string, memo: $<HTMLTextAreaElement>('rq').value.trim(),
    });
    save();
    ui.rsv = false;
    render();
    const m = document.querySelector('.tech');
    if (m) m.insertAdjacentHTML('beforeend', '<p class="ok">예약 신청이 접수되었습니다. 담당 실무 개발자가 일정을 확정해 연락드립니다. (프로토타입 화면)</p>');
  };
}

/* ───── 마이페이지 틀 ───── */

export function mypage(): void {
  if (!need('mypage')) return;
  const u = me()!, ps = myProjects();
  let body: string;
  if (ui.tab === 'inquiry') body = inquiry(u, ps);
  else if (ui.tab === 'account') body = `<h1 style="font-size:28px">회원 정보</h1><form id="af" novalidate style="max-width:440px"><label for="an">이름</label><input id="an" type="text" value="${esc(u.name)}"><label for="ae">이메일</label><input id="ae" type="email" value="${esc(u.email)}" disabled><label for="ap">휴대폰 번호</label><input id="ap" type="tel" value="${esc(u.phone)}"><button class="btn" style="margin-top:20px">저장</button><div id="am"></div></form>`;
  else if (ui.sel && ps.find(p => p.id === ui.sel)) body = detail(ps.find(p => p.id === ui.sel)!);
  else body = `<h1 style="font-size:28px">진단 프로젝트 내역</h1>
  ${board(ps)}
  ${u.email === 'demo@novalink.kr' ? '<p class="fine">데모 계정의 프로젝트는 진행 상태를 보여 주기 위한 샘플입니다.</p>' : ''}`;
  const tab = ui.tab;
  view.innerHTML = `<div class="wrap app"><nav class="side" aria-label="마이페이지 메뉴"><p style="font-size:14px;color:var(--mut);padding:0 14px 10px">${esc(u.name)}님</p>
  <button class="${tab === 'projects' ? 'on' : ''}" data-tab="projects">진단 프로젝트 내역</button><button class="${tab === 'account' ? 'on' : ''}" data-tab="account">회원 정보</button><button class="${tab === 'inquiry' ? 'on' : ''}" data-tab="inquiry">문의하기</button><button data-buy>새 진단 신청</button><button data-act="logout">로그아웃</button></nav>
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
    const p = ps.find(x => x.id === ui.sel)!;
    p.info = { url: u1.value.trim(), repo: u2.value.trim(), svc: $<HTMLInputElement>('u3').value.trim(), worry: $<HTMLTextAreaElement>('u4').value.trim() };
    p.status = 'prep';
    p.prep = today();
    save();
    render();
  };
  if (ui.tab === 'inquiry') bindInquiry(u, ps);

  // 회원 정보 저장
  const af = document.getElementById('af') as HTMLFormElement | null;
  if (af) af.onsubmit = e => {
    e.preventDefault();
    u.name = $<HTMLInputElement>('an').value.trim() || u.name;
    u.phone = $<HTMLInputElement>('ap').value.trim();
    save();
    header();
    $('am').innerHTML = '<p class="ok">저장되었습니다.</p>';
  };
}
