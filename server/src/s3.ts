// AWS S3 (서울, 비공개 버킷) 최소 클라이언트.
// AWS SDK(수 MB)를 들이지 않고 요청 서명(SigV4)만 직접 계산해요. 쓰는 기능: 올리기·받기·크기 확인·지우기·목록,
// 브라우저가 S3로 바로 올리는 업로드 주소(POST 정책), 관리자가 받는 5분짜리 임시 링크.
// 서명 계산은 AWS 공식 예제 값으로 테스트해요(test/api.test.ts).
import { createHash, createHmac } from 'node:crypto';

export interface S3Conf { bucket: string; region: string; keyId: string; secret: string }

const hmac = (k: string | Buffer, s: string) => createHmac('sha256', k).update(s).digest();
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
/** S3 규칙의 주소 인코딩 (RFC 3986). 경로의 / 는 그대로 둘 때 keepSlash */
const enc = (s: string, keepSlash = false) => {
  const e = encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return keepSlash ? e.replace(/%2F/g, '/') : e;
};
/** 20261203T051500Z 모양 */
const amzDate = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export const signingKey = (secret: string, day: string, region: string, service: string) =>
  hmac(hmac(hmac(hmac('AWS4' + secret, day), region), service), 'aws4_request');

/** 요청 서명(SigV4) → Authorization 값. 헤더 이름은 소문자로 */
export function authorization(r: {
  method: string; path: string; query?: Record<string, string>; headers: Record<string, string>;
  payloadHash: string; date: string; region: string; service: string; keyId: string; secret: string;
}): string {
  const day = r.date.slice(0, 8), scope = `${day}/${r.region}/${r.service}/aws4_request`;
  const names = Object.keys(r.headers).sort();
  const canonical = [
    r.method,
    r.path,
    canonicalQuery(r.query),
    names.map(n => `${n}:${r.headers[n].trim()}\n`).join(''),
    names.join(';'),
    r.payloadHash,
  ].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', r.date, scope, sha256(canonical)].join('\n');
  const sig = createHmac('sha256', signingKey(r.secret, day, r.region, r.service)).update(toSign).digest('hex');
  return `AWS4-HMAC-SHA256 Credential=${r.keyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${sig}`;
}
const canonicalQuery = (q: Record<string, string> = {}) =>
  Object.keys(q).sort().map(k => `${enc(k)}=${enc(q[k])}`).join('&');

export function s3Client(c: S3Conf) {
  const host = `${c.bucket}.s3.${c.region}.amazonaws.com`;
  const origin = `https://${host}`;
  const keyPath = (key: string) => '/' + enc(key, true);

  async function call(method: string, key: string, query: Record<string, string> = {}, body?: Uint8Array, type?: string, extra: Record<string, string> = {}) {
    const date = amzDate();
    const headers: Record<string, string> = { host, 'x-amz-content-sha256': 'UNSIGNED-PAYLOAD', 'x-amz-date': date };
    if (type) headers['content-type'] = type;
    // x-amz- 로 시작하는 헤더는 S3 가 서명에 들어 있기를 요구해요 (예: 복사할 원본 x-amz-copy-source)
    for (const [k, v] of Object.entries(extra)) if (k.startsWith('x-amz-')) headers[k] = v;
    const auth = authorization({ method, path: keyPath(key), query, headers, payloadHash: 'UNSIGNED-PAYLOAD', date, region: c.region, service: 's3', keyId: c.keyId, secret: c.secret });
    const qs = canonicalQuery(query);
    const { host: _h, ...send } = headers;
    const res = await fetch(origin + keyPath(key) + (qs ? '?' + qs : ''), { method, headers: { ...send, ...extra, Authorization: auth }, body });
    if (!res.ok && res.status !== 404) throw new Error(`S3 ${method} ${key}: ${res.status} ${(await res.text()).slice(0, 300)}`);
    return res;
  }

  return {
    origin,
    async put(key: string, data: Uint8Array, type = 'application/octet-stream') {
      await call('PUT', key, {}, data, type);
    },
    async get(key: string): Promise<Buffer | null> {
      const r = await call('GET', key);
      return r.status === 404 ? null : Buffer.from(await r.arrayBuffer());
    },
    /** 파일 앞부분 n 바이트만 받기 (없으면 null) — 올라간 ZIP 이 진짜 zip 인지 확인할 때. 1GB 를 다 받지 않음 */
    async head(key: string, n: number): Promise<Buffer | null> {
      const r = await call('GET', key, {}, undefined, undefined, { range: `bytes=0-${n - 1}` });
      return r.status === 404 ? null : Buffer.from(await r.arrayBuffer()).subarray(0, n);
    },
    /** 파일 크기 (없으면 null) */
    async size(key: string): Promise<number | null> {
      const r = await call('HEAD', key);
      return r.status === 404 ? null : Number(r.headers.get('content-length'));
    },
    async del(key: string) {
      await call('DELETE', key);
    },
    /** 버킷 안에서 복사 (파일을 우리 서버로 받지 않음). 실패하면 200 이어도 본문에 Error 가 와서 그것까지 확인 */
    async copy(from: string, to: string) {
      const r = await call('PUT', to, {}, undefined, undefined, { 'x-amz-copy-source': `/${c.bucket}/${enc(from, true)}` });
      const xml = await r.text();
      if (r.status === 404 || !xml.includes('<CopyObjectResult')) throw new Error(`S3 복사 실패 ${from} → ${to}: ${r.status} ${xml.slice(0, 300)}`);
    },
    /** 접두어로 시작하는 파일 모두 지우기 (진단 자료 파기: uploads/<주문번호>/) */
    async delPrefix(prefix: string) {
      const xml = await (await call('GET', '', { 'list-type': '2', prefix: prefix.replace(/\/?$/, '/') })).text();
      for (const m of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) await call('DELETE', m[1].replace(/&amp;/g, '&'));
    },
    /** 브라우저가 S3로 바로 올리는 양식 (POST 정책). 파일 위치·최대 크기가 서명에 들어가 S3가 직접 거절해요 */
    uploadForm(key: string, maxBytes: number, ttlSec = 3600) {
      const now = new Date(), date = amzDate(now), day = date.slice(0, 8);
      const credential = `${c.keyId}/${day}/${c.region}/s3/aws4_request`;
      const policy = Buffer.from(JSON.stringify({
        expiration: new Date(now.getTime() + ttlSec * 1000).toISOString(),
        conditions: [
          { bucket: c.bucket }, { key }, ['content-length-range', 1, maxBytes],
          { success_action_status: '204' },
          { 'x-amz-algorithm': 'AWS4-HMAC-SHA256' }, { 'x-amz-credential': credential }, { 'x-amz-date': date },
        ],
      })).toString('base64');
      const signature = createHmac('sha256', signingKey(c.secret, day, c.region, 's3')).update(policy).digest('hex');
      return {
        url: origin + '/',
        fields: { key, success_action_status: '204', 'x-amz-algorithm': 'AWS4-HMAC-SHA256', 'x-amz-credential': credential, 'x-amz-date': date, policy, 'x-amz-signature': signature },
      };
    },
    /** 임시 링크 (기본 5분). openPdf 면 내려받지 않고 브라우저에서 PDF 로 열림 */
    downloadUrl(key: string, fileName: string, ttlSec = 300, openPdf = false) {
      const date = amzDate(), day = date.slice(0, 8);
      const query: Record<string, string> = {
        'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${c.keyId}/${day}/${c.region}/s3/aws4_request`,
        'X-Amz-Date': date, 'X-Amz-Expires': String(ttlSec), 'X-Amz-SignedHeaders': 'host',
        'response-content-disposition': `${openPdf ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        ...(openPdf ? { 'response-content-type': 'application/pdf' } : {}),
      };
      const auth = authorization({ method: 'GET', path: keyPath(key), query, headers: { host }, payloadHash: 'UNSIGNED-PAYLOAD', date, region: c.region, service: 's3', keyId: c.keyId, secret: c.secret });
      const sig = auth.slice(auth.indexOf('Signature=') + 10);
      return `${origin}${keyPath(key)}?${canonicalQuery(query)}&X-Amz-Signature=${sig}`;
    },
  };
}
