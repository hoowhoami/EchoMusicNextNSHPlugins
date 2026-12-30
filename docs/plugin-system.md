# Noxus 开放插件开发指南

任何人都可以编写、打包和分发 `.echomod` 文件。无需账号、官方审核或发布证书。作者可以把文件放在 GitHub Release、个人网站或直接发给用户。用户在 Noxus 里确认安装，再按需启用。

## 第一个插件

安装 Python 3.9 或更新版本。在 NoxusPlugins 仓库根目录执行以下命令。

```sh
python3 scripts/plugin.py examples/now-playing
```

打开「更多应用 → 插件管理」，将生成的 `build/plugins/org.example.now-playing/1/org.example.now-playing.echomod` 拖进窗口，核对来源、版本、摘要、权限并确认。启用时允许读取播放信息，打开插件设置切换歌手显示。也可以通过「安装插件」多选，或将文件放进管理页所示目录后刷新。扫描目录和打开分享链接都不会自动安装。

复制 [样例目录](../examples/now-playing)，按以下方式修改。无需安装 NSH、Rust 或 Node。编写 TypeScript 时请自行编译并打包为一个普通 JS 脚本。

### manifest.json

```json
{
  "format": "echomod",
  "runtime": "noxus-js",
  "api": "1.0",
  "id": "org.example.now-playing",
  "name": "正在播放",
  "author": "Example",
  "description": "显示曲名",
  "version": "1.0.0",
  "build": 1,
  "entry": "main.js",
  "requires": ["playback.read"]
}
```

- 请选用自己的 ID。允许小写反向域名，每段以字母开头，后续可用字母、数字和连字符。没有保留的发布者前缀。发布新版时递增整数 `build`，`version` 用于展示。
- 可选 `changelog`、`tags`、`icon`、`minHostVersion`、`platforms`。平台可填 `macos`、`macos-arm64`、`windows-x64`、`linux-x64` 等。最低宿主版本使用三段数字。
- `dependencies`、`optionalDependencies`、`conflicts` 是插件 ID 数组。宿主按依赖顺序启用，缺少必需项或循环依赖会显示原因。
- `files` 可额外列出许可证等随包文件。打包工具只收录清单、入口及明确列出的文件。不要把密钥、账号数据放进插件目录。

### main.js

```js
let artist = false
function onEvent(event) {
  if (event.type === 'action' && event.id === 'toggle') artist = !artist
  const song = event.playback
  const title = song ? song.title + (artist ? ' / ' + song.artist : '') : '暂无曲目'
  return { settings: [{ text: title }, { button: '切换歌手', id: 'toggle' }] }
}
```

[完整类型定义](../sdk/echomod.d.ts) 可以复制进作者工程。入口提供同步函数 `onEvent(event)`。每次收到事件后返回完整界面对象，使用普通 JSON 数据。插件启动收到 `start`，宿主数据变化收到 `change`，用户点击按钮或命令收到 `action` 和 `id`。顶层变量仅在这次启用期间保留。重开设置不会重启插件。

| 权限 | 输入和输出 |
| --- | --- |
| 无 | `event.colors` 提供宿主配色，插件可以返回设置、页面和命令 |
| `playback.read` | `event.playback` 提供曲名、歌手、播放状态，无曲目时为 null。`event.clock` 提供进度与时长 |
| `playback.control` | 响应用户操作时可返回 `control`，取值 `toggle`、`previous`、`next` |
| `lyrics.read` | `event.lyrics` 提供有长度限制的歌词行、时间和翻译 |
| `audio.spectrum` | `event.spectrum` 提供最新频谱，后台和暂停期间停止分析 |
| `storage` | `event.storage` 提供插件私有字符串。返回 `storage` 写入，最多 16384 个 UTF-16 单元，null 清空，省略保持原值 |

首次返回值决定挂载哪些界面和命令。请在后续回复中继续提供要显示的内容。

- `settings`、`page` 分别为设置及独立页面。数组最多 128 项，每项可用 `{text}`、`{button, id}`、`{background}` 或 `{bars, color}`。文本最多 2048 个 UTF-16 单元。颜色用 `#RRGGBB` 或 `#RRGGBBAA`。柱状图最多 128 个数值，按 0 到 1 绘制。
- `commands` 是最多 16 个 `{id, label}` 组成的数组，显示在插件详情。操作 ID 使用字母、数字、点、下划线或连字符，最多 64 个字符。
- `theme` 可返回主题背景色。`surfaces` 用插槽名称映射到组件数组。可用 `titlebar`、`playerbar.background`、`mini.background`、`lyrics.aboveControls`。背景位置不接收点击。

## 公开扩展接口

官方与第三方包使用相同的权限、事件、挂载位置和预检规则。插件可以在清单中列出所需的 `features`。宿主会拒绝不支持的功能名。`requires` 只列权限，声明功能不会得到额外权限。

| 功能 | 需要的权限 | 使用方式 |
| --- | --- | --- |
| `ui.forms` | 无 | 用 `heading`、`banner`、`field`、`fields`、`slider`、`select`、`toggle`、`actions` 和 `image` 构造表单。控件动作会收到 `id`、`value` 和当前编辑的 `form` 字段。关闭设置收到 `cancel` 和 `settings.closed` |
| `ui.spectrum` | `audio.spectrum` | 普通订阅读取 `frame` 的频带、波形、采样率、FFT 和时间戳。设置 `managedSpectrum: true` 后用 `{spectrum: options}` 让宿主在区域可见时采样、绘制。硬件分析最大 120 FPS，多区域共用一次采样 |
| `assets.images` | `assets` | 在 files 中逐个列出 assets 目录的图片。宿主从已验证的安装包读取，单张最多 8 MiB、16777216 像素 |
| `ui.themes` | `themes` | 首次返回 `themes` 数组，最多 16 个。主题 ID 在包内唯一。可声明预览图、背景、分层动画、流动或丝带效果、玻璃材质及独立偏好 |
| `storage.account` | `storage` | `accountStorage` 按当前账号分区，仅本机保存，切换账号重建会话。私有存储没有加密，不属于系统钥匙串 |
| `net.request` | `network` | 返回 `request`，下一次 `result` 按 id 关联 HTTP 状态、文本或错误。每个会话只保留一个在途请求。禁止重定向，默认 60 秒超时，文本响应最多 192 KiB。返回 `cancel: true` 取消 |
| `backups.providers` | `backups` | 返回位置名称 `backupProvider` 注册，空字符串撤销。用户操作产生 `backup` 事件。处理 save、list、load、remove 后返回 `backupResult`。需要联网时另申请 network。用 request.archive 的 upload 或 download 将归档绑定到当前上传或下载，正文由宿主管理，下载上限 128 MiB |
| `process.messages` | `process` | 包内只运行固定入口 native/helper。操作为 start、send、close，通过 message 事件接收逐行 JSON。每次启动由系统弹窗确认安装包摘要。停用会关闭输入流，约两秒后强制结束仍未退出的程序 |
| `playback.remoteOutput` | `remoteOutput`、`process` | 返回 devices。宿主负责设备选择和播放队列，向辅助程序发送 connect、load、play、pause、volume、stop、disconnect。事件必须带回 session 和 generation。局域网中转限定接收端私网 IPv4。原始直链还需 remoteDirect 和用户连接时的确认 |

启动和关闭均有执行时限。`dispose` 是尽力送达的清理通知，关闭后的回复不会执行。插件应在交互时保存状态。原生程序不受脚本隔离保护，授权前请核对来源和摘要。

### 投放协议

设备用稳定的 id 标识。每次返回 devices 时发送完整列表，空数组表示撤销。省略 devices 会保留上次列表。address 填设备的局域网 IPv4。没有中转地址时只有已声明公网直链的设备可以使用。maxQuality 的 0、1、2 分别代表标准、高品质和无损。更新音质上限在下次加载时生效，更换传输方式、地址或移除设备会断开已有连接。

辅助程序从标准输入逐行接收 UTF-8 JSON，向标准输出逐行写回 JSON。参考公开类型 `RemoteCommand` 和 `RemoteEvent`。普通登录、设备发现消息由插件自定义，由脚本在 message 事件中处理。不要在标准输出中打印日志。

1. 收到 connect 后根据 device 建立连接，回复 connected。连接超时为 20 秒。
2. 每次 load 都包含新的 generation、音频地址 url、毫秒单位的 positionMs 与 durationMs。中转已按起始位置截取音频，设备回报绝对进度时加上起始偏移。公网直链从头播放，无法定位。仅在收到 play 后开始播放。
3. 播放和暂停期间用 state 发送 playing 和 positionMs。音量范围为 0 到 100。自然结束发送 ended，接收 stop 时停止当前歌曲并保留连接。
4. 每条 output 回复必须原样带回 session 和 generation，过期回复会被丢弃。收到 disconnect 或输入流结束时停止设备并释放连接。

## 分享和在线更新

打包工具在同一目录输出 `.echomod`、`.sha256`、发布版 `manifest.json` 和单插件索引 `echo-plugins.json`。直接分享时只需要 `.echomod`。若要建立自己的在线源，可以把整个输出目录放到 HTTPS 站点，在「在线插件 → 管理插件源」添加索引完整地址。例子中的 URL 需要替换为自己的地址。

```sh
python3 scripts/plugin.py examples/now-playing --url https://example.org/downloads/now-playing.echomod
```

分开托管时用 `--url` 指定包地址。先上传包，后更新索引。多个插件可以将各自的发布清单合并到 `{"schemaVersion":2,"plugins":[]}` 的数组中。也支持 Next 风格的 GitHub 索引条目 `{"id":"org.example.now-playing","repo":"https://github.com/example/music","ref":"main","path":"plugins/now-playing"}`，该目录放发布版清单。仓库根地址自动解析为 HEAD 下的 `echo-plugins.json`。用户须先添加对应源，分享链接 `noxus://plugin/org.example.now-playing` 只负责定位。

宿主按源顺序和仓库选取最高兼容构建。更新不允许跨仓覆盖或从本地自动转入在线管理。下载核对 SHA-256、ID、版本、构建号，用户确认的是包内权限。SHA-256 可检测文件与清单是否一致，无法证明作者身份。新插件默认停用，更新保留既有授权，新增权限要重新确认。新构建首次启动失败时恢复旧构建和原私有数据。卸载可选择保留数据，重新安装后手动恢复，授权需重新确认。

### 可选作者签名

需要验证后续版本来自同一把密钥时，作者可自行用支持 Ed25519 的 OpenSSL 生成私钥，保存在插件目录之外。

```sh
openssl genpkey -algorithm ED25519 -out "$HOME/author.pem"
python3 scripts/plugin.py examples/now-playing --sign "$HOME/author.pem"
```

请备份私钥，首次分发时通过独立渠道发布公钥指纹。插件包中只包含公钥和签名。签名覆盖除 `signature.json` 之外按文件名排序的文件摘要清单。宿主拒绝无效签名，已签名的安装只接受相同公钥的更新。自签不能证明现实身份，也不会增加权限。

## 运行边界

- `.echomod` 是标准单卷 ZIP，根目录放 `manifest.json`。包和解包内容分别不超过 64 MiB，最多 256 项，清单 64 KiB，单个 JS 文件 1 MiB。使用简单的英文相对路径，不支持符号链接、加密文件、注释和重复路径。清单中的运行环境区分不同宿主，Next 的 QML 插件需要重新开发。
- 安装预检会编译入口检查语法，不调用脚本。启用后每个插件使用独立 QuickJS 运行时与工作线程。脚本不能直接访问主程序模块、文件系统、网络或动态模块。网络请求由宿主代理。独立原生程序另行征得用户同意，它能以当前系统用户的权限运行。NSH 根据校验后的 JSON 绘制界面。每个运行时内存预算 16 MiB，脚本执行使用 100 毫秒中断检查，每次响应限 64 KiB，最多同时运行 24 个插件。
- JS 引擎与宿主仍在同一个操作系统进程，无法保证抵御引擎自身的漏洞。请只安装来源可信的包。可随时撤权、停用或卸载，启动参数 `--safe-mode` 可暂停运行所有插件。完整 QML、任意 TSX 组件和原生 DSP 动态库不在本版 SDK 范围内。

在 Noxus 源码目录执行 `make test-plugin` 可运行原生包检查、独立运行时、授权、管理页面和真实安装升级测试。
