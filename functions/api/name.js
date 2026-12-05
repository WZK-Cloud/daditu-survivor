import { json, verifyToken, cleanName, cleanDevice } from './_shared.js';

// POST /api/name
// body: { token, device, name }
// 只改自己那一行的昵称，不产生新成绩；没有成绩时返回 updated: 0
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
  if (!device) return json({ ok: false, error: 'bad_device' }, 400);
  if (!name) return json({ ok: false, error: 'bad_name' }, 400);

  // 昵称是按设备走的：一次改掉这个设备在所有榜单里的名字
    try {
    const res = await env.DB.prepare(
      `UPDATE scores SET name = ?, updated_at = ?
        WHERE device = ?`
    ).bind(name, Date.now(), device).run();
    const changed = (res && res.meta && res.meta.changes) || (res && res.changes) || 0;
    return json({ ok: true, name, updated: changed });
  } catch (err) {
    return json({ ok: false, error: 'db_error' }, 500);
  }
}