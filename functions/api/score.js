import { json, verifyToken, cleanName, cleanDevice, plausible, throttled } from './_shared.js';

// POST /api/score
// body: { token, device, name, kills, duration }
// 只保留每个设备的最好成绩（mode=survival）
export async function onRequestPost({ request, env }) {
  if (!env.SCORE_SECRET) return json({ ok: false, error: 'server_not_configured' }, 500);
  if (!env.DB) return json({ ok: false, error: 'db_not_configured' }, 500);

  let body;
  try {
    const text = await request.text();
    if (text.length > 2048) return json({ ok: false, error: 'payload_too_large' }, 413);
    body = JSON.parse(text);
  } catch (err) {
    return json({ ok: false, error: 'bad_json' }, 400);
  }

  const payload = await verifyToken(body && body.token, env.SCORE_SECRET);
  if (!payload) return json({ ok: false, error: 'bad_token' }, 403);

  const device = cleanDevice(body.device);
  const name = cleanName(body.name);
  const kills = Number(body.kills);
  const duration = Math.round(Number(body.duration));
  if (!device) return json({ ok: false, error: 'bad_device' }, 400);
  if (!name) return json({ ok: false, error: 'bad_name' }, 400);
  if (!plausible(kills, duration)) return json({ ok: false, error: 'implausible' }, 422);

  // 令牌签发后至少要有本局时长的一半，否则是把旧令牌拿来复用
  const ageSec = (Date.now() - payload.t) / 1000;
  if (duration > ageSec + 5) return json({ ok: false, error: 'bad_timing' }, 422);

  if (await throttled(env, request)) return json({ ok: false, error: 'too_fast' }, 429);

  const now = Date.now();
  try {
    await env.DB.prepare(
      `INSERT INTO scores (mode, device, name, kills, duration, created_at, updated_at)
       VALUES ('survival', ?, ?, ?, ?, ?, ?)
       ON CONFLICT(mode, device) DO UPDATE SET
         name = excluded.name,
         kills = excluded.kills,
         duration = excluded.duration,
         updated_at = excluded.updated_at
       WHERE excluded.kills > scores.kills`
    ).bind(device, name, kills, duration, now, now).run();
  } catch (err) {
    return json({ ok: false, error: 'db_error' }, 500);
  }

  let best = null;
  try {
    best = await env.DB.prepare(
      `SELECT name, kills, duration, updated_at FROM scores WHERE mode = 'survival' AND device = ?`
    ).bind(device).first();
  } catch (err) { /* 读取失败不影响提交结果 */ }

  let rank = null;
  if (best) {
    try {
      const row = await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM scores WHERE mode = 'survival' AND (kills > ? OR (kills = ? AND duration < ?))`
      ).bind(best.kills, best.kills, best.duration).first();
      rank = (row && row.n ? row.n : 0) + 1;
    } catch (err) { /* 排名算不出就留空 */ }
  }

  return json({ ok: true, best: best || null, rank });
}