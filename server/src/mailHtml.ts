// 고객에게 보내는 메일 양식 (HTML + 같은 내용의 글자 버전).
// 메일 프로그램(Gmail·네이버·Outlook·휴대폰 메일 앱)은 웹 화면과 달리 CSS 를 많이 못 읽어요.
// 그래서 표(table) 배치 + 태그마다 직접 쓴 style 로 만들고, 그림은 로고 PNG 하나만(webp 는 Outlook 이 못 보여 줌).
// 디자인: 흰 바탕 · 검정 글자 · 노바링크 파랑(#2d6bff)은 버튼에만. 카드·아이콘·장식 없이 제목 → 설명 → 정보 표 → 버튼 한 개.
import { BIZ } from '../../shared/bizInfo.ts';
import { bankLine, bankDueText, BANK } from '../../shared/data.ts';
import type { OrderDoc } from './types.ts';

export interface MailBody { subject: string; text: string; html: string }

const FONT = "'Pretendard','Apple SD Gothic Neo','Malgun Gothic','맑은 고딕',sans-serif";
const INK = '#111111', BODY = '#33373d', MUTED = '#6b7076', LINE = '#e6e7ea', BLUE = '#2d6bff', PAGE = '#f1f2f4';

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const won = (n: number) => n.toLocaleString('ko-KR') + '원';

/** 제목 아래 설명 문단 */
const p = (html: string, top = 12) =>
  `<p style="margin:${top}px 0 0;font-size:16px;line-height:1.65;color:${BODY};letter-spacing:-0.2px">${html}</p>`;

/** 묶음 제목 (예: 입금 정보) */
const h2 = (text: string) =>
  `<p style="margin:36px 0 12px;font-size:17px;line-height:1.4;font-weight:700;color:${INK};letter-spacing:-0.3px">${esc(text)}</p>`;

/** 정보 표: 위는 굵은 검정 선, 줄 사이는 옅은 선. 값은 이미 이스케이프한 HTML */
const rows = (items: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border-top:2px solid ${INK}">${items
    .map(([k, v]) => `<tr>
      <td valign="top" style="width:112px;padding:14px 0;border-bottom:1px solid ${LINE};font-size:14px;line-height:1.6;color:${MUTED}">${esc(k)}</td>
      <td valign="top" style="padding:14px 0;border-bottom:1px solid ${LINE};font-size:15px;line-height:1.6;color:${INK}">${v}</td></tr>`)
    .join('')}</table>`;

/** 주요 행동 버튼 (메일 하나에 하나만) */
const button = (label: string, href: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:32px"><tr><td style="border-radius:999px;background:${BLUE}">
    <a href="${esc(href)}" style="display:inline-block;padding:15px 30px;font-family:${FONT};font-size:16px;line-height:1;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px">${esc(label)}</a>
  </td></tr></table>`;

/** 표 아래 안내 (작은 글자는 여기 한 곳만) */
const note = (lines: string[]) =>
  `<p style="margin:20px 0 0;font-size:14px;line-height:1.7;color:${MUTED};letter-spacing:-0.1px">${lines.join('<br>')}</p>`;

/** 바깥 틀: 회색 바탕 위 흰 면 600px, 위에 로고, 아래에 문의처·사업자 정보 */
function layout(o: { site: string; preheader: string; title: string; body: string }): string {
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${esc(o.title)}</title>
<style>@media (max-width:600px){.px{padding-left:24px!important;padding-right:24px!important}.ttl{font-size:22px!important}}</style></head>
<body style="margin:0;padding:0;background:${PAGE};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAGE};font-family:${FONT}"><tr><td align="center" style="padding:32px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff">
    <tr><td class="px" style="padding:36px 40px 0"><a href="${esc(o.site)}" style="text-decoration:none"><img src="${esc(o.site)}/mail-logo.png" width="132" height="22" alt="NOVALINK" style="display:block;border:0;width:132px;height:22px"></a></td></tr>
    <tr><td class="px" style="padding:40px 40px 48px">
      <h1 class="ttl" style="margin:0;font-size:24px;line-height:1.4;font-weight:700;color:${INK};letter-spacing:-0.5px">${esc(o.title)}</h1>
      ${o.body}
    </td></tr>
  </table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px"><tr><td class="px" style="padding:24px 40px 8px;font-size:12px;line-height:1.75;color:#8b9096;letter-spacing:-0.1px">
    문의 ${esc(BIZ.tel)} · <a href="mailto:${esc(BIZ.mail)}" style="color:#8b9096">${esc(BIZ.mail)}</a> (이 메일에 답장하셔도 됩니다)<br>
    ${esc(BIZ.name)} · 대표자 ${esc(BIZ.ceo)} · 사업자등록번호 ${esc(BIZ.regNo)}<br>${esc(BIZ.addr)}
  </td></tr></table>
</td></tr></table>
</body></html>`;
}

/** 글자 버전 끝 (HTML 을 못 여는 메일 프로그램용) */
const textFooter = ['', `노바링크 · ${BIZ.tel} · ${BIZ.mail}`];

/* ───── 1. 무통장입금 안내 (신청 직후) ───── */
export function bankInfoMail(o: OrderDoc, site: string): MailBody {
  const due = bankDueText(o.bank!.due);
  return {
    subject: `[노바링크] 입금 안내 (${o.id})`,
    text: [
      `${o.applicant.name}님, 진단 신청이 접수되었습니다. 아래 계좌로 입금해 주세요.`,
      '',
      `입금 계좌: ${bankLine()}`,
      `입금 금액: ${won(o.amount)} (부가세 포함)`,
      `입금자명: ${o.bank!.depositor}`,
      `입금 기한: ${due}까지`,
      `주문번호: ${o.id} (프로젝트: ${o.name})`,
      '',
      '입금이 확인되면 결제완료로 바뀌고, 그때부터 마이페이지에서 프로젝트 자료를 보낼 수 있습니다. 기한까지 입금이 없으면 신청은 자동으로 취소됩니다.',
      '노바링크는 위 계좌 외의 계좌로 입금을 요청하지 않습니다.',
      ...textFooter,
    ].join('\n'),
    html: layout({
      site,
      preheader: `${due}까지 ${won(o.amount)}을 입금해 주세요.`,
      title: '아래 계좌로 입금해 주세요',
      body:
        p(`${esc(o.applicant.name)}님, 진단 신청이 접수되었습니다.<br>입금이 확인되면 마이페이지에서 프로젝트 자료를 보낼 수 있습니다.`) +
        h2('입금 정보') +
        rows([
          ['입금 계좌', `<b>${esc(BANK.bank)} ${esc(BANK.account)}</b><br><span style="color:${MUTED};font-size:14px">예금주 ${esc(BANK.holder)}</span>`],
          ['입금 금액', `<b>${won(o.amount)}</b> <span style="color:${MUTED};font-size:14px">(부가세 포함)</span>`],
          ['입금자명', esc(o.bank!.depositor)],
          ['입금 기한', `${esc(due)}까지`],
        ]) +
        h2('신청 정보') +
        rows([
          ['주문번호', esc(o.id)],
          ['프로젝트', esc(o.name)],
        ]) +
        note(['기한까지 입금이 확인되지 않으면 신청은 자동으로 취소됩니다.', '노바링크는 위 계좌 외의 계좌로 입금을 요청하지 않습니다.']) +
        button('신청 내역 보기', `${site}/#mypage`),
    }),
  };
}

/* ───── 2. 결제 완료·입금 확인 (계약 내용 안내, 전자상거래법 제13조) ───── */
export function paidMail(o: OrderDoc, site: string, goodsName: string): MailBody {
  const card = !!o.tid;
  const method = card ? o.method : '무통장입금';
  const title = card ? '결제가 완료되었습니다' : '입금이 확인되었습니다';
  return {
    subject: `[노바링크] 진단 신청이 접수되었습니다 (${o.id})`,
    text: [
      `${o.applicant.name}님, ${card ? '결제가 완료되었습니다' : '입금이 확인되었습니다'}.`,
      '',
      `주문번호: ${o.id}`,
      `상품: ${goodsName} (프로젝트: ${o.name})`,
      `결제 금액: ${won(o.amount)} (부가세 포함, ${method})`,
      `결제일: ${o.paid}`,
      '',
      '이제 마이페이지에서 프로젝트 자료를 보내 주세요. 자료를 보낸 날부터 7영업일 안에 보고서를 전달합니다.',
      '자료를 보내기 전까지는 전액 환불되며, 자료를 보내면 진단이 시작되어 환불할 수 없습니다.',
      `환불 규정: ${site}/#refund`,
      ...textFooter,
    ].join('\n'),
    html: layout({
      site,
      preheader: '마이페이지에서 프로젝트 자료를 보내 주세요.',
      title,
      body:
        p(`${esc(o.applicant.name)}님, 이제 마이페이지에서 프로젝트 자료를 보내 주세요.<br>자료를 보낸 날부터 <b style="color:${INK}">7영업일 안에</b> 진단 보고서를 전달합니다.`) +
        h2('결제 정보') +
        rows([
          ['주문번호', esc(o.id)],
          ['상품', esc(goodsName)],
          ['프로젝트', esc(o.name)],
          ['결제 금액', `<b>${won(o.amount)}</b> <span style="color:${MUTED};font-size:14px">(부가세 포함)</span>`],
          ['결제 수단', esc(method)],
          ['결제일', esc(o.paid)],
        ]) +
        note([
          '자료를 보내기 전까지는 전액 환불됩니다. 자료를 보내면 진단이 시작되어 환불할 수 없습니다.',
          `<a href="${esc(site)}/#refund" style="color:${MUTED}">환불 규정 보기</a>`,
        ]) +
        button('자료 보내기', `${site}/#mypage`),
    }),
  };
}

/* ───── 3. 입금 기한이 지나 자동 취소 ───── */
export function expiredMail(o: OrderDoc, site: string): MailBody {
  const due = bankDueText(o.bank!.due);
  return {
    subject: `[노바링크] 입금 기한이 지나 신청이 취소되었습니다 (${o.id})`,
    text: [
      `${o.applicant.name}님, ${due}까지 입금이 확인되지 않아 진단 신청(${o.name})이 취소되었습니다.`,
      '이미 입금하셨다면 연락 주세요. 확인 후 바로 처리해 드립니다.',
      `다시 신청: ${site}/#checkout`,
      ...textFooter,
    ].join('\n'),
    html: layout({
      site,
      preheader: `${due}까지 입금이 확인되지 않았습니다.`,
      title: '입금 기한이 지나 신청이 취소되었습니다',
      body:
        p(`${esc(o.applicant.name)}님, ${esc(due)}까지 입금이 확인되지 않아 진단 신청이 취소되었습니다.`) +
        h2('취소된 신청') +
        rows([
          ['주문번호', esc(o.id)],
          ['프로젝트', esc(o.name)],
        ]) +
        note([`이미 입금하셨다면 ${esc(BIZ.tel)}로 연락 주세요. 확인 후 바로 처리해 드립니다.`]) +
        button('다시 신청하기', `${site}/#checkout`),
    }),
  };
}

/* ───── 4. 비밀번호 찾기 인증번호 ───── */
export function resetCodeMail(code: string, site: string): MailBody {
  return {
    subject: '[노바링크] 비밀번호 찾기 인증번호',
    text: [`인증번호: ${code}`, '', '5분 안에 입력해 주세요. 요청하지 않았다면 이 메일은 무시하셔도 됩니다. 비밀번호는 바뀌지 않습니다.', ...textFooter].join('\n'),
    html: layout({
      site,
      preheader: `인증번호 ${code} (5분 안에 입력)`,
      title: '비밀번호 찾기 인증번호',
      body:
        p('비밀번호 찾기 화면에 아래 인증번호를 입력해 주세요.') +
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:28px"><tr>
          <td style="background:#f4f5f7;padding:28px 0;text-align:center;font-size:34px;line-height:1;font-weight:700;letter-spacing:10px;color:${INK};font-family:${FONT}">${esc(code)}</td></tr></table>` +
        note(['인증번호는 5분 동안만 쓸 수 있습니다.', '요청하지 않았다면 이 메일은 무시하셔도 됩니다. 비밀번호는 바뀌지 않습니다.']),
    }),
  };
}

/* ───── 5~7. 관리자가 처리한 일 알림 (알림톡과 같은 내용, kakao.ts) ───── */
/** 자료 보완 요청. 기한 = 보완을 받을 마지막 날 (그다음 날부터 약관 제7조 계약 해지·환불 가능) */
export function holdMail(o: OrderDoc, site: string, lastDay: string): MailBody {
  const what = o.hold!.what;
  return {
    subject: `[노바링크] 자료 보완 요청 (${o.name})`,
    text: [
      `${o.applicant.name}님, 진단 중인 프로젝트에 자료 보완이 필요합니다.`,
      '',
      `프로젝트: ${o.name}`,
      `요청 내용: ${what}`,
      '',
      `${lastDay}까지 보완해 주시면 진단을 이어 갑니다. 보완을 기다리는 동안은 보고서 전달 기한이 멈춥니다.`,
      `보완할 내용은 전화(${BIZ.tel})나 카카오톡으로 알려 주시고, 코드 파일은 이 메일에 답장으로 보내 주세요.`,
      ...textFooter,
    ].join('\n'),
    html: layout({
      site,
      preheader: `${lastDay}까지 보완해 주시면 진단을 이어 갑니다.`,
      title: '자료 보완이 필요합니다',
      body:
        p(`${esc(o.applicant.name)}님, 진단 중인 프로젝트에 자료 보완이 필요합니다.<br><b style="color:${INK}">${esc(lastDay)}까지</b> 보완해 주시면 진단을 이어 갑니다.`) +
        h2('요청 내용') +
        rows([
          ['프로젝트', esc(o.name)],
          ['요청 내용', esc(what)],
        ]) +
        note([
          '보완을 기다리는 동안은 보고서 전달 기한이 멈춥니다.',
          `보완할 내용은 전화(${esc(BIZ.tel)})나 카카오톡으로 알려 주시고, 코드 파일은 이 메일에 답장으로 보내 주세요.`,
        ]) +
        button('요청 내용 보기', `${site}/#mypage`),
    }),
  };
}

/** 보고서 전달 */
export function reportMail(o: OrderDoc, site: string): MailBody {
  return {
    subject: `[노바링크] 진단 보고서가 준비되었습니다 (${o.name})`,
    text: [
      `${o.applicant.name}님, 신청하신 출시 전 진단 보고서가 준비되었습니다.`,
      '',
      `프로젝트: ${o.name}`,
      `전달일: ${o.done}`,
      '',
      '마이페이지에서 보고서를 확인해 주세요. 보고서를 보다 궁금한 점이 생기면 마이페이지 문의하기로 남겨 주세요.',
      `마이페이지: ${site}/#mypage`,
      ...textFooter,
    ].join('\n'),
    html: layout({
      site,
      preheader: '마이페이지에서 보고서를 확인해 주세요.',
      title: '진단 보고서가 준비되었습니다',
      body:
        p(`${esc(o.applicant.name)}님, 신청하신 출시 전 진단 보고서가 준비되었습니다.<br>마이페이지에서 보고서를 확인해 주세요.`) +
        h2('전달 정보') +
        rows([
          ['프로젝트', esc(o.name)],
          ['전달일', esc(o.done)],
        ]) +
        note(['보고서를 보다 궁금한 점이 생기면 마이페이지 문의하기로 남겨 주세요.']) +
        button('보고서 보기', `${site}/#mypage`),
    }),
  };
}

/** 환불 완료. how = 카드 결제 취소 / 계좌 이체 */
export function refundMail(o: OrderDoc, site: string, how: string): MailBody {
  const card = o.method !== '계좌이체';
  const tail = card ? '카드 결제는 카드사에 따라 취소가 반영되기까지 며칠 걸릴 수 있습니다.' : '알려 주신 계좌로 이체했습니다.';
  return {
    subject: `[노바링크] 환불이 완료되었습니다 (${o.id})`,
    text: [
      `${o.applicant.name}님, 신청하신 진단의 환불이 완료되었습니다.`,
      '',
      `주문번호: ${o.id}`,
      `프로젝트: ${o.name}`,
      `환불 금액: ${won(o.amount)}`,
      `환불 방법: ${how}`,
      '',
      tail,
      ...textFooter,
    ].join('\n'),
    html: layout({
      site,
      preheader: `${won(o.amount)} 환불이 완료되었습니다.`,
      title: '환불이 완료되었습니다',
      body:
        p(`${esc(o.applicant.name)}님, 신청하신 진단의 환불이 완료되었습니다.`) +
        h2('환불 정보') +
        rows([
          ['주문번호', esc(o.id)],
          ['프로젝트', esc(o.name)],
          ['환불 금액', `<b>${won(o.amount)}</b>`],
          ['환불 방법', esc(how)],
        ]) +
        note([tail]) +
        button('신청 내역 보기', `${site}/#mypage`),
    }),
  };
}
