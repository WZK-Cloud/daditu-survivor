import { json, signToken } from './_shared.js';

// GET /api/token —— 开局时领一枚一次性令牌，死亡提交成绩时带回来
export async function onRequestGet({ env }) {
  if (!env.SCORE_SECRET) {
    return json({ ok: false, error: 'server_not_configured' }, 500);
  }
  const token = await signToken({ t: Date.now(), n: crypto.randomUUID() }, env.SCORE_SECRET);
  return json({ ok: true, token });
}

export async function onRequestPost(ctx) {
  return onRequestGet(ctx);
}