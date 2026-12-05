// Pages Functions 共用工具：JSON 响应、HMAC 令牌、输入清洗。
// 运行在 Cloudflare Workers 运行时（Web 标准 API，无 Node 依赖）。

const MAX_KILLS = 20000;
const MAX_DURATION = 7200;          // 单局最长 2 小时

export { MAX_KILLS, MAX_DURATION };
const TOKEN_TTL_MS = 60 * 60 * 1000; // 令牌 1 小时有效
const NAME_MAX = 12;
const RATE_GAP_MS = 4000;           // 同一 IP 两次提交最小间隔

// 榜单模式：survival=击杀榜，time=存活时长榜，challenge:<id>=挑战通关榜
const MODE_RE = /^(survival|time|challenge:(timed|glass|boss|heat|bounty|chaos))$/;

export function isValidMode(mode) {
  return typeof mode === 'string' && MODE_RE.test(mode);
}

// 各模式的排序规则（越靠前越好）
export function orderBy(mode) {
  if (mode === 'time') return 'duration DESC, kills DESC, updated_at ASC';
  if (mode.indexOf('challenge:') === 0) return 'duration ASC, kills DESC, updated_at ASC';
  return 'kills DESC, duration ASC, updated_at ASC';
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers
    }
  });
}

function b64url(bytes) {
  let s = '';
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmacKey(secret) {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signToken(payload, secret) {
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return body + '.' + b64url(sig);
}

export async function verifyToken(token, secret) {
  if (typeof token !== 'string' || token.length > 512) return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  try {
    const key = await hmacKey(secret);
    const raw = Uint8Array.from(atob(sig.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    const ok = await crypto.subtle.verify('HMAC', key, raw, new TextEncoder().encode(body));
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(
      Uint8Array.from(atob(body.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
    ));
    if (!payload || typeof payload.t !== 'number') return null;
    if (Date.now() - payload.t > TOKEN_TTL_MS) return null;
    return payload;
  } catch (err) {
    return null;
  }
}

export function cleanName(raw) {
  if (typeof raw !== 'string') return '';
  const s = raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/[<>]/g, '').trim();
  return Array.from(s).slice(0, NAME_MAX).join('');
}

export function cleanDevice(raw) {
  if (typeof raw !== 'string') return '';
  const s = raw.replace(/[^A-Za-z0-9_-]/g, '');
  return s.length >= 8 && s.length <= 64 ? s : '';
}

export function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown';
}

// 基础合理性校验：击杀数不可能超过时间允许的上限
export function plausible(kills, duration) {
  if (!Number.isInteger(kills) || !Number.isInteger(duration)) return false;
  if (kills < 0 || kills > MAX_KILLS) return false;
  if (duration < 1 || duration > MAX_DURATION) return false;
  // 后期满屏敌人也就每秒几个，这里给到 5 个/秒 + 60 的余量
  if (kills > duration * 5 + 60) return false;
  return true;
}

// 简易节流：同一 IP 4 秒内只允许一次写入
export async function throttled(env, request) {
  const ip = clientIp(request);
  const now = Date.now();
  try {
    const row = await env.DB.prepare('SELECT last_at FROM submit_log WHERE ip = ?').bind(ip).first();
    if (row && now - row.last_at < RATE_GAP_MS) return true;
    await env.DB.prepare(
      'INSERT INTO submit_log (ip, last_at) VALUES (?, ?) ON CONFLICT(ip) DO UPDATE SET last_at = excluded.last_at'
    ).bind(ip, now).run();
  } catch (err) {
    // 节流表异常不应阻断正常提交
    return false;
  }
  return false;
}