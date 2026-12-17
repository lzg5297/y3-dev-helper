# Y3 开发助手 / Y3 Dev Helper（OhMyGame v3 插件）

把 Y3-Helper 在 VSCode 里最常用的能力搬进 OhMyGame v3（`0.0.0-beta.6+`）：运行地图、实时游戏日志、在运行中的游戏里执行 Lua、跨 12 类物编搜索。AI 也能通过同一套 CLI/MCP 命令改完文件后自己启动/重启并验证。

Brings the core Y3-Helper workflow into OhMyGame v3 (`0.0.0-beta.6+`): launch/restart/stop Y3 Editor games, live TCP helper logs & Lua console, and 12-category object table search via both a project Dock panel and CLI/agent commands.

## 安装 / Install

```bash
omg plugin add lzg5297/y3-dev-helper --yes
```

在 Y3 地图项目中启用（星标后自动激活配套 Skill `y3-map-workflow` 并在面板栏置顶）：

```bash
omg plugin star y3-dev-helper
```

## 配置 Y3 游戏程序 / Configure `Game_x64h.exe`

OhMyGame 会自动在 `PATH` 和常见安装目录（`C:/Program Files*/Y3Editor*/...`、`C:/Y3Editor*/...`、`D:/*/Y3Editor*/...`、`D:/Y3Editor*/...`、`E:/Y3Editor*/...`）中查找 `Game_x64h.exe`。如果装在其他路径，可通过以下命令手动配置：

```bash
omg plugin program y3-dev-helper y3-game "D:/Y3Editor/Engine/Binaries/Win64/Game_x64h.exe"
```

或在 **Settings › Plugins › Y3 开发助手** 中直接指定路径。

## 面板功能 / Project Panel

在项目右侧 Dock 面板打开 **Y3 开发助手 / Y3 Dev Helper**：

- **顶部工具栏**：一键 **启动游戏 / 重启 / 停止**，通过 `process.changed` 事件即时更新状态，并在完全待机时自动停止轮询。
- **日志与终端**：切换查看 **助手实时日志**（持久后台 TCP 守护进程接收游戏 `print`）与 **游戏脚本日志**（`<map>/script/.log/*.log`）；底部输入 Lua 命令直接发往运行中的游戏控制台。
- **物编搜索**：支持 `#关羽`、`#关羽.attack_phy`、数字 key、英文字段名，覆盖全部 12 类 `editor_table/*` 与 `zhlanguage.json` 中文名映射；点击条目查看详情并一键复制文件路径或 key。
- **地图与配置**：查看项目/关卡信息、游戏进程、监听端口、已连接客户端，并可直接读写内置插件存储（`omg.store` / `omg plugin store`）中的项目相对 `mapPath` 与固定 `helperPort`（`0` 为自动分配空闲端口）。

## CLI 与 AI 命令 / Commands

| 命令 | 说明 |
| --- | --- |
| `omg y3-dev-helper status` | 查看项目/地图路径、`Game_x64h.exe` 状态、游戏进程、助手守护进程端口与已连接客户端。 |
| `omg y3-dev-helper launch` | 启动持久本地 TCP 助手守护进程、写入 `<map>/script/log/helper_port.lua` 并启动游戏。 |
| `omg y3-dev-helper restart` | 结束当前插件启动的游戏进程并立即重启，用于验证物编/脚本改动。 |
| `omg y3-dev-helper stop [--include-helper]` | 结束游戏进程树（加 `--include-helper` 同时停止后台 TCP 守护进程）。 |
| `omg y3-dev-helper logs [--source helper\|game] [--lines 120]` | 读取助手实时日志或游戏脚本日志（`<map>/script/.log`）。 |
| `omg y3-dev-helper exec "<lua>"` | 在已连接的游戏 Lua 控制台执行命令并等待回执。 |
| `omg y3-dev-helper search "<query>" [--limit 15]` | 搜索全部 12 类物编与字段（如 `#关羽.attack_phy`）。 |

配套 Skill `y3-map-workflow` 指导 AI 遵循“查状态 → 改物编/Lua → 重启 → 看日志/执行 Lua 验证”的标准闭环。

## v3 架构说明

- **持久 TCP 守护进程（`native/helper-daemon.mjs`）**：通过 `host.process.start("helper", "node", ...)` 托管在 OhMyGame 引擎中，绕开插件 60 秒空闲回收，项目关闭时自动清理；协议与原版 Y3-Helper 4 字节大端长度前缀 JSON 帧完全兼容。
- **安全沙箱**：插件代码无 `child_process` 调用，文件读写严格限定在当前项目目录与 `host.data` 内。Y3 编辑器自身的 `LocalLog` 位于项目目录之外，受 OhMyGame v3 Node `--permission` 沙箱限制无法读取；如需查看编辑器引擎日志，请在磁盘上直接打开，游戏内输出请使用 `helper` 或 `game` 日志源。

## 和 Y3-Helper 的差别

已经做到的：游戏启动/重启/停止、助手协议连接（日志、Lua 控制台、玩家信息）、12 类物编搜索、游戏脚本日志。

没有做的（原版依赖 VSCode 的部分）：

- 树形视图 / 自定义视图、输入框弹窗、远程终端 UI（OhMyGame 中改用右侧面板日志与控制台）。
- 本地云脚本调试（`actboy168.lua-debug` 附加）、VSCode 命令转发、多开玩家、Tracy、UI 预览热更。

游戏里调用 `y3.develop.helper` 的既有代码不用改：连上以后 `print`、`updatePlayer`、`prepareForRestart` 都会正常走到这里，`createTreeView` 之类的通知会被安全忽略。
