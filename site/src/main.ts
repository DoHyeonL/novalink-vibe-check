// 시작점: 클릭·키보드 이벤트를 한 곳에서 받아 화면별 동작으로 나눠요.
// 버튼은 data-route(화면 이동) · data-scroll(홈 섹션으로) · data-buy(진단 신청) · data-open(프로젝트 열기) · data-tab(마이페이지 탭) · data-act(그 밖의 동작)
import { S, save } from './store';
import { modal, ui, go, render } from './router';
import { bizLine } from './pages/policy';
import { calAct, demoDone, reportModal } from './pages/mypage';
import { initScrollFx } from './scope';
import { reducedMotion } from './util';

initScrollFx();
bizLine();

/** data-act 이름별 동작 */
const ACTS: Record<string, (t: HTMLElement) => void> = {
  umenu(t) {
    const l = t.nextElementSibling as HTMLElement, o = l.hidden;
    l.hidden = !o;
    t.setAttribute('aria-expanded', String(o));
    if (o) l.querySelector('button')!.focus();
  },
  cday: t => calAct.pick(t.dataset.d!),
  cprev: () => calAct.prev(),
  cnext: () => calAct.next(),
  rsv() { ui.rsv = true; calAct.reset(); render(); },
  rcancel() { ui.rsv = false; render(); },
  qtel: t => inquiryMsg(t.dataset.act!),
  qkakao: t => inquiryMsg(t.dataset.act!),
  qmail: t => inquiryMsg(t.dataset.act!),
  logout() { S.session = null; save(); ui.sel = null; go('home'); },
  back() { ui.sel = null; render(); },
  toProject() { ui.tab = 'projects'; go('mypage'); },
  close() { modal.innerHTML = ''; },
  report: () => reportModal(),
  demoDone: () => demoDone(),
  ask: t => askBox(t.dataset.act!),
  ask2: t => askBox(t.dataset.act!),
  send() {
    const q = document.getElementById('q') as HTMLTextAreaElement;
    if (!q.value.trim()) { q.focus(); return; }
    document.getElementById('askBox')!.innerHTML = '<p class="ok">문의가 접수되었습니다. 담당 실무 개발자가 이메일로 답변드립니다. (프로토타입 화면)</p>';
  },
};

function inquiryMsg(a: string): void {
  const m = {
    qtel: '전화 문의: 070-7537-0823 (평일 운영 시간에 연결됩니다)',
    qkakao: '1:1 카카오톡 문의는 노바링크 카카오톡 채널로 연결됩니다. (채널 주소 확정 후 연결)',
    qmail: '이메일 문의: connect@novalink.co.kr 로 보내 주세요.',
  }[a];
  document.getElementById('qmsg')!.innerHTML = `<p class="ok">${m}</p>`;
}

function askBox(a: string): void {
  const b = document.getElementById('askBox')!;
  b.innerHTML = `<label for="q">${a === 'ask' ? '보고서에 대해 궁금한 점' : '필요한 후속 작업 (문제 해결 / 배포 / 둘 다)'}</label><textarea id="q"></textarea><button class="btn sm" style="margin-top:12px" data-act="send">보내기</button>`;
  b.querySelector('textarea')!.focus();
}

document.addEventListener('click', e => {
  const t = (e.target as Element).closest<HTMLElement>('[data-route],[data-scroll],[data-buy],[data-act],[data-open],[data-tab]');
  if (!t) return;
  const d = t.dataset;
  if (d.route) {
    if (d.route === 'mypage') { ui.sel = null; ui.tab = 'projects'; }
    go(d.route);
  } else if (d.scroll) {
    const id = d.scroll;
    const s = () => document.getElementById(id)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
    if ((location.hash.slice(1) || 'home') !== 'home') { go('home'); setTimeout(s, 50); }
    else s();
  } else if (t.hasAttribute('data-buy')) go('checkout');
  else if (d.open) { ui.sel = d.open; render(); window.scrollTo(0, 0); }
  else if (d.tab) { ui.tab = d.tab; ui.sel = null; ui.rsv = false; render(); }
  else ACTS[d.act!]?.(t);
});

document.addEventListener('keydown', e => { if (e.key === 'Escape' && modal.innerHTML) modal.innerHTML = ''; });

// 계정 메뉴: 바깥을 누르거나 Esc면 닫힘
const closeUm = () => {
  const l = document.querySelector<HTMLElement>('.um-list');
  if (l && !l.hidden) {
    l.hidden = true;
    document.querySelector('.um-btn')!.setAttribute('aria-expanded', 'false');
  }
};
document.addEventListener('click', e => { if (!(e.target as Element).closest('.um-btn')) closeUm(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeUm(); });

addEventListener('hashchange', render);
render();
