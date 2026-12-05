import { json, cleanDevice, isValidMode } from './_shared.js';

// GET /api/leaderboard?mode=survival&range=all|week&device=xxx
// 返回对应榜单前 50、本人最好成绩与名次；mine 标记哪一行是自己
function orderSql(mode, timeCol) {
  if (mode === 'time') return `duration DESC, kills DESC${timeCol ? ', ' + timeCol + ' ASC' : ''}`;
  if (mode.indexOf('challenge:') === 0) return `duration ASC, kills DESC${timeCol ? ', ' + timeCol + ' ASC' : ''}`;
  return `kills DESC, duration ASC${timeCol ? ', ' + timeCol + ' ASC' : ''}`;
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ ok: false, error: 'db_not_configured' }, 500);

  const url = new URL(request.url);
  const device = cleanDevice(url.searchParams.get('device') || '');
  const mode = url.searchParams.get('mode') || 'survival';
  const range = url.searchParams.get('range') === 'week' ? 'week' : 'all';
  if (!isValidMode(mode)) return json({ ok: false, error: 'bad_mode' }, 400);

  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  let rows = { results: [] };
  try {
    if (range === 'week') {
      // 最近 7 天里，每台设备只取它最好的一局
      rows = await env.DB.prepare(
        `SELECT device, name, kills, duration FROM (
           SELECT device, name, kills, duration,
                  ROW_NUMBER() OVER (PARTITION BY device ORDER BY ${orderSql(mode, 'created_at')}) AS rn
             FROM runs
            WHERE mode = ? AND created_at >= ?
         ) WHERE rn = 1
         ORDER BY ${orderSql(mode, '')}
         LIMIT 500`
      ).bind(mode, weekAgo).all();
    } else {
      rows = await env.DB.prepare(
        `SELECT device, name, kills, duration
           FROM scores
          WHERE mode = ?
          ORDER BY ${orderSql(mode, 'updated_at')}
          LIMIT 500`
      ).bind(mode).all();
    }
  } catch (err) {
    return json({ ok: false, error: 'db_error' }, 500);
  }

  // 改名只改 scores 里的当前名字，历史 runs 里是旧名字，这里统一覆盖成最新昵称
  const nameMap = new Map();
  try {
    const all = await env.DB.prepare('SELECT device, name FROM scores').all();
    (all.results || []).forEach(r => nameMap.set(r.device, r.name));
  } catch (err) { /* 拿不到就沿用行里的名字 */ }

  const list = (rows.results || []).map(r => ({
    device: r.device,
    name: nameMap.get(r.device) || r.name,
    kills: r.kills,
    duration: r.duration
  }));

  const entries = list.slice(0, 50).map((r, i) => ({
    rank: i + 1,
    name: r.name,
    kills: r.kills,
    duration: r.duration,
    mine: !!(device && r.device === device)
  }));

  let me = null;
  if (device) {
    const idx = list.findIndex(r => r.device === device);
    if (idx >= 0) {
      me = { rank: idx + 1, name: list[idx].name, kills: list[idx].kills, duration: list[idx].duration };
    }
  }

  return json({ ok: true, mode, range, entries, me, total: entries.length });
}