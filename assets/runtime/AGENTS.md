# 目录索引：assets\runtime

## 本目录功能

- 运行时道具与裂纹/色相叠加素材目录（非 warm 基路径与部分共享纹理）。
- **代际定位**：**混合（部分重映射 + 部分待裁决）**。`alchemy-fan-v1.webp`、`delivery-tray-v1.webp`、`herb-parcel-v1.webp` 在 warm 模式下由 `AlchemyWarmProps.resolve` 重映射至 `assets/warm-cinnabar/props/`；`furnace-v1.webp` 在 warm 模式下由 `alchemy-assets.js:69` 跳过加载（待 P3 裁决基路径去留）。详情见 `docs/资产代际与路由说明.md`。

## 子目录

- 无。

## 文件索引

- `alchemy-fan-v1.webp` / `delivery-tray-v1.webp` / `herb-parcel-v1.webp`：非 warm 道具基路径（warm 重映射至 `assets/warm-cinnabar/props/`）。
- `furnace-v1.webp`：非 warm 丹炉兜底图（warm 模式下跳过）。
- `color-04-brown.webp` / `color-06-olive.webp` / `color-07-slate.webp`：丹药色相叠加纹理。
- `crack-01-single.webp` ~ `crack-06-traverse.webp`：丹药裂纹叠加纹理。
- `manifest.json`：运行时素材清单。
