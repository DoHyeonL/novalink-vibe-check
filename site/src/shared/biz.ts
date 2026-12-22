// 사업자 정보 (하단 띠·약관·검색엔진용 회사 정보가 모두 여기 값을 씀)
// 화면(document)에 의존하지 않는 순수 코드 → 빌드 때(vite.config.ts) 하단 띠를 HTML에 미리 넣는 데도 씀
import { esc } from '../lib/util';
import { BIZ } from '../../../shared/bizInfo';

/** 사업자 정보 값은 shared/bizInfo.ts 에 (서버 메일 양식도 같은 값을 씀) */
export { BIZ };
/** 약관 첫 문장용: "노바링크(NovaLink, 이하 “회사”)" — 상호 끝 괄호 안에 이어 붙여 괄호가 겹치지 않게 */
export const coRef = (): string => esc(BIZ.name!.endsWith(')') ? BIZ.name!.slice(0, -1) + ', 이하 “회사”)' : BIZ.name + '(이하 “회사”)');
export const T=(s: string)=>`<span class="todo">[${s}]</span>`;
export const B=(k: string,label: string)=>BIZ[k]?esc(BIZ[k]):T(label);

/** 하단 띠 사업자 정보 줄 */
export const bizHtml = (): string =>
  `${esc(BIZ.name)} · 대표자 ${B('ceo','대표자명')} · 사업자등록번호 ${B('regNo','000-00-00000')} · 통신판매업 신고 ${B('mailOrder','제0000-지역-0000호')}<br>${B('addr','사업장 주소')} · ${B('tel','전화')} · ${B('mail','이메일')} · 호스팅 제공 ${B('host','호스팅 업체')}`;
