# 大地图幸存者 · Survivor

单文件 HTML 生存射击小游戏。游戏本体纯前端、无构建步骤，双击 `index.html` 即可游玩；击杀榜需要 Cloudflare Pages Functions + D1（未部署时自动降级为离线提示，不影响游戏）。

## 玩法

- 移动躲避、自动索敌，击杀敌人掉落经验，升级时选强化
- 14 把武器（大剑 / 双刀 / 长矛 / 战锤 / 回旋镖 / 棒球棍 / 喷火器 / 手枪 / 弓 / 镰刀 / 拳套 / 长鞭 / 流星锤 / 霰弹枪）
- 18 种敌人，含冲锋兽、喷吐者、跃行者等新单位
- 升级路线预设：自由 / 爆发 / 生存 / 疾风
- 三首背景音乐，可在设置中切换
- 手柄全面支持：十字键或左摇杆选择选项，A 确认，B 返回/打开游戏列表，LB/RB 切页签
- 击杀榜：生存模式单局最高击杀，前 50 名（需部署后端）

## 键盘操作

空格 攻击 · C 突刺 · Q 旋风 · E 闪现 · F 护盾 · V 减速 · R 仙人形态

## 文件结构

```
index.html          游戏本体（HTML/CSS/JS 全部内联）
music.m4a           背景音乐 1、2
music2.mp3          背景音乐 3
_headers            Cloudflare Pages 缓存策略
functions/api/      排行榜接口（Pages Functions）
  token.js          GET  /api/token        开局领取签名令牌
  score.js          POST /api/score        提交成绩（服务端校验）
  leaderboard.js    GET  /api/leaderboard  前 50 名 + 自己的名次
  _shared.js        共用工具（HMAC 签名、输入清洗、节流）
schema.sql          D1 建表语句
```

## 部署

托管在 Cloudflare Pages，由 GitHub 仓库自动构建发布：

- Build command：留空
- Build output directory：`/`
- 音频文件较大，已在 `_headers` 中设置长缓存，首次加载后可离线复用
- 也可以绕过 GitHub 直接上传（会同时打包 `functions/`）：

  ```bash
  npx wrangler pages deploy . --project-name daditu-survivor --branch main
  ```

### 开启击杀榜（一次性配置）

1. 建库并拿到 `database_id`：

   ```bash
   npx wrangler d1 create daditu-leaderboard
   ```

2. 建表：

   ```bash
   npx wrangler d1 execute daditu-leaderboard --remote --file=./schema.sql
   ```

3. 在 Cloudflare 控制台 → Pages 项目 → Settings → Functions → **D1 database bindings**：
   变量名填 `DB`，选择刚建的 `daditu-leaderboard`。

4. 同一页面的 **Environment variables** 里加一个加密变量 `SCORE_SECRET`，
   值随便一串长随机字符（用于给成绩令牌签名，泄露等于失去防伪能力）。

5. 重新部署一次 Pages，`/api/leaderboard` 能返回 `{"ok":true,...}` 就说明通了。

### 当前状态（2026-12-05 已完成配置）

- D1 库：`daditu-leaderboard`（id `03b245be-858f-45e7-b7ca-b27826de2553`，表 `scores` / `submit_log` 已建）
- Pages 项目 `daditu-survivor` 生产环境已绑定变量 `DB`，并已写入加密变量 `SCORE_SECRET`
- 线上验证：`/api/token` 200、`/api/score` 提交成功、`/api/leaderboard` 返回 `{"ok":true,...}`

⚠️ GitHub 仓库里目前还没有 `functions/` 这一层。如果以后由 GitHub 自动构建发布，会用仓库里的旧 `index.html` 覆盖线上，并把 Functions 冲掉导致榜单失效。二选一：把 `functions/`、`schema.sql` 也提交进仓库，或继续用上面的 `wrangler pages deploy` 直传。

未配置时：游戏照常运行，榜单面板显示「排行榜需要联网，部署到线上后即可使用」。

### 榜单的防作弊边界

- 服务端用 `SCORE_SECRET` 对开局令牌做 HMAC 签名，伪造令牌直接 403
- 校验击杀数不超过本局时长允许的上限（5 杀/秒 + 60 余量），并核对令牌签发时间不早于本局时长
- 同一 IP 4 秒内只能提交一次；每台设备只保留历史最好成绩
- 说明：这是「提高造假成本」，不是绝对安全——前端产生的数值理论上仍可被构造，公开榜若被恶意刷榜，删库或加 Turnstile 是后续手段

## 本地运行

双击 `index.html`（此时没有后端，榜单为离线态），或在目录内启动任意静态服务器：

```bash
npx serve .
```

需要连后端联调时：

```bash
npx wrangler pages dev . --d1=DB
```