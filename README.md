# Huawei2Fit

一个本地运行的桌面小工具：批量浏览华为运动健康隐私中心导出的运动 JSON，并把活动转换为标准 FIT 文件。基于 **Tauri 2 + React + Ant Design + Rust**，内置浅色与深色两套主题。

所有解析和转换都在本机完成，不上传文件，也不包含遥测。示例数据和截图均为合成数据。

![活动库界面](docs/screenshots/library.png)

<details>
<summary>更多界面</summary>

![空状态](docs/screenshots/empty.png)

![转换结果](docs/screenshots/convert.png)

![深色模式](docs/screenshots/dark.png)

</details>

## 能做什么

- 选择单个/多个 JSON 文件，或直接选择解压后的文件夹；支持把文件或文件夹拖进窗口。
- 自动识别一个文件里的多条运动，列表可按运动类型筛选、按关键词搜索、多选。
- 查看运动摘要、GPS 轨迹示意图、心率、配速/速度、海拔、步频/踏频、跑步动态和功率时间序列，以及血氧、公里分段、坡段和运动后恢复心率。
- 将选中的活动或全部活动批量转换为 FIT，每个活动一个文件，并给出逐项结果。
- 重复导入相同文件会替换旧记录而不是产生重复项；单个文件或单条记录失败不会中断整批任务。
- 右上角的日月开关可随时切换浅色/深色主题；第一次启动跟随系统，之后记住手动选择，并在 Tauri 中同步原生窗口外观。

## 如何取得数据

在华为运动健康中前往隐私中心申请数据，下载并**解压**华为返回的压缩包，然后在本工具中选择解压后的文件夹即可；通常包含 `Motion path detail data & description/motion path detail data.json`。本工具不会解压 ZIP，也不会处理带密码的压缩包。

## 支持的数据格式

解析器按公开实现中出现的华为隐私中心格式编写，并对字段做了容错：

| 格式 | 识别方式 |
| --- | --- |
| 2020 年后的 `attribute` 格式 | `sportType` + `attribute`（内含 HiTrack 文本，可选 `&&HW_EXT_TRACK_SIMPLIFY@is` 摘要 JSON） |
| 2026 年格式 | `subType`（或 `sportType`）+ `detailData` + `summaryData` |
| 更早的嵌套格式 | `recordDay` + `motionPathData[]` |

2026 年导出的顶层 `subType` 是粗分类运动编号（与旧格式顶层 `sportType` 同义），`summaryData.sportType` 是细分编号（例如顶层 `subType=4` 对应摘要 `sportType=258`）。解析时优先使用顶层 `subType`，缺失时才按已知对应关系把摘要中的细分编号转换为粗分类编号。

顶层数组、单个运动对象、旧格式的日期包装对象都可以。目录里不包含运动记录的合法 JSON 会被安静忽略；损坏的 JSON、无法读取的文件会出现在“导入报告”里。

部分华为导出在 `partTimeMap` 中包含不带引号的键，导致 JSON 不合法；工具会在标准解析失败时只清空该无用属性后重试。

HiTrack 记录映射：

- `lbs`：GPS 位置；`lat=90;lon=-80` 识别为暂停标记。
- `h-r`：心率。
- `rs`：速度，源单位分米/秒，转换为米/秒。
- `alt` / `alti`：海拔。
- `cad`：骑行等运动的踏频；整条记录全为 0 时视为没有可用踏频数据。
- `s-r`：跑步/步行/徒步的步频（步/分）；0 是停步或休息时的有效值，若同时存在正的步频采样会保留；游泳中用于分段的负值会忽略。
- `rp`：跑步动态。读取 `gct` 触地时间（毫秒）、`vo` 垂直振幅（厘米）、`gtb` 左脚触地平衡（百分比，右脚 = 100 − 左脚）以及 `vr` 垂直步幅比；缺失值 -1 / -101 不写入。`vr` 实际为 -1 时，工具在同时有垂直振幅、速度和步频的采样上用“垂直振幅 ÷ 步幅”估算，并在界面标为估算值。
- `pow`：功率（瓦特），如骑行功率；整条记录全为 0 时视为没有功率数据。
- `scp`：跳绳速度（个/分钟）；0 表示停止跳跃，存在正值时保留，整条全为零才视为无数据。
- `sec`：公里分段摘要，读取每段距离、用时、配速、平均心率、平均步频、平均步幅、爬升和下降；不足 1 公里的最后一段按实际距离保留。
- `p-m` / `pm2` 与 `b-p-m` / `bpm2`：公制/英制配速映射，按已知的派生配速汇总识别，不当作原始时间序列，也不再列为“未转换”。`r-r-h` 是运动后恢复心率，非空值单独显示在活动详情中，不混入运动期间心率，也不写入 Activity FIT。
- `spo2`：血氧饱和度（百分比），作为血氧采样显示并写入 FIT 的 `saturated_hemoglobin_percent` 字段。
- `slop`：骑行坡段摘要，读取序号、距离、爬升、坡度、用时和起始累计距离，在活动详情单独展示；不作为逐点采样，也不写入 FIT。
- `i-h-r`：当前导出中的 `-1` 是缺失哨兵，直接忽略且不报警；没有可靠的正值含义，不猜测为心率。
- `p-f`、`swf` 等未映射字段不会写入 FIT，并会在活动详情中给出统计提示。

运动类型按已知的华为运动编号映射（117 为“自由训练”，283 为“跳绳”并归入健身筛选）；未知 ID 作为“其他运动”以 FIT generic 类型转换，并在解析提示中给出原始编号。时区支持 `+0800`、`+08:00`、`GMT+08:00` 等常见写法，无法识别时按 UTC 显示并提示。

摘要汇总值按华为导出的已知单位读取：`totalTime` 为毫秒、`totalDistance` 为米、`totalCalories` 除以 1000 得到千卡。新版导出的 `totalTime` 是计时/运动时间，而 `endTime − startTime` 是包含采样空档的总经过时间；采样时间窗以 `endTime` 为准，并允许最多 5 秒的末样边界容差，避免把暂停后恢复的记录截断。平均值、最高心率、最高速度、海拔范围和轨迹由归一后的采样重新计算，不直接采用含义不明的平均字段。

## 坐标系统

华为隐私中心导出的轨迹坐标默认是 GCJ-02（摘要 `coordinate` 字段为 `(null)` 或缺失时也按该默认值处理），而 FIT 使用方通常按 WGS-84 解读位置。本工具在导入时把中国大陆范围内的 GCJ-02 位置转换为 WGS-84，之后的轨迹计算和 FIT `position_lat`/`position_long` 都使用 WGS-84；境外位置保留原值。明确声明 `WGS84` 的记录不转换，未知坐标系统声明会显示警告并保留原坐标。活动详情会标出 `GCJ-02 → WGS-84`。

## FIT 输出

- 每个活动生成 FIT Activity 文件，包含文件标识、计时事件、记录、圈、会话、活动消息；没有分段时为一个总 Lap，有 `sec` 分段时为逐段 Lap。
- 写入时间、GPS 半圆坐标、心率、速度、海拔、踏频、累计距离、功率和血氧，以及有数据时的触地时间、垂直振幅、垂直步幅比和左右触地平衡；同时写标准字段和 enhanced 字段。跳绳的 `scp` 跳绳速度在 FIT 中写入 `cadence`（FIT 没有独立的 skip-speed 字段），运动类型为 `jump_rope`。
- 跑步/步行/徒步步频由步/分换算为 FIT 的每足周期，并在需要时写入小数踏频；骑行踏频直接写入。
- FIT 的 `total_elapsed_time` 使用 `endTime − startTime` 的总经过时间，`total_timer_time` 使用摘要 `totalTime` 的计时时间（并受已识别的暂停时长约束）；两者分别写入，不再把 `totalTime` 当作结束时间截断数据。时间系列会保留边界容差内的最后采样并同步扩展 elapsed 边界。
- 记录距离优先按 GPS 累积，缺 GPS 时用速度积分；存在摘要总距离时会校准到该总距离。
- 存在 `sec` 公里分段时会为每段生成一个 FIT Lap（含该段距离、时间、平均速度、心率、步频、步幅、爬升和下降），并让 Session 的 Lap 数量与之对应；没有分段或分段校验不通过时回退为单个总 Lap。
- 只有摘要、没有采样的活动（例如手动添加的记录）仍会生成合法的 FIT；没有可靠数据的字段会省略，不猜测。
- 文件名格式：`YYYY-MM-DD_HHmm_<运动类型>_<活动短标识>.fit`，例如 `2025-05-20_0730_Running_a1b2c3d4.fit`。同名文件会覆盖。

暂不包含：泳池活动的 lengths、把 FIT 转回 JSON、上传到第三方平台。

输出文件夹和主题选择会被记住（仅保存在 WebView 本地存储中），活动数据和转换结果只在本次运行的内存中保留。

## 开发

环境要求：

- Node.js 20+（本项目用 Node 25 验证）
- Rust 1.94.0：仓库的 `rust-toolchain.toml` 已锁定版本，已安装 rustup 的环境会自动选择
- Tauri 2 对应平台依赖（macOS 需要 Xcode Command Line Tools；Linux 需要 WebKitGTK 等，见 [Tauri 文档](https://v2.tauri.app/start/prerequisites/)）

```bash
npm install

# 桌面应用（真实 Tauri 后端）
npm run tauri dev

# 只启动浏览器预览：使用前端合成演示数据，不会调用真实后端
npm run dev

# 生成当前平台的安装包
npm run tauri build

# 只生成 macOS 的 .app（不创建 DMG）
npm run tauri build -- --bundles app
```

浏览器预览模式只在 `npm run dev` 且不在 Tauri 中时启用，用于快速调整界面；`npm run tauri dev` 和打包后的应用始终使用真实 Rust 后端。

macOS 的 `.app` 默认输出到 `src-tauri/target/release/bundle/macos/Huawei2Fit.app`。如果运行环境不允许创建磁盘映像，`npm run tauri build` 可能在最后的 DMG 步骤失败；此时应用本身已经生成，使用上面的 `--bundles app` 可以获得完整成功的构建。

测试与检查：

```bash
npm test
npm run build

cd src-tauri
cargo test
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
```

后端测试会用独立的 `fitparser` 解码生成的 FIT，校验消息、记录数、距离、计时时间和 CRC 可解码性；`src-tauri/tests/pipeline.rs` 覆盖旧版、2026 版、旧嵌套格式、暂停、`partTimeMap`、仅摘要活动、目录扫描与示例文件。

## 项目结构

```text
src/                      React 界面
  components/             活动库、详情、轨迹、图表、转换弹窗等
  lib/                    API 封装、格式化、运动映射、指标计算、轨迹投影、演示数据
  styles/global.css       视觉样式与响应式布局
src-tauri/
  src/huawei.rs           JSON / HiTrack 解析与归一化
  src/fit.rs              FIT 消息构造与编码
  src/commands.rs         Tauri 命令、进度事件、原子写入
  src/model.rs            数据模型与运动类型映射
  src/state.rs            内存活动库和任务互斥
  tests/pipeline.rs       解析与转换集成测试
examples/                 合成示例 JSON
scripts/                  图标与示例数据生成脚本
```

## 已知限制

- 华为隐私中心不同地区、不同时期的导出字段可能略有差异。本实现按公开的旧版与 2026 年格式编写，真实样例是最终兼容性依据；遇到无法识别的文件时，“导入报告”会给出具体原因。
- 轨迹卡是无底图的路径示意图，不依赖在线地图。
- 第三方平台（Garmin Connect、Strava、高驰等）的实际导入效果可能与解码器校验不同，建议先用一条活动确认。

## 隐私

没有网络请求、遥测或自动更新；运动数据不会写入应用数据目录，只会写入你在转换时选择的文件夹。生成 FIT 使用临时文件加原子重命名，失败时清理临时文件。
