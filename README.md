# 大地图幸存者 · Survivor

单文件 HTML 生存射击小游戏，纯前端、无后端、无构建步骤。直接打开 `index.html` 即可游玩。

## 玩法

- 移动躲避、自动索敌，击杀敌人掉落经验，升级时选强化
- 14 把武器（大剑 / 双刀 / 长矛 / 战锤 / 回旋镖 / 棒球棍 / 喷火器 / 手枪 / 弓 / 镰刀 / 拳套 / 长鞭 / 流星锤 / 霰弹枪）
- 18 种敌人，含冲锋兽、喷吐者、跃行者等新单位
- 升级路线预设：自由 / 爆发 / 生存 / 疾风
- 三首背景音乐，可在设置中切换
- 手柄全面支持：十字键或左摇杆选择选项，A 确认，B 返回/打开游戏列表，LB/RB 切页签

## 键盘操作

空格 攻击 · C 突刺 · Q 旋风 · E 闪现 · F 护盾 · V 减速 · R 仙人形态

## 文件结构

```
index.html    游戏本体（HTML/CSS/JS 全部内联）
music.m4a     背景音乐 1、2
music2.mp3    背景音乐 3
_headers      Cloudflare Pages 缓存策略
```

## 部署

托管在 Cloudflare Pages，由 GitHub 仓库自动构建发布：

- Build command：留空
- Build output directory：`/`
- 音频文件较大，已在 `_headers` 中设置长缓存，首次加载后可离线复用

## 本地运行

双击 `index.html`，或在目录内启动任意静态服务器：

```bash
npx serve .
```