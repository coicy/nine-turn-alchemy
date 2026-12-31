# 音频目录说明（`assets/audio/`）

当前正式运行时（本地 HTTP / 线上环境）已在 `spot-juice.js` 的 `AVAILABLE_AUDIO_FILES` 中启用 **21 条正式 `.ogg` 音频**（8 条原创物理建模高光 SFX + 9 条来自 `D:\AudioLib` Sonniss #GameAudioGDC 2026 商业免版税实录 + 4 条物理建模非弦类器物与钟磬成品，均无需署名，来源、切片区间与许可明细见 `LICENSE_AUDIT.json`）。整体采用「核心炼丹热区走方案 B 乐理 + 经营与器物冷区走方案 A 纯器物拟音」分工。通过 `file://` 直接打开或网络加载失败时，运行时自动回退到内置 WebAudio 合成，无报错。

## 已上线正式 `.ogg`（21 槽，共 353.1 KB）

### A. 原创物理建模合成高光 SFX（8 槽，62.5 KB）

| `kind` | 文件 | 来源轮次 | 大小 | 播放增益 (`SAMPLE_PLAYBACK_GAIN`) |
|---|---|---|---|---|
| `start` | `furnace_start.ogg` | `render_7` | 6.1 KB | `0.23` |
| `damage` | `pill_crack.ogg` | `render_8` | 5.5 KB | `0.22` |
| `explode` | `furnace_explode.ogg` | `render_5` | 10.5 KB | `0.34` |
| `protect` | `bronze_protect.ogg` | `render_7` | 7.8 KB | `0.28` |
| `ritual_ready` | `bell_ritual.ogg` | `render_8` | 10.4 KB | `0.28` |
| `inspector_warn` | `drum_inspector.ogg` | `render_5` | 11.3 KB | `0.19` |
| `stamp` | `seal_stamp.ogg` | `render_5` | 5.2 KB | `0.18` |
| `collect` | `pill_jar.ogg` | `render_5` | 5.8 KB | `0.29` |

### B. Sonniss #GameAudioGDC 2026 真实器物与环境实录（9 槽，254.2 KB）

| `kind` | 文件 | 原素材来源 | 大小 | 播放增益 |
|---|---|---|---|---|
| `sell` | `coins_sell.ogg` | `Foley Coin Flip Single Fast.wav`（大额 `>=500` 钱叠第二枚硬币） | 12.1 KB | `0.48` |
| `equip_tool` | `equip_tool.ogg` | `OBJLug_Case_Closed06_InMotionAudio_InstrumentCase.wav`（`0.000~0.115s` 单声落锁，去掉 `0.18s` 多余回弹） | 5.2 KB | `0.25` |
| `paper` | `paper_turn.ogg` | `Encyclopedia Glossy Page Turn Muted.wav`（`0.03~0.44s` 完整自然起止） | 8.3 KB | `0.18` |
| `rush_start` | `rush_start.ogg` | `FIREWhsh_Whoosh Fire Deep Growl...`（`0.16~0.90s`） | 11.3 KB | `0.25` |
| `day_turn` | `day_turn.ogg` | `04 Church Bells, Near Distance...`（`1.60~2.68s` 单敲） | 13.5 KB | `0.30` |
| `ambience` | `amb_hearth_loop.ogg` | `24 Campfire, Dropping Fresh Pine Branches...`（`51~69s` 等功率交叉淡化 16.5s 无缝循环） | 184.8 KB | `AMBIENCE_SAMPLE_GAIN = 0.13` |
| `guqin_note` | `guqin_note.ogg` | `UIMisc_Xylophone Ringtone 2` 第 3 音纯硬木单音（`E6=1320.3Hz`）：按方案 B 驱动 `step`/`fan`（D 羽/徵锚点微摆随风险收紧）、`big`（`D5+A5` 纯五度合击）、`relay`/`milestone`/`ending_win` | 5.7 KB | `0.28`（带分场景柔和低通） |
| `upgrade` | `upgrade.ogg` | 方案 A 纯木工置办：`WEAPBlnt_Spear And Stick Impact` + `OBJLug_Case_Closed06`（硬木榫卯与门匾落位，零旋律） | 7.3 KB | `0.34` |
| `artifact_offer` | `artifact_offer.ogg` | 方案 A 干脆器物开匣：`Antique Suitcase` 扣锁（`0.654~0.834s`）+ 短促 `CLOTHFlp` 翻盖（`0.085~0.195s`，`0.21s` 无金属与拖尾，零旋律） | 6.0 KB | `0.25` |

### C. 物理建模非弦类器物/钟磬成品（4 槽，36.4 KB，原创无署名依赖）

| `kind` | 文件 | 用途与构成 | 大小 | 播放增益 |
|---|---|---|---|---|
| `jade_qing_note` | `jade_qing_note.ogg` | 青玉磬单音底座（定音 `G4=392Hz`）：按方案 B 驱动 `node`（慢拍下行归元 `A4→E4→D4`）、`big` 低音 `D4` 托底与高险 `E4` 暗影 | 11.3 KB | `0.38` |
| `ui_deny` | `ui_deny.ogg` | 操作受阻与钱不够：紫檀木梆克制双顿音（`0.17s`） | 5.2 KB | `0.21` |
| `ui_click` | `ui_click.ogg` | 通用界面点击：极短温润木子轻叩（`0.06s`） | 4.5 KB | `0.15` |
| `immortal_pill` | `immortal_pill.ogg` | 长生仙丹：物理古铜钟深鸣 + 五声青玉磬上行（`1.55s`） | 15.4 KB | `0.34` |

- `spot-juice.js` 采用四级分层混音（轻交互 `-30～-27 dB` < 高频动作 `-26～-24.8 dB` < 中高光 `-24～-23 dB` < 仪式/危机 `-22.8～-21.8 dB`），`AMBIENCE_SAMPLE_GAIN = 0.13`、`BGM_BUS_GAIN = 0.12`。
- 日常背景音乐 `bgm_daily.ogg` 仍为唯一待补音频缺口（未登记，开关打开时安全静音无 404）。
- `candidates/`：保留前 8 槽 × 3 变体共 24 条原创合成候选 `.ogg`（见 `candidates/LICENSE_AUDIT.json`）。
