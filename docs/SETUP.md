# Start DiveBench

[Use the hosted site](https://wind127.github.io/DiveBench/) · [中文](#中文)

The arena, desktop tasks and published replays work without credentials. To run locally, paste this into Codex.

```text
Deploy https://github.com/wind127/DiveBench locally with npm start and open it.
```

## From a terminal

Install Git and [Node.js](https://nodejs.org/) 22.12 or newer, then run

```sh
git clone https://github.com/wind127/DiveBench.git
cd DiveBench
npm start
```

The first start installs the packages pinned in `package-lock.json`. Each start builds the web app, binds to `127.0.0.1` and checks the homepage and leaderboard file hashes. Keep the terminal open. The address usually starts with `http://127.0.0.1:4174/`. If that port is busy, use the next address printed by the launcher. Press Ctrl+C to stop. Next time, run `npm start` inside the same directory.

| Need | Action |
| --- | --- |
| No internet access on the test machine | Transfer the [prebuilt offline ZIP](../OFFLINE.md). It uses Python 3.10+ and includes the data. |
| No browser on the host | Run `npm start -- --no-open`. For a self-test that exits, use `npm start -- --check`. |
| Incomplete install or dependencies changed | Run `npm ci --include=dev` and retry `npm start`. |
| Windows blocks npm.ps1 | Use `npm.cmd start` in PowerShell. |
| Edit the app | Use `npm run dev` after the initial install. |
| Compare your controller | [Start with the desktop surface](https://wind127.github.io/DiveBench/#/desktop) or use a [local adapter](ADAPTERS.md). |

## Host your own copy

For an authorized Vercel workspace, the short deployment prompt is

```text
Deploy https://github.com/wind127/DiveBench on Vercel and return the URL.
```

[Deploy on Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fwind127%2FDiveBench) opens a project import. Review the account, repository visibility and plan before confirming. The [preset](../vercel.json) builds a static site. For other hosts, run `npm ci` followed by `npm run build`, then serve the contents of `dist/` over HTTPS. Hash routes support subdirectories. Publish HTML, hashed assets and datasets together.

The public site runs built-in controllers in the browser. Keep credentials, external model endpoints and private evidence off public hosts. The [local model bridge](ADAPTERS.md) runs separately on loopback.

## 中文

直接[打开线上版](https://wind127.github.io/DiveBench/)即可使用竞技场、桌面套测和回放。要部署在本机，把这句话发给 Codex。

```text
在本机用 npm start 部署并打开 https://github.com/wind127/DiveBench
```

也可以准备 Git 和 [Node.js](https://nodejs.org/) 22.12 或更高版本，运行本文开头的三行命令。首次启动会安装依赖、构建网页、核对榜单文件并打开浏览器。没有自动打开时，访问终端打印的本机地址。按 Ctrl+C 结束，下次在项目目录运行 `npm start` 即可。

- Windows 提示脚本被阻止时，可改用 `npm.cmd start`。依赖安装中断时，执行 `npm ci --include=dev` 再启动。
- 测试机不能联网时，下载[离线版](../OFFLINE.md)，解压后用 Python 启动。
- [Vercel 部署入口](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fwind127%2FDiveBench)会打开项目导入页，确认账号、仓库可见性和方案后再部署。其他静态托管平台只需提供 `npm run build` 生成的 `dist/` 目录。把网页、资源和榜单数据作为同一版本发布。
- 网站内置的 Agent 在浏览器里运行。接入外部模型请使用[本机服务](ADAPTERS.md)。不要把密钥或私有评测记录放进公开站点。

如需公开网址，已授权 Vercel 的编程 Agent 可以使用这句提示词。

```text
用 Vercel 部署 https://github.com/wind127/DiveBench 并返回网址。
```
