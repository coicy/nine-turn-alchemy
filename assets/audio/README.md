# 音频采样清单与接入说明（`assets/audio/`）

本目录用于存放《九转丹坊》现货版的真实外置音频采样。系统采用「**采样优先 + 器物化程序合成无缝兜底**」架构，未提供或未登记外置文件时会自动使用 Web Audio 合成音色，不产生任何 404 或 `file://` CORS 报错。

## 1. 采样槽位与文件清单

| 引擎事件名 (`kind`) | 推荐文件名 | 音效内容说明 | 建议时长 |
| --- | --- | --- | --- |
| `start` | `furnace_start.ogg` | 掀青铜炉盖 + 药包落炉闷响 | ~0.6s |
| `damage` | `pill_crack.ogg` | 瓷胎 / 陶片细裂脆响 | ~0.35s |
| `explode` | `furnace_explode.ogg` | 闷雷炸炉 + 铜盖翻动 + 炭灰散落 | ~1.1s |
| `protect` | `bronze_protect.ogg` | 青铜镇炉钟厚重余震 | ~0.9s |
| `ritual_ready` | `bell_ritual.ogg` | 护炉符满 9/9 清脆金铃摇响 | ~0.8s |
| `immortal_pill` | `bell_immortal.ogg` | 50 转长生仙丹出炉古钟长鸣 | ~1.8s |
| `inspector_warn` | `drum_inspector.ogg` | 第 12 天丹会执事 / 第 18 天宫使堂鼓木鱼 | ~0.9s |
| `sell` | `coins_sell.ogg` | 真实铜钱清脆碰撞落袋 | ~0.6s |
| `stamp` | `seal_stamp.ogg` | 木印重压宣纸盖章 | ~0.4s |
| `collect` | `pill_jar.ogg` | 丹丸落入青瓷瓶清脆滚动 | ~0.45s |
| `bgm` | `bgm_daily.ogg` | 日常经营古琴 / 茶寮环境淡循环 BGM | ~30–45s |

## 2. 编码格式与包体预算

- **编码格式**：优先使用 **单声道 OGG Vorbis**（44.1 kHz / 48 kHz，约 48–96 kbps，短瞬态音效可降至 48–64 kbps）；若浏览器不支持 OGG 或仅提供 MP3，可搭配 `.mp3` 回退。
- **包体预算**：上述 10 条核心音效 + 1 条日常 BGM 合计总大小建议控制在 **≤ 450 KB**（确保首屏及移动端流式加载零压力）。
- **响度规范**：峰值留出 `-3 dBFS` 左右余量，已内置总线压缩器防连点爆音。

## 3. 放入采样后的启用方法（`AVAILABLE_AUDIO_FILES`）

`spot-juice.js` 默认维护空的激活表：

```js
const AVAILABLE_AUDIO_FILES = {};
```

引擎只会对**明确登记**的键发起 `fetch()`；未登记的键以及 `file://` 本地直接打开时，一律走纯程序化兜底合成，避免发出无效网络请求。

将音频文件放入本目录后，按需二选一启用：

1. **直接编辑 `spot-juice.js` 中的 `AVAILABLE_AUDIO_FILES`**，然后运行 `node build-bundle.cjs` 重新打包：
   ```js
   const AVAILABLE_AUDIO_FILES = {
     start: 'furnace_start.ogg',
     sell: ['coins_sell.ogg', 'coins_sell.mp3'],
     immortal_pill: true, // 自动映射到 AUDIO_FILE_DEFAULTS 中的 bell_immortal.ogg
     bgm: 'bgm_daily.ogg'
   };
   ```
2. **外部脚本热覆盖**（在加载 `bundle.js` 前挂载全局对象）：
   ```html
   <script>
     window.AlchemyAudioFiles = {
       start: 'furnace_start.ogg',
       bgm: 'bgm_daily.ogg'
     };
   </script>
   ```
