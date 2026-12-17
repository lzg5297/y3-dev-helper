---
name: y3-map-workflow
description: Y3 地图项目（Y3 编辑器）的修改、运行与验证流程：先看 omg y3-dev-helper status，改完物编 JSON 或 Lua 脚本后用 omg y3-dev-helper restart 重启，再用 omg y3-dev-helper logs / exec 验证。当项目里有 header.project 或 maps/<关卡>/header.map 时使用。
---

# Y3 地图项目的改动与验证

Y3 编辑器自己持有内存里的地图数据，所以在磁盘上改完文件后，游戏里看到的效果要重启一次才更新（物编、UI、触发器、Lua 都适用）。不要一边等游戏热更一边继续改，直接重启最稳。

## 固定流程

1. 运行 `omg y3-dev-helper status`：确认 `map.dir`、`map.id`、`gameBinary.found`、`game.running`。
   - 定位失败时先看 `targetError`，不要猜路径（可通过面板“地图与配置”或 `omg plugin store y3-dev-helper mapPath --value '"maps/EntryMap"'` 指定项目内的地图目录）。
   - 如果 `gameBinary.found` 为 `false`，先配置 `Game_x64h.exe` 路径：
     `omg plugin program y3-dev-helper y3-game "<Y3Editor>/Engine/Binaries/Win64/Game_x64h.exe"`（或在 **Settings › Plugins › Y3 开发助手** 配置）。
2. 改文件（用自己的文件工具）：
   - 物编：`<map>/editor_table/<类型目录>/<key>.json`，例如单位 `editorunit/11037.json`。
   - 名称是数字时，它指向 `<map>/zhlanguage.json` 里的文本（值是 HTML，读取时去掉标签）。
   - 触发器/ECA：`<map>/unit|ability|.../<key>.json`、`<map>/global_trigger.json`。
   - Lua：`<map>/script/*.lua`，`require 'log.helper_port'` 会拿到助手端口。
3. 运行 `omg y3-dev-helper restart`（首次启动用 `omg y3-dev-helper launch`），等 `omg y3-dev-helper status` 里 `helper.clients` 有玩家连接后再验证。
4. 验证：
   - `omg y3-dev-helper logs --source helper` 看助手实时日志，`--source game` 看游戏脚本日志（`<map>/script/.log`）。
   - `omg y3-dev-helper exec "<lua>"` 在运行中的游戏控制台里执行 Lua，例如 `omg y3-dev-helper exec "print(y3.player:get_all())"` 或 `omg y3-dev-helper exec "1+2"`。
5. 停止游戏用 `omg y3-dev-helper stop`（加 `--include-helper` 会同时停止后台 TCP 助手守护进程）。
6. 出错时只改一行/一个字段再重启，别一次改一片。

## 物编搜索

`omg y3-dev-helper search "<query>" [--limit 15]` 接受 `#关羽`、`#关羽.attack_phy`、数字 key（`#11037`）和英文字段名。
字段名用 JSON 里的英文键（如 `attack_phy`、`move_speed`），中文名不在数据里。
返回的 `file` 是相对地图目录的路径，`field` 是可用点号再取到的字段。

## 不要做的事

- 不要改 `header.map`、`*.gmp`、`header.project` 里的 id：地图 id 和关卡 id 由编辑器管理。
- 不要为了看效果去删 `script/.log/` 或 `editor_table/` 里的文件；日志可以随时清，数据不行。
- 插件只负责运行与调试，不替你打开编辑器界面；Y3 编辑器自身的 `LocalLog` 位于项目目录之外，受 OhMyGame v3 沙箱限制无法读取，如需排查编辑器日志请直接在磁盘打开。

## 触发器和物编字段

需要字段含义时读 `script/y3/doc`、`script/y3-helper/meta/*.lua`（属性名）和 `script/y3/develop`。地图里 `script/y3` 是 Y3 的 Lua 库，改它会被下次初始化覆盖。
