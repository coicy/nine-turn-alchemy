# 炉前试炼入口

本目录保存基于正式炉前界面的实验补丁。由 `node build.cjs` 读取当前正式入口与源码，生成本目录的 `index.html` 和 `trial-bundle.js`，不写回正式入口。资源、美术与基础样式沿用正式版路径。修改实验时改源文件并重新生成，`node build.cjs --check` 核对生成结果。
