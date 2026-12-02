// 빌드 때(vite.config.ts) HTML에 미리 넣는 내용. 화면(document)에 의존하지 않는 순수 코드예요.
// 왜: 검색엔진·AI 검색(네이버, ChatGPT 등) 수집기는 대부분 JS를 실행하지 않아서,
//     JS로 채우면 홈이 빈 페이지로 보여요. 그래서 홈·FAQ·하단 사업자 정보를 HTML에 미리 넣어요.
import { AREAS, FAQ } from './data';
import { BIZ, bizHtml } from './biz';

/** 진단 영역: 왼쪽 알약 7개(2·3·2줄) */
export const pillsHtml = (): string =>
  [[0, 1], [2, 3, 4], [5, 6]]
    .map(r => `<div class="sc-row">${r.map(i => `<button type="button" data-area="${i}"><b>${AREAS[i][0]}</b><small>${AREAS[i][1]}</small></button>`).join('')}</div>`)
    .join('');

/** 진단 영역: 오른쪽 내용 박스 7개 */
export const areasHtml = (): string =>
  '<div class="sc-stage">' + AREAS.map((a, i) => `<article class="panel sc-it" id="area${i}"><p class="wn">${a[0]}</p><h3>${a[2]}</h3><ul class="ex">${a[3].map(x => `<li>${x}</li>`).join('')}</ul></article>`).join('') + '</div>';

export const faqHtml = (): string =>
  FAQ.map(f => `<details><summary>${f[0]}</summary><div class="fa"><p>${f[1]}</p></div></details>`).join('');

export { bizHtml };

/** 검색엔진용 구조화 데이터(JSON-LD): 회사 · 서비스와 가격 · FAQ. url은 도메인이 정해지면(SITE_URL) 들어가요 */
export function jsonLd(site?: string): string {
  const org = {
    '@type': 'Organization',
    '@id': site ? `${site}/#org` : undefined,
    name: BIZ.name,
    url: site ? `${site}/` : undefined,
    logo: site ? `${site}/nl-logo.webp` : undefined,
    telephone: BIZ.tel,
    email: BIZ.mail,
    address: { '@type': 'PostalAddress', streetAddress: BIZ.addr, addressCountry: 'KR' },
  };
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      org,
      {
        '@type': 'Service',
        name: '바이브코딩 출시 전 진단',
        serviceType: '웹·앱 출시 전 기술 진단',
        description: 'AI(Claude Code, Cursor, Lovable 등)로 만든 웹·앱을 실무 개발자가 출시 전에 보안·로그인·결제·데이터베이스·서버·코드 구조·오류 처리 7개 영역으로 진단하고 보고서와 AI 수정 요청문을 드립니다.',
        provider: site ? { '@id': `${site}/#org` } : { '@type': 'Organization', name: BIZ.name },
        areaServed: 'KR',
        offers: {
          '@type': 'Offer',
          priceCurrency: 'KRW',
          price: 110000,
          priceSpecification: { '@type': 'PriceSpecification', price: 110000, priceCurrency: 'KRW', valueAddedTaxIncluded: false },
          url: site ? `${site}/` : undefined,
        },
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQ.map(f => ({ '@type': 'Question', name: f[0], acceptedAnswer: { '@type': 'Answer', text: f[1] } })),
      },
    ],
  };
  // </script> 로 끝나는 문자열이 섞여도 태그가 끊기지 않게
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
