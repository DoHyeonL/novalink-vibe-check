// 사업자 정보 (하단 띠·약관·검색엔진용 회사 정보가 모두 여기 값을 씀)
// 화면(document)에 의존하지 않는 순수 코드 → 빌드 때(vite.config.ts) 하단 띠를 HTML에 미리 넣는 데도 씀
import { esc } from './util';

/* 상호는 사업자등록증 표기 그대로(2026.12.03). BIZ의 빈 값(null)은 화면에 파란 표시 [항목명]으로 보임 → 채우면 하단·약관에 함께 들어감.
   대표자·사업자등록번호·주소·보호책임자는 자사 사이트(novalink.co.kr) 하단·개인정보처리방침과 같은 값(2026.11.30 확인) */
export const BIZ: Record<string, string | null> ={name:'노바링크(NovaLink)',ceo:'김형우',regNo:'510-22-64560',mailOrder:'제2025-광주동구-0005호',addr:'전남광주통합특별시 동구 동계천로 150, 510호(동명동, I-PLEX 광주)',tel:'070-7537-0823',mail:'connect@novalink.co.kr',privacyOfficer:'김형우 (대표)',host:'카페24 주식회사',pg:'나이스페이먼츠 주식회사',notify:'Resend (Plus Five Five, Inc.)'};
/** 약관 첫 문장용: "노바링크(NovaLink, 이하 “회사”)" — 상호 끝 괄호 안에 이어 붙여 괄호가 겹치지 않게 */
export const coRef = (): string => esc(BIZ.name!.endsWith(')') ? BIZ.name!.slice(0, -1) + ', 이하 “회사”)' : BIZ.name + '(이하 “회사”)');
export const T=(s: string)=>`<span class="todo">[${s}]</span>`;
export const B=(k: string,label: string)=>BIZ[k]?esc(BIZ[k]):T(label);

/** 하단 띠 사업자 정보 줄 */
export const bizHtml = (): string =>
  `${esc(BIZ.name)} · 대표자 ${B('ceo','대표자명')} · 사업자등록번호 ${B('regNo','000-00-00000')} · 통신판매업 신고 ${B('mailOrder','제0000-지역-0000호')}<br>${B('addr','사업장 주소')} · ${B('tel','전화')} · ${B('mail','이메일')} · 호스팅 제공 ${B('host','호스팅 업체')}`;
