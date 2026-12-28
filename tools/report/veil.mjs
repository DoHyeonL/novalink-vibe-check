// 홈에 올리는 샘플 보고서 블러 처리 (site-images.mjs · hero-images.mjs 가 찍기 직전에 불러요. 고객 PDF 에는 쓰지 않아요)
// - 표지·목차는 그대로. 나머지는 쪽마다 앞부분은 원래대로 선명하게, 한 자리에서 끊어 그 아래만 흐리게 (블러를 여기저기 넣지 않아요). 쪽 크기·배치는 그대로
// - 끊은 아래는 글자를 먼저 다른 글자로 바꾼 뒤(그림은 아주 작게 줄인 뒤) 흐리게 해요 → 이미지를 선명하게 되돌려도 원문이 안 나와요
// - CSS 로 사이트에서 흐리게 하지 않아요: 원본 파일을 그대로 내려받을 수 있어요

/** 보고서 쪽들을 그 자리에서 흐리게 하고, 섹션 첫 장(앱 화면 + 코드)을 #t-shots 로 만들어 맨 뒤에 붙임
 *  only: 흐리게 할 쪽 이름(없으면 모두) */
export const veil = (page, only) => page.evaluate(async only => {
  const HAN = '가나다라마바사아자차카타파하고노도로모보소오조호구누두루무부수우주기니디리미비시이지';
  let seed = 7;
  const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const mix = s => s.replace(/[가-힣]/g, () => HAN[rnd(HAN.length)]).replace(/[a-z]/g, () => 'acenorsu'[rnd(8)]).replace(/[A-Z]/g, () => 'ABCDEHKN'[rnd(8)]).replace(/\d/g, () => rnd(10));
  const scramble = async el => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let t; (t = w.nextNode());) t.data = mix(t.data);
    for (const img of el.querySelectorAll('img')) { // 가로 48칸으로 줄여 글자를 없앰 (크기는 style 로 정해져 있어 그대로)
      await img.decode();
      const c = document.createElement('canvas');
      c.width = 48; c.height = Math.max(1, Math.round(48 * img.naturalHeight / img.naturalWidth));
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
      img.src = c.toDataURL('image/png'); await img.decode();
    }
  };
  /** 흐림 세기: 끊는 자리 UP px 위에서 0 으로 시작해 DOWN px 아래에서 MAX, 그 밑은 끝까지 고르게 MAX */
  const UP = 26, DOWN = 12, MAX = 5, STEP = 1.5;
  /** from 부터 글자를 바꾸고, 경계에서 서서히 흐려지게 + 아래로 갈수록 옅게. 쪽 번호는 그대로.
   *  흐린 본문을 세기별로 만들어 높이마다 한 장씩만 보이게 놓음 (흐림을 겹쳐 쌓으면 지저분해 보임) */
  const cut = async from => {
    const sheet = from.closest('.sheet'), body = sheet.querySelector('.body'), o = sheet.getBoundingClientRect(), b = body.getBoundingClientRect();
    const top = from.getBoundingClientRect().top - o.top - (from.matches('table') ? 0 : 10);
    for (let e = from; e; e = e.nextElementSibling) await scramble(e);
    const copy = body.cloneNode(true);
    copy.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
    const foot = sheet.querySelector('.foot');
    for (let y = -UP; y <= DOWN; y += STEP) {
      const t = (y + UP) / (UP + DOWN), c = copy.cloneNode(true);
      c.style.cssText = `position:absolute;margin:0;left:${b.left - o.left}px;top:${b.top - o.top}px;width:${b.width}px;height:${b.height}px;background:#fff;box-shadow:0 0 0 30px #fff;filter:blur(${(MAX * t * t).toFixed(2)}px);clip-path:inset(${top + y - (b.top - o.top)}px -30px -30px -30px)`;
      sheet.append(c);
    }
    sheet.insertAdjacentHTML('beforeend', `<div style="position:absolute;left:0;right:0;bottom:0;top:${top}px;background:linear-gradient(rgba(255,255,255,0),rgba(255,255,255,.45))"></div>`);
    if (foot) foot.style.cssText = 'position:relative;z-index:1';
  };
  /** 표를 n 줄 뒤에서 둘로 나눠 뒤쪽을 돌려줌 (칸 폭은 그대로) */
  const split = (a, n) => {
    const ws = [...a.querySelectorAll('thead th')].map(t => t.getBoundingClientRect().width), b = a.cloneNode(true);
    b.querySelector('thead').remove();
    b.insertAdjacentHTML('afterbegin', `<colgroup>${ws.map(w => `<col style="width:${w}px">`).join('')}</colgroup>`);
    a.querySelectorAll('tbody tr').forEach((r, i) => i >= n && r.remove());
    b.querySelectorAll('tbody tr').forEach((r, i) => i < n && r.remove());
    a.style.borderBottom = '1px solid #000'; b.style.cssText = 'table-layout:fixed;margin-top:-1px;border-top:0';
    a.after(b);
    return b;
  };
  const must = (e, what) => { if (!e) throw new Error('끊을 자리를 못 찾음: ' + what); return e; };
  const h3 = name => must([...document.querySelectorAll('.sheet h3')].find(e => e.textContent.includes(name)), name);
  /** 발견 사항 id 의 '취약점 설명' 표 (한 쪽에 두 건이면 앞 건 기준) */
  const desc = id => { let e = document.getElementById(id); while (e && !e.textContent.startsWith('취약점 설명')) e = e.nextElementSibling; return must(e, id); };
  const steps = [...document.querySelectorAll('table.step')];

  if (!only) { // 섹션 첫 장: F-001 의 STEP 1(앱 화면)·STEP 2(코드)는 보고서에서 두 쪽에 걸쳐 있어 이어 붙임
    const one = document.getElementById('F-001').closest('.sheet').cloneNode(true), body = one.querySelector('.body');
    one.id = 't-shots';
    body.querySelector('h3').remove();
    body.querySelectorAll('table').forEach(t => t.remove());
    body.append(...steps.map(t => t.cloneNode(true)));
    body.querySelector('table').classList.add('top');
    document.body.append(one);
    await cut(body.querySelectorAll('table.step')[2]);
  }
  const at = {
    intro: () => h3('수행 인력'),
    tools: () => split(h3('점검 도구').parentElement.querySelector('table.tools'), 5),
    sum: () => must(document.querySelector('.cnt'), '결과 집계'),
    check: () => split(document.querySelector('table.check'), 5),
    f1: () => must(desc('F-001').nextElementSibling, 'F-001 근거'),
    f1b: () => steps[2],
    f2: () => desc('F-002'),
    f4: () => must(document.getElementById('F-004').closest('.body').children[1], 'F-004 쪽'),
    f5: () => desc('F-005'),
    todo: () => h3('후속 지원 안내'),
  };
  for (const k of only ?? Object.keys(at)) await cut(at[k]());
}, only);
