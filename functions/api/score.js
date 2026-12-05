import {
  json, verifyToken, cleanName, cleanDevice, plausible, throttled, isValidMode, orderBy,
  MAX_KILLS, MAX_DURATION
} from './_shared.js';

// POST /api/score
// body: { token, device, name, mode?, kills, duration, cleared? }
//   mode 缺省 = survival（生存模式击杀）
//   time            = 生存模式存活时长（服务端在 survival 提交时顺带写入，无需单独调用）
//   challenge:xxx   = 挑战通关，需 cleared=true，duration 为通关用时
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
  const mode = typeof body.mode === 'string' ? body.mode : 'survival';
  const rankOrder = orderBy(mode);
  const kills = Math.round(Number(body.kills) || 0);
  const duration = Math.round(Number(body.duration) || 0);

  if (!device) return json({ ok: false, error: 'bad_device' }, 400);
  if (!name) return json({ ok: false, error: 'bad_name' }, 400);
  if (!isValidMode(mode)) return json({ ok: false, error: 'bad_mode' }, 400);

  // 各模式的合理性校验
  if (mode === 'time') {
    if (!Number.isInteger(duration) || duration < 1 || duration > MAX_DURATION) {
      return json({ ok: false, error: 'implausible' }, 422);
    }
  } else if (mode.indexOf('challenge:') === 0) {
    if (body.cleared !== true) return json({ ok: false, error: 'not_cleared' }, 400);
    if (!Number.isInteger(duration) || duration < 1 || duration > MAX_DURATION) {
      return json({ ok: false, error: 'implausible' }, 422);
    }
  } else if (!plausible(kills, duration)) {
    return json({ ok: false, error: 'implausible' }, 422);
  }
  if (kills > MAX_KILLS) return json({ ok: false, error: 'implausible' }, 422);

  // 令牌签发后至少要有本局时长的一半，否则是把旧令牌拿来复用
  const ageSec = (Date.now() - payload.t) / 1000;
  if (duration > ageSec + 5) return json({ ok: false, error: 'bad_timing' }, 422);

  if (await throttled(env, request)) return json({ ok: false, error: 'too_fast' }, 429);

  const now = Date.now();

  // 只有新成绩更好才覆盖（与 orderBy 保持一致）
  let better;
  if (rankOrder.indexOf('duration DESC') === 0) {
    better = 'excluded.duration > scores.duration';
  } else if (rankOrder.indexOf('duration ASC') === 0) {
    better = 'excluded.duration < scores.duration';
  } else {
    better = 'excluded.kills > scores.kills OR (excluded.kills = scores.kills AND excluded.duration < scores.duration)';
  }

  async function upsertScore(m, k, d) {
    await env.DB.prepare(
      `INSERT INTO scores (mode, device, name, kills, duration, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(mode, device) DO UPDATE SET
         name = excluded.name,
         kills = excluded.kills,
         duration = excluded.duration,
         updated_at = excluded.updated_at
       WHERE ${better}`
    ).bind(m, device, name, k, d, now, now).run();
  }

  try {
    await upsertScore(mode, kills, duration);
    // 生存模式的每一局也是「存活时长榜」的成绩，服务端顺势写一条
    if (mode === 'survival') await upsertScore('time', kills, duration);
    // 明细表：周榜靠它统计最近 7 天
    await env.DB.prepare(
      `INSERT INTO runs (mode, device, name, kills, duration, created_at) VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(mode, device, name, kills, duration, now).run();
  } catch (err) {
    return json({ ok: false, error: 'db_error' }, 500);
  }

  let best = null, rank = null;
  try {
    best = await env.DB.prepare(
      `SELECT name, kills, duration, updated_at FROM scores WHERE mode = ? AND device = ?`
    ).bind(mode, device).first();
  } catch (err) { /* 读取失败不影响写入 */ }

  if (best) {
    try {
      let cmp;
      if (rankOrder.indexOf('duration DESC') === 0) cmp = 'duration > ?';
      else if (rankOrder.indexOf('duration ASC') === 0) cmp = 'duration < ?';
      else cmp = '(kills > ? OR (kills = ? AND duration < ?))';
      const stmt = env.DB.prepare(`SELECT COUNT(*) AS n FROM scores WHERE mode = ? AND ${cmp}`);
      const row = rankOrder.indexOf('duration ') === 0
        ? await stmt.bind(mode, best.duration).first()
        : await stmt.bind(mode, best.kills, best.kills, best.duration).first();
      rank = (row && row.n ? row.n : 0) + 1;
    } catch (err) { /* 排名算不出就留空 */ }
  }

  return json({ ok: true, mode, best: best || null, rank });
}