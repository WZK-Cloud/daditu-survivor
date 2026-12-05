import { json, cleanDevice } from './_shared.js';

// GET /api/leaderboard?device=xxx
// 返回生存模式击杀榜前 50，以及该设备自己的最好成绩
export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ ok: false, error: 'db_not_configured' }, 500);

  const url = new URL(request.url);
  const device = cleanDevice(url.searchParams.get('device') || '');

  let rows = { results: [] };
  try {
    rows = await env.DB.prepare(
      `SELECT name, kills, duration, updated_at
         FROM scores
        WHERE mode = 'survival'
        ORDER BY kills DESC, duration ASC, updated_at ASC
        LIMIT 50`
    ).all();
  } catch (err) {
    return json({ ok: false, error: 'db_error' }, 500);
  }

  const entries = (rows.results || []).map((r, i) => ({
    rank: i + 1,
    name: r.name,
    kills: r.kills,
    duration: r.duration
  }));

  let me = null;
  if (device) {
    try {
      const row = await env.DB.prepare(
        `SELECT name, kills, duration FROM scores WHERE mode = 'survival' AND device = ?`
      ).bind(device).first();
      if (row) {
        const ahead = await env.DB.prepare(
          `SELECT COUNT(*) AS n FROM scores WHERE mode = 'survival' AND (kills > ? OR (kills = ? AND duration < ?))`
        ).bind(row.kills, row.kills, row.duration).first();
        me = { rank: (ahead && ahead.n ? ahead.n : 0) + 1, name: row.name, kills: row.kills, duration: row.duration };
      }
    } catch (err) { /* 个人成绩读取失败时忽略 */ }
  }

  return json({ ok: true, entries, me, total: entries.length });
}