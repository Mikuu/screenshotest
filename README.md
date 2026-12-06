# Test Screenshot Recorder

帮助测试人员保存手工测试截图的本地桌面应用（Windows / macOS）。导入测试用例 xlsx，执行测试时从剪贴板一键保存截图到规范目录，并自动累计每个步骤与每个用例的截图数量。

不使用数据库、不上传任何数据，完全离线运行。

## 功能

- 导入 `xlsx` 测试用例，自动识别表头（`ID` / `Work Item` / `Title` / `Test Step` / `Step Action` 及常见别名）。
- 用例卡片可展开/收起，支持搜索、全部展开/收起。
- 按用例分页：每页 20 / 50 / 100 条，搜索跨全部用例。
- 选择截图根目录后，点击 `Execute` 读取剪贴板图片并保存为 PNG。
- 文件命名：`<根目录>/<TestID>/TC_<TestID>_<StepNo>_<序号>.png`，序号从 1 递增，遇到同名文件自动顺延，**不覆盖**。
- 每步计数、用例汇总、顶部统计实时更新。
- 缩略图点击可放大预览，并可左右翻看该步骤已保存的全部截图。
- 计数、根目录、来源文件、每页条数与展开状态保存到本地 `state.json`，重启后恢复。
- 界面中文，跟随系统深色模式。

## 环境要求

- Node.js 20+
- Rust stable（`rustup` 安装）
- macOS：Xcode Command Line Tools（`xcode-select --install`）
- Windows：Microsoft C++ Build Tools + WebView2（Windows 10/11 通常自带）

## 开发运行

```bash
npm install
npm run tauri dev
```

## 构建

```bash
npm run tauri build
```

产物：

- macOS：`src-tauri/target/release/bundle/macos/Test Screenshot Recorder.app`
- macOS 安装包：`src-tauri/target/release/bundle/dmg/*.dmg`
- Windows：`src-tauri/target/release/bundle/msi/*.msi` 与 `src-tauri/target/release/bundle/nsis/*-setup.exe`
- Windows 免安装版：由 CI 打包为 `TestScreenshotRecorder-portable-x64.zip`

> Windows 安装包必须在 Windows 上构建，Tauri 不支持从 macOS 交叉编译到 Windows。

### 在 Windows 上构建

1. 安装 [Node.js](https://nodejs.org/) 20+（推荐 22）。
2. 安装 [Rust](https://rustup.rs/)（Windows 默认使用 `x86_64-pc-windows-msvc`）。
3. 安装 **Visual Studio Build Tools 2022**，勾选「使用 C++ 的桌面开发」工作负载。
4. 确认 WebView2 Runtime 已安装（Windows 10/11 通常自带）。
5. 把项目目录复制到 Windows（可排除 `node_modules`、`dist`、`src-tauri/target`，这三个目录体积大且会重新生成）。
6. 在项目目录执行：

```powershell
npm ci
npm run tauri build
```

产物：

- `src-tauri/target/release/bundle/msi/*.msi`（MSI 安装包）
- `src-tauri/target/release/bundle/nsis/*-setup.exe`（NSIS 安装程序）

首次构建会自动下载 WiX / NSIS 工具，耗时较长属正常。

### 没有 Windows 机器：用 GitHub Actions

项目已带工作流 `.github/workflows/build-windows.yml`。把项目推到 GitHub 后：

1. 打开仓库的 **Actions** → **Build Windows** → **Run workflow**。
2. 构建完成后，在本次 run 页面底部下载：
   - **windows-portable-x64**：免安装 ZIP（推荐）
   - **windows-installers**：`.msi` 与 `-setup.exe`
3. 解压 portable ZIP 后直接双击 `TestScreenshotRecorder.exe`。

推送 tag（`v*`）也会自动触发构建。

### 免安装版（Portable）

`windows-portable-x64.zip` 解压后包含：

- `TestScreenshotRecorder.exe`
- `portable.txt`（便携模式标记）
- `README.txt` / `README.md`

特点：

- 双击 exe 即可运行，无需安装、无需管理员权限。
- 带 `portable.txt` 时，设置与计数保存在 exe 同目录的 `data\state.json`，整个文件夹可以拷到 U 盘或另一台电脑继续用。
- 依赖 WebView2 Runtime（Windows 10/11 通常自带）；若无法启动，从微软官网安装 WebView2 Evergreen Runtime。
- 仅支持 64 位 Windows（x64）。

> 当前安装包与免安装版都未做代码签名，Windows SmartScreen 可能提示「未知发布者」。内部使用可点「更多信息 → 仍要运行」；正式分发建议配置代码签名证书。

## 使用步骤

1. 点击「导入 xlsx」选择测试用例文件（样例见 `samples/Testing.xlsx`）。
2. 点击顶部「选择根目录」，指定截图保存位置。
3. 用系统截图工具截图（macOS `⌘⇧4`，Windows `Win+Shift+S`），图片会进入剪贴板。
4. 展开用例，在对应步骤点击 `Execute`：
   - 成功后该步骤计数 +1，并显示缩略图；
   - 同一步骤可重复点击，生成 `_1`、`_2`……多张截图。
5. 点击缩略图可预览；用例卡片右侧显示该用例截图总数。

## 数据与状态

- 截图：`<根目录>/<TestID>/TC_<TestID>_<StepNo>_<序号>.png`
- 状态文件：应用数据目录下 `state.json`
  - macOS：`~/Library/Application Support/com.ariman.testscreenshot/state.json`
  - Windows：`%APPDATA%\com.ariman.testscreenshot\state.json`
  - 免安装版（带 `portable.txt`）：exe 同目录 `data/state.json`
- 状态文件损坏时会自动备份为 `state.corrupt-<时间戳>.json` 并重建。

## 常见问题

**Execute 提示剪贴板没有图片**
先完成截图，确保图片已进入系统剪贴板；支持 PNG/JPEG 等图片格式（非 PNG 会转换为 PNG）。

**提示根目录不存在或无法写入**
根目录可能被移动、删除或没有写权限。重新点击「选择根目录」指定可写目录。

**导入失败**
确认文件为 `.xlsx`，且表头包含 `ID` 与 `Test Step` 两列。可对照 `samples/Testing.xlsx`。导入失败不会清空当前数据。

**重启后缩略图是「查看」**
计数已恢复；缩略图会在展开用例后从磁盘加载，点击也可直接预览。

**macOS 提示「无法验证开发者」**
当前构建未做代码签名。右键应用 →「打开」，或执行：
```bash
xattr -dr com.apple.quarantine "Test Screenshot Recorder.app"
```

**排查前端错误**
应用会在数据目录写入 `client.log`（启动状态、未捕获的 JS 错误），可用于定位白屏或脚本错误。

## 目录结构

```
src/                前端（原生 HTML/CSS/ES Module，Vite 构建）
  api.js            Tauri 命令封装
  state.js          纯状态/分页/筛选逻辑（node:test 覆盖）
  ui.js             渲染与对话框
  main.js           应用流程
src-tauri/          Rust 后端
  src/xlsx.rs       xlsx 解析
  src/shots.rs      剪贴板、PNG 落盘、截图列表与缩略图
  src/state_store.rs 本地 JSON 状态
tests/              JS 单元测试
prototype/          已确认的交互原型（浏览器版）
docs/需求细化.md     需求与验收标准
```

## 测试

```bash
npm test
source "$HOME/.cargo/env" && cd src-tauri && cargo test
```

> `samples/Testing.xlsx` 不纳入版本库。运行 Rust xlsx 解析测试前，请把样例文件放到 `samples/`；缺失时该测试会自动跳过。
