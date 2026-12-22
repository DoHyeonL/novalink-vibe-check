// 사업자 정보 값만 (화면·서버 공통). 서버 메일 양식(server/src/mailHtml.ts)과 화면(site/src/shared/biz.ts)이 함께 같은 값을 쓰도록 화면 코드(util·document)와 떼어 둠.
// 고칠 때는 여기만 고치면 하단 띠·약관·검색엔진 정보·메일 하단에 함께 들어가요.

/* 상호는 사업자등록증 표기 그대로(2026.12.03). BIZ의 빈 값(null)은 화면에 파란 표시 [항목명]으로 보임 → 채우면 하단·약관에 함께 들어감.
   대표자·사업자등록번호·주소·보호책임자는 자사 사이트(novalink.co.kr) 하단·개인정보처리방침과 같은 값(2026.11.30 확인) */
export const BIZ: Record<string, string | null> ={name:'노바링크(NovaLink)',ceo:'김형우',regNo:'510-22-64560',mailOrder:'제2025-광주동구-0005호',addr:'전남광주통합특별시 동구 동계천로 150, 510호(동명동, I-PLEX 광주)',tel:'070-7537-0823',mail:'connect@novalink.co.kr',privacyOfficer:'김형우 (대표)',host:'카페24 주식회사',pg:'나이스페이먼츠 주식회사',notify:'Resend (Plus Five Five, Inc.)'};
