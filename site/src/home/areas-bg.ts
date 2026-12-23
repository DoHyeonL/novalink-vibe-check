/*
 * 진단 영역(어두운 섹션) 배경: 원근으로 펼쳐진 격자 그물이 아주 천천히 물결침 (노바링크 공홈 다크 섹션의 푸른 기하학 배경과 같은 결, 다른 모양)
 * - 글 읽기를 방해하지 않게 선은 아주 옅게, 제목이 있는 위쪽은 비우고 화면 아래쪽에만 깔림(CSS mask)
 * - 화면에 보일 때만 그림(IntersectionObserver), 초당 30장. 휴대폰·움직임 줄이기 설정이면 멈춘 그림 한 장만
 * - 캔버스는 섹션 안에서 화면 높이만큼 고정(sticky)이라 긴 스크롤 내내 같은 자리
 */
import { lightFx, reducedMotion } from '../lib/util';

const BLUE = '110,150,255';

function draw(cx: CanvasRenderingContext2D, W: number, H: number, t: number) {
  cx.clearRect(0, 0, W, H);
  const cols = W < 700 ? 22 : 36, rows = 26;
  const horizon = H * 0.34, fov = H * 0.9, span = 1.15;
  // 격자 점 하나 → 화면 좌표
  const P = (i: number, j: number): [number, number, number] => {
    const x = (i / (cols - 1) - 0.5) * 2 * span * (W / H) * 1.6;
    const z = 0.55 + j * 0.2 - ((t * 0.06) % 0.2); // 앞으로 아주 천천히 다가옴
    const y = 0.62 - (Math.sin(x * 1.3 + t * 0.35) * 0.07 + Math.cos(z * 1.1 - t * 0.25) * 0.08);
    return [W / 2 + (x / z) * fov, horizon + (y / z) * fov, z];
  };
  const alpha = (z: number) => Math.max(0, Math.min(1, 1.25 - z / 4.6)) * 0.22;
  cx.lineWidth = 1;
  // 가로줄(같은 깊이)
  for (let j = 0; j < rows; j++) {
    const z = P(0, j)[2];
    cx.strokeStyle = `rgba(${BLUE},${alpha(z).toFixed(3)})`;
    cx.beginPath();
    for (let i = 0; i < cols; i++) { const [px, py] = P(i, j); i ? cx.lineTo(px, py) : cx.moveTo(px, py); }
    cx.stroke();
  }
  // 세로줄(멀어지는 방향) — 가까운 쪽이 진하게 그라데이션
  const g = cx.createLinearGradient(0, horizon, 0, H);
  g.addColorStop(0, `rgba(${BLUE},0)`);
  g.addColorStop(1, `rgba(${BLUE},0.16)`);
  cx.strokeStyle = g;
  cx.beginPath();
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) { const [px, py] = P(i, j); j ? cx.lineTo(px, py) : cx.moveTo(px, py); }
  }
  cx.stroke();
}

export function drawAreasBg(): void {
  const cv = document.getElementById('scBg') as HTMLCanvasElement | null;
  const cx = cv?.getContext('2d');
  if (!cv || !cx) return;
  let W = 0, H = 0, raf = 0, last = 0, t = 0;
  const size = () => {
    const d = Math.min(devicePixelRatio || 1, 1.5);
    if (lightFx() && W === cv.clientWidth) return; // 휴대폰 주소창이 접힐 때는 다시 안 그림
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * d); cv.height = Math.round(H * d);
    cx.setTransform(d, 0, 0, d, 0, 0);
    draw(cx, W, H, t);
  };
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (now - last < 33) return;
    t += Math.min(now - last, 100) / 1000; last = now;
    draw(cx, W, H, t);
  };
  size();
  addEventListener('resize', size);
  if (lightFx() || reducedMotion() || !window.IntersectionObserver) return;
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    else if (!e.isIntersecting && raf) { cancelAnimationFrame(raf); raf = 0; }
  }).observe(cv.parentElement!);
}
