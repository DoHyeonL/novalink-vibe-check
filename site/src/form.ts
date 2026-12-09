// 입력 칸 바로 아래 오류 문구 + 오류 칸으로 이동
// 칸마다 <p class="err" id="e-{칸 id}"></p>를 두고 이 함수로 켜고 꺼요.
import { reducedMotion } from './util';

/** 칸 오류 표시(msg) / 지우기(빈 문자열) */
export function fieldErr(input: HTMLElement, msg: string): void {
  const box = document.getElementById('e-' + input.id);
  if (box) box.textContent = msg;
  if (msg) {
    input.setAttribute('aria-invalid', 'true');
    // 규칙 안내(h-…)가 있으면 같이 읽히게
    input.setAttribute('aria-describedby', (document.getElementById('h-' + input.id) ? 'h-' + input.id + ' ' : '') + 'e-' + input.id);
  } else input.removeAttribute('aria-invalid');
}

/** 첫 번째 오류 칸을 화면 가운데로 스크롤하고 커서를 둠 (PC·모바일 공통) */
export function goToError(el: HTMLElement): void {
  // 이미 화면 안(고정 헤더 아래)에 보이면 움직이지 않음. 결제 화면 오른쪽 주문 요약처럼 따라다니는(sticky) 칸은
  // 가운데로 맞추려고 할 때마다 페이지만 조금씩 밀려 올라가서, 버튼을 연달아 누르면 화면이 계속 올라갔어요
  const r = el.getBoundingClientRect(), top = (document.querySelector('header')?.getBoundingClientRect().bottom ?? 0) + 8;
  const seen = r.height > 0 && r.top >= top && r.bottom <= innerHeight - 8;
  if (!seen) el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
  el.focus({ preventScroll: true });
}

/** 글자 수 제한: 직접 칠 때는 max자에서 더 안 써짐.
    붙여넣기·자동완성은 막거나 자르지 않고 그대로 두어 검사에서 "○자까지" 안내 (maxlength는 말없이 잘라 버려서 안 씀) */
export function limitTyping(input: HTMLInputElement, max: number): void {
  input.addEventListener('beforeinput', e => {
    if (isBulkInput(e) || !e.inputType.startsWith('insert')) return;
    // email 칸은 선택 범위를 알 수 없어(null) 0으로 봄
    const selected = (input.selectionEnd ?? 0) - (input.selectionStart ?? 0);
    if (input.value.length - selected + (e.data?.length ?? 0) > max) e.preventDefault();
  });
}

/** 휴대폰 칸: 직접 칠 때는 숫자만, 숫자 11자리까지 (하이픈은 칸을 벗어날 때 자동으로 붙음)
    붙여넣기·자동완성은 "+82 10-…" 같은 기호가 섞여 들어오므로 숫자·+·-·공백·괄호는 남기고 글자만 지움 → 검사에서 010 형식으로 정리.
    한글 자판으로 친 글자처럼 막을 수 없는 입력도 들어온 뒤 바로 지움 */
export function phoneOnly(input: HTMLInputElement, maxDigits = 11): void {
  input.addEventListener('beforeinput', e => {
    if (isBulkInput(e) || !e.inputType.startsWith('insert')) return;
    const data = e.data ?? '';
    if (/\D/.test(data)) { e.preventDefault(); return; }
    const s = input.selectionStart ?? input.value.length, t = input.selectionEnd ?? s;
    const rest = input.value.slice(0, s) + input.value.slice(t);
    if (rest.replace(/\D/g, '').length + data.length > maxDigits) e.preventDefault();
  });
  const clean = () => {
    const v = input.value.replace(/[^\d+\-\s()]/g, '');
    if (v !== input.value) input.value = v;
  };
  input.addEventListener('input', e => { if (!(e as InputEvent).isComposing) clean(); });
  input.addEventListener('compositionend', clean);
}

/** 붙여넣기·자동완성으로 값이 한 번에 들어왔는지 (직접 타이핑 중에는 모양을 바꾸지 않으려고) */
export const isBulkInput = (e: Event): boolean =>
  !(e instanceof InputEvent) || e.inputType === 'insertFromPaste' || e.inputType === 'insertReplacementText' || e.inputType === 'insertFromDrop';
