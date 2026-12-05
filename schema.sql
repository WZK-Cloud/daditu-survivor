-- 大地图幸存者 · 排行榜数据库
-- 用法：npx wrangler d1 execute daditu-leaderboard --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS scores (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  mode       TEXT    NOT NULL DEFAULT 'survival',
  device     TEXT    NOT NULL,
  name       TEXT    NOT NULL,
  kills      INTEGER NOT NULL,
  duration   INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (mode, device)
);

CREATE INDEX IF NOT EXISTS idx_scores_board ON scores (mode, kills DESC, duration ASC);

-- 同一 IP 的提交节流（只保留最近一条）
CREATE TABLE IF NOT EXISTS submit_log (
  ip      TEXT PRIMARY KEY,
  last_at INTEGER NOT NULL
);

-- 每局明细：周榜按最近 7 天统计，同时保留历史最高分轨迹
CREATE TABLE IF NOT EXISTS runs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  mode       TEXT    NOT NULL,
  device     TEXT    NOT NULL,
  name       TEXT    NOT NULL,
  kills      INTEGER NOT NULL,
  duration   INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_runs_week ON runs (mode, created_at);
CREATE INDEX IF NOT EXISTS idx_runs_device ON runs (mode, device);