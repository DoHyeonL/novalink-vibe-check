// 요청 본문(JSON) 읽기. 모든 라우트가 이것만 써요.
import type { Context } from 'hono';

/** JSON 객체일 때만 그대로, 비었거나 깨졌거나 객체가 아니면(null·배열·숫자) 빈 객체.
    c.req.json() 은 본문이 null 이면 오류 없이 null 을 돌려줘서, 그대로 b.email 을 읽으면 500 오류 + 운영자 오류 메일이 났어요.
    빈 객체면 각 칸 검사에서 "입력해 주세요"(400)로 끝나요 */
export async function body(c: Context): Promise<Record<string, any>> {
  const v: unknown = await c.req.json().catch(() => null);
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
