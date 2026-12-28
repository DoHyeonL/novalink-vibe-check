// 큰 파일 올리기 (고객 코드 ZIP, 관리자 보고서). 우리 서버에서 올릴 곳(S3 서명 양식)을 받아 브라우저가 S3로 바로 올려요.
import { EXPIRED } from '../api/backend';

/** 연결은 됐는데 서버·저장소가 받지 않음. 문구를 그대로 보여 줌 */
export class Refused extends Error {}
const NOT_SAVED = '파일을 올리지 못했습니다. "다시 올리기"를 눌러 주세요.';

/** T: 서버가 양식과 함께 준 값. onProgress 는 0~1 (올라간 비율) */
export type Upload<T = unknown> = { done: Promise<T>; abort: () => void };

/** path 에 이름·크기를 보내 올릴 곳을 받고 파일을 올림 */
export function uploadTo<T extends object = object>(path: string, f: File, onProgress: (frac: number) => void, notSaved = NOT_SAVED): Upload<T> {
  const ctl = new AbortController();
  let x: XMLHttpRequest | null = null;
  const done = fetch(path, {
    method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: f.name, size: f.size }), signal: ctl.signal,
  }).then(async r => {
    if (r.status === 401) dispatchEvent(new Event(EXPIRED));
    if (!r.ok) throw new Refused((await r.json().catch(() => ({}))).error || notSaved);
    const form = await r.json() as { url: string; fields: Record<string, string> } & T;
    const fd = new FormData();
    for (const [k, v] of Object.entries(form.fields)) fd.append(k, v);
    fd.append('file', f);
    await new Promise<void>((ok, fail) => {
      x = new XMLHttpRequest();
      x.open('POST', form.url);
      // 보내는 양에는 서명 칸도 들어 있어 파일 크기가 아니라 전체(e.total)로 나눔
      x.upload.onprogress = e => onProgress(e.lengthComputable ? Math.min(1, e.loaded / e.total) : 0);
      x.onload = () => (x!.status >= 200 && x!.status < 300 ? ok() : fail(new Refused(notSaved)));
      x.onerror = x.ontimeout = x.onabort = () => fail(new Error('network'));
      x.send(fd);
    });
    return form as T;
  });
  return { done, abort: () => { ctl.abort(); x?.abort(); } };
}

/** 체험판: 서버가 없어 올리는 화면만 흉내 냄(초당 약 40MB). 인터넷이 끊기면(navigator.onLine) 실패로 보여 줌 */
export function fakeUpload(f: File, onProgress: (frac: number) => void): Upload<void> {
  let t = 0, stop = () => {};
  const done = new Promise<void>((ok, fail) => {
    const total = f.size, step = Math.max(total / 40, 40 * 1048576 / 10);
    let sent = 0;
    stop = () => { clearInterval(t); fail(new Error('abort')); };
    t = setInterval(() => {
      if (!navigator.onLine) { clearInterval(t); fail(new Error('offline')); return; }
      sent = Math.min(total, sent + step);
      onProgress(sent / total);
      if (sent >= total) { clearInterval(t); ok(); }
    }, 100) as unknown as number;
  });
  return { done, abort: () => stop() };
}
