# NoxusPlugins

Noxus 公开插件 SDK 和独立插件源码。作者无需签名或注册。用户可以通过「插件管理 → 安装插件」选择本地包，检查权限后启用。下载的插件与主程序分开升级和卸载。

| 插件 | 使用入口 |
| --- | --- |
| [频谱可视化](plugins/spectrum-visualizer/src/index.ts) | 插件设置中选择播放栏、Mini 或歌词页。默认只显示在歌词页 |
| [动态主题](plugins/dynamic-themes/src/index.ts) | 主题中心预览五款主题，分别设置深浅色、强调色、遮罩和动画速度 |
| [液态玻璃](plugins/liquid-glass/src/index.ts) | 主题中心选择液态玻璃。宿主绘制控件折射，依赖图形后端 |
| [WebDAV 备份](plugins/webdav-backup/src/index.ts) | 在插件中测试连接并保存，主程序备份与恢复页面列出已启用的存储位置 |
| [小爱音箱](plugins/xiaomi-cast/src/index.ts) | 单独允许本机构建的原生辅助程序，使用米家扫码，在投放菜单选择设备 |

## 构建与检查

需要 Node.js 24、Python 3、Rust stable 和本机编译工具。只打包自己的单文件 JS 时需要 Python 3。

```sh
npm ci
npm run check
npm test
npm run build
cargo test --locked --manifest-path plugins/xiaomi-cast/helper/Cargo.toml
```

打开 `dist` 顶层的五个 .echomod 文件。小爱音箱包按当前系统和 CPU 架构单独构建。宿主与插件仓库放在相邻目录时，在 Noxus 运行 `make test-ports` 验证两个 SDK 文件、真实包与本地 WebDAV 服务。macOS 上可用 `PORTS_SCREEN=1 make test-ports` 检查图形后端。

## 第三方开发

[公开类型](sdk/echomod.d.ts) 和 [打包工具](scripts/plugin.py) 与宿主开发包一致。复制 [示例](examples/now-playing)，修改反向域名 ID、名称和入口。运行 `python3 scripts/plugin.py examples/now-playing --out dist`。完整权限、功能声明和事件见 [作者指南](docs/plugin-system.md)。

每个安装有独立脚本环境。首次回复决定挂载的页面、设置、命令、插槽和主题。异步交互通过具有 ID 的事件完成。高频图形由宿主绘制，拒绝未声明或未授权的能力。五款插件都没有宿主私有导入。

## GitHub Actions 与官方源

`plugins.json` 列出构建目录和可选的第三方仓库条目。根目录的 `echo-plugins.json` 由发布流程生成，Noxus 从 main 分支读取。私有期间只有仓库成员能在 Releases 下载安装包，主程序不持有 GitHub 凭据。

- 向 main 推送、提交拉取请求或手动运行 **Plugin SDK and packages** 时，Windows、macOS 和 Linux 的 x64 与 ARM64 作业分别测试并构建小爱音箱。四个通用包在 Linux x64 构建一次。需要发布的包直接写入对应的 Release 草稿，无需 Actions 产物存储。
- 发布新版时修改对应插件的 manifest.json，更新 version 并递增整数 build。首次发布包含所有插件。已发布的同一 build 不覆盖，未升级插件保留原链接。私有仓库推送 main 自动发布新构建。仓库公开后，发布需要从 main 手动运行并勾选 publish。拉取请求和其他分支没有发布权限。
- 验收阶段逐包检查文件、版本、SHA-256 和原生程序架构。发布阶段只上传已验收的包及 SHA256SUMS，从 Release 重新下载校验，再提交索引。需要允许 GitHub Actions 使用 contents: write 向 main 推送。若主分支已更新，使用最新提交重新运行。校验失败时旧索引保持有效。
- 仅检查时从 Actions 手动运行并保持 publish 关闭。在仓库根目录运行 `python3 scripts/release.py inspect dist/org.noxus.dynamic-themes.echomod` 可复核本地包。

WebDAV 归档不加密。使用 HTTPS、应用专用密码并妥善保管备份。音箱登录会话存在本机，退出登录会清除。运行原生程序会授予系统用户权限，公网直链还会分享原始临时播放链接。请逐项确认。

## 来源与许可

从 EchoMusicNextPlugins 5bf0279 移植。保留上游主题素材、场景数据、频谱配置、WebDAV URL 和 XML 逻辑以及小爱音箱辅助程序。使用 NSH 宿主协议重写入口与交互。根目录 LICENSE 适用于未单独声明的内容。频谱与 WebDAV 采用各自的 MIT 许可。小爱音箱按 GPL-3.0-only 分发，参见其 LICENSE、NOTICE 和 helper 目录中的完整源码。
