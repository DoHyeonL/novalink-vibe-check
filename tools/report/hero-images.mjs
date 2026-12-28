// 홈 히어로의 보고서 이미지 세 장 만들기: 예시 내용 → 보고서(make.mjs) → site/public/hero-report*.webp
//
//   node tools/report/hero-images.mjs
//
// - hero-report.webp      : 쇼츠 대본 자동 생성 앱 서비스 첫 장 (왼쪽 뒤)
// - hero-report-mbti.webp : 연애 궁합 MBTI 웹 서비스 첫 장 (오른쪽 뒤)
// - hero-report-2.webp    : 연애 궁합 MBTI 웹 서비스 항목별 점검 결과 (맨 앞)
// 첫 장은 히어로용 배치예요(서비스 이름 크게 + 점검 정보 표 + 종합 판정). 겹쳐 놓아도 이름이 보이게 왼쪽 정렬. 글꼴·표는 보고서 그대로
// 결과물 섹션(원데이클래스)과 겹치지 않게 다른 서비스로 만들어요. 틀은 sample.json 에서 가져오고 아래 값만 바꿔요
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';
import { veil } from './veil.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../site/public');
const base = JSON.parse(readFileSync(path.join(HERE, 'sample.json'), 'utf8'));
const ok = desc => ({ result: '통과', desc }), bad = desc => ({ result: '문제 있음', desc }), tip = desc => ({ result: '참고', desc });
const finding = (id, severity, check, title) => ({ ...base.findings[4], id, severity, check, title });
const rest = [
  ok('비밀번호는 Supabase 인증 기능으로 암호화하여 저장하며, 모든 통신은 HTTPS로 이루어짐'),
  ok('입력값을 서버에서도 검증함'),
];

const SHORTS = {
  ...base, service: '쇼츠 대본 자동 생성 앱 서비스', titleLines: ['쇼츠 대본', '자동 생성', '앱 서비스'], kind: 'App', url: 'https://shorts-script.example.com',
  verdict: '공개 가능',
  verdictText: '점검 항목 15개에서 공개를 보류하여야 할 문제가 발견되지 않음. 참고 항목은 공개 이후 순차적으로 조치할 것을 권고함',
  unchecked: undefined,
  checks: [
    ok('브라우저에 전달되는 코드에서 서버용 키가 발견되지 않음'), ok('다른 회원이 만든 대본은 본인만 열람 가능함'),
    ok('관리자 기능이 서버에서 권한을 확인함'), ok('예시 썸네일 폴더만 공개되어 있으며 의도와 일치함'),
    ok('HTTPS가 적용되어 있음'), tip('F-001 참조'), ...rest, ok('이용권 금액을 서버에서 계산함'), ok('하루 사용량 제한이 적용되어 있음'),
    ok('로그인 시도 제한이 적용되어 있음'), ok('결제 완료 알림의 서명을 검증함'), ok('오류 알림이 설정되어 있음'),
    ok('오류 발생 시 안내 문구만 표시됨'), ok('필요한 정보만 수집함'),
  ],
  findings: [finding('F-001', '참고', 6, '업데이트가 필요한 라이브러리 2개')],
};
const MBTI = {
  ...base, service: '연애 궁합 MBTI 웹 서비스', titleLines: ['연애 궁합', 'MBTI 웹 서비스'], url: 'https://mbti-match.example.com',
  verdict: '조건부 공개',
  verdictText: '일부 기능에서 공개 전 조치가 필요한 문제가 확인됨. 발견 사항에 대한 조치를 완료한 후 공개할 것을 권고함',
  unchecked: undefined,
  checks: [
    ok('브라우저에 전달되는 코드에서 서버용 키가 발견되지 않음'), bad('F-001 참조'), ok('관리자 기능이 서버에서 권한을 확인함'),
    ok('결과 카드 이미지 폴더만 공개되어 있으며 의도와 일치함'), ok('HTTPS가 적용되어 있으며, 배포본에 개발용 설정이 남아 있지 않음'),
    tip('F-003 참조'), ...rest, ok('유료 결과의 금액을 서버에서 계산함'), bad('F-002 참조'), ok('로그인 시도 제한 및 이메일 인증이 적용되어 있음'),
    ok('결제 완료 알림(웹훅)의 서명을 서버에서 검증함'), ok('오류 알림이 설정되어 있음'), ok('오류 발생 시 안내 문구만 표시됨'), ok('필요한 정보만 수집함'),
  ],
  findings: [
    finding('F-001', '높음', 2, '다른 회원의 궁합 결과 열람 가능'), finding('F-002', '보통', 10, 'AI 궁합 풀이 기능의 무제한 사용 가능'),
    finding('F-003', '참고', 6, '업데이트가 필요한 라이브러리 2개'),
  ],
};

const W = 754, X = 20; // 종이에서 찍을 폭과 왼쪽·위 자르는 양(px, A4 폭 794)
// [내용, 쪽, 파일, 사이트에서 종이 폭(px), 종이 높이(찍을 px), 기울기(도), 첫 장 내용]
// 기울기는 여기서 그려 넣어요: 브라우저가 돌리면 작은 글자가 뭉개져요
const SHOTS = [
  ['shorts', 5, 'hero-report.webp', 470, 900, -4, SHORTS], ['mbti', 5, 'hero-report-mbti.webp', 398, 900, 4, MBTI], ['mbti', 6, 'hero-report-2.webp', 410, 900, 0],
];
const dir = mkdtempSync(path.join(tmpdir(), 'hero-report-'));
let browser;
try {
  await Promise.all(Object.entries({ shorts: SHORTS, mbti: MBTI }).map(([k, d]) => {
    const f = path.join(dir, `${k}.json`);
    writeFileSync(f, JSON.stringify(d));
    return promisify(execFile)(process.execPath, [path.join(HERE, 'make.mjs'), f, '--html']);
  }));
  browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 2 });
  for (const [k, no, file, width, H, tilt, first] of SHOTS) {
    await page.goto(pathToFileURL(path.join(dir, `${k}.html`)).href, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    if (file === 'hero-report-2.webp') await veil(page, ['check']); // 앞 5개 항목만 읽힘
    const s = page.locator('.sheet').nth(no - 1);
    // 점검 결과 요약 쪽 위에 서비스 이름과 점검 정보를 얹어 첫 장으로
    if (first) await s.evaluate((e, [lines, D]) => {
      const run = e.querySelector('.run'), h2 = e.querySelector('h2'), day = v => v.replace(/-0?/g, '. ') + '.';
      run.innerHTML = '<span>노바링크</span><span>보안 점검 결과보고서</span>';
      e.querySelector('h3').remove();
      h2.textContent = '1. 점검 결과 요약';
      h2.style.marginTop = '9mm';
      h2.insertAdjacentHTML('beforebegin', `<div style="font-family:'Doc Head';font-size:29pt;line-height:1.36;word-spacing:.1em">${lines.join('<br>')}</div>
        <p class="ref" style="margin:4mm 0 5mm">예시용 샘플 보고서입니다.</p>
        <table class="kv"><tbody>
        <tr><th>점검 대상</th><td>${D.service}</td><th>플랫폼</th><td>${D.platform}</td></tr>
        <tr><th>점검일</th><td>${day(D.checkedAt)}</td><th>발행일</th><td>${day(D.issuedAt)}</td></tr>
        <tr><th>점검 기준</th><td>${D.basis}</td><th>점검 범위</th><td>소스코드, 고정 점검 항목 15개</td></tr></tbody></table>`);
    }, [first.titleLines, first]);
    const o = await s.evaluate(e => { const r = e.getBoundingClientRect(); return [r.left + scrollX, r.top + scrollY]; });
    const png = await page.screenshot({ fullPage: true, clip: { x: o[0] + X, y: o[1] + X, width: W, height: H } });
    // 종이 그대로: 네모난 모서리, 흐려지는 곳 없이 끝까지. 2배 크기로
    const [b64, bw, bh] = await page.evaluate(async ([src, w, h, deg]) => {
      const img = new Image(); img.src = src; await img.decode();
      const r = deg * Math.PI / 180, cos = Math.cos(r), sin = Math.abs(Math.sin(r));
      const c = document.createElement('canvas'); c.width = Math.round(w * cos + h * sin); c.height = Math.round(w * sin + h * cos);
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
      g.translate(c.width / 2, c.height / 2); g.rotate(r);
      g.drawImage(img, -w / 2, -h / 2, w, h);
      return [c.toDataURL('image/webp', .85).split(',')[1], c.width / 2, c.height / 2];
    }, [`data:image/png;base64,${png.toString('base64')}`, width * 2, Math.round(width * 2 * H / W), tilt]);
    writeFileSync(path.join(OUT, file), Buffer.from(b64, 'base64'));
    console.log(file, `${Math.round(b64.length * .75 / 1024)}KB`, `width="${Math.round(bw)}" height="${Math.round(bh)}"`);
  }
} finally {
  await browser?.close();
  rmSync(dir, { recursive: true, force: true });
}
