// 빌드 설정: 프레임워크 없이 Vite 기본값 + 검색 노출용 미리 넣기(prerender) 하나만.
//
// 하는 일 (개발 서버·빌드 둘 다)
//  1. 홈 섹션(src/home/sections.ts: 히어로~FAQ·마지막 신청)을 <main id="view"> 안에 넣어요
//     → JS를 실행하지 않는 수집기(네이버, AI 검색 등)도 홈 내용을 읽어요
//  2. 하단 사업자 정보 줄을 미리 넣어요
//  3. 검색엔진용 구조화 데이터(JSON-LD: 회사·서비스·가격·FAQ)를 넣어요
//  4. 도메인(SITE_URL)이 있으면 canonical·og:url·og:image를 넣고, 빌드 결과에 sitemap.xml을 만들어요
//
// 도메인이 정해지면: SITE_URL=https://도메인 npm run build  (끝에 / 없이)
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite';
import { homeHtml } from './src/home/sections';
import { bizHtml, jsonLd } from './src/build/prerender';

function prerender(site: string): Plugin {
  const fill = (html: string, emptyTag: RegExp, inner: string) => {
    if (!emptyTag.test(html)) throw new Error(`prerender: 자리를 못 찾음 ${emptyTag}`);
    return html.replace(emptyTag, m => m.replace(/></, `>${inner}<`));
  };
  // 개발 서버: 섹션 파일을 고치면 새 내용으로 다시 읽고 화면을 새로고침 (빌드는 위에서 가져온 그대로)
  let dev: ViteDevServer | undefined;
  const load = async () =>
    dev
      ? { ...(await dev.ssrLoadModule('/src/home/sections.ts')), ...(await dev.ssrLoadModule('/src/build/prerender.ts')) } as { homeHtml: typeof homeHtml; bizHtml: typeof bizHtml; jsonLd: typeof jsonLd }
      : { homeHtml, bizHtml, jsonLd };
  return {
    name: 'novalink-prerender',
    configureServer(s) { dev = s; },
    handleHotUpdate({ file, server }) {
      if (/\/(src\/(home|shared|build)|shared)\//.test(file.replace(/\\/g, '/'))) { server.ws.send({ type: 'full-reload' }); return []; }
    },
    async transformIndexHtml(html) {
      const { homeHtml, bizHtml, jsonLd } = await load();
      html = fill(html, /<main id="view"><\/main>/, homeHtml());
      html = fill(html, /<div id="bizInfo" class="ft-biz"><\/div>/, bizHtml());

      const head = [
        site && `<link rel="canonical" href="${site}/">`,
        site && `<meta property="og:url" content="${site}/">`,
        site && `<meta property="og:image" content="${site}/og.jpg">`,
        `<script type="application/ld+json">${jsonLd(site || undefined)}</script>`,
      ].filter(Boolean).join('\n');
      return html.replace('</head>', `${head}\n</head>`);
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `User-agent: *\nAllow: /\n${site ? `\nSitemap: ${site}/sitemap.xml\n` : ''}`,
      });
      // 검색에 보일 화면은 홈 하나예요(다른 주소도 같은 index.html 이고 canonical 이 홈) → 사이트맵도 하나
      if (site)
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<url><loc>${site}/</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod></url>\n</urlset>\n`,
        });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const site = (env.SITE_URL || '').replace(/\/+$/, '');
  if (site && !/^https:\/\//.test(site)) throw new Error('SITE_URL 은 https:// 로 시작해야 해요 (카톡·페이스북 미리보기)');
  // proxy: VITE_API=1 npm run dev 로 진단 서버(8787)와 함께 볼 때
  // 화면·서버 공통 파일(../shared)을 개발 서버가 내보낼 수 있게
  // 실서비스 빌드는 체험판(demo.ts)을 빈 자리로 바꿔 JS 에서 빼요 (샘플 계정·가짜 데이터가 배포본에 안 들어가게)
  const alias = env.VITE_API === '1' ? [{ find: /^\.\/api\/demo$/, replacement: fileURLToPath(new URL('./src/api/demo-off.ts', import.meta.url)) }] : [];
  return { plugins: [prerender(site)], resolve: { alias }, server: { fs: { allow: ['.', '../shared'] }, proxy: { '/api': 'http://127.0.0.1:8787' } } };
});
