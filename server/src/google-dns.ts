/* Google API(Firestore 등) 주소만 다른 DNS 로 찾기 — 이 진단 서버 프로세스 안에서만 적용
   왜: 카페24 서버의 기본 DNS 는 *.googleapis.com 을 미국 쪽 주소로 알려 줘서 Firestore 한 번 읽는 데 약 375ms 가 걸림.
       KT DNS(168.126.63.1)는 국내 Google 주소를 알려 줘서 약 20ms (2026.12.09 서버에서 측정).
       서버 전체 DNS 를 바꾸면 같은 서버의 공홈·행사 사이트에도 영향이 가서, 이 프로세스의 Google 주소 찾기만 바꿈.
   켜기: .env 에 GOOGLE_DNS=168.126.63.1,8.8.8.8 (비우면 아무것도 안 함). 실패하면 원래 방식으로 찾음.
   Firestore(gRPC)는 dns.promises.lookup 을 부를 때마다 이 함수를 쓰므로, firebase-admin 보다 먼저 불러와야 함(index.ts 첫 줄) */
import dns from 'node:dns';

const servers = (process.env.GOOGLE_DNS || '').split(',').map(s => s.trim()).filter(Boolean);

if (servers.length) {
  const resolver = new dns.promises.Resolver({ timeout: 1500, tries: 1 });
  resolver.setServers(servers);
  const original = dns.promises.lookup;
  const patched = async (host: string, opts?: dns.LookupOptions | number) => {
    const o = typeof opts === 'object' ? opts : {};
    if (host.endsWith('.googleapis.com') && o.family !== 6) {
      try {
        const a = await resolver.resolve4(host);
        if (a.length) return o.all ? a.map(address => ({ address, family: 4 })) : { address: a[0], family: 4 };
      } catch {
        /* 원래 방식으로 */
      }
    }
    return original(host, opts as dns.LookupOptions);
  };
  dns.promises.lookup = patched as typeof dns.promises.lookup;
}
