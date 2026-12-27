# Use the offline release

Download **DiveBench-v0.1.1-offline.zip** and **SHA256SUMS** from [GitHub Releases](https://github.com/wind127/DiveBench/releases/tag/v0.1.1). The offline archive includes the source revision, compiled site, replays, reports, verifier and a per-file manifest. GitHub's automatic source archive omits the compiled site.

Check the ZIP's SHA-256 against the published value. On PowerShell use `Get-FileHash -Algorithm SHA256 .\DiveBench-v0.1.1-offline.zip`. On macOS use `shasum -a 256 DiveBench-v0.1.1-offline.zip`. On Linux use `sha256sum -c SHA256SUMS` with both files in the same directory.

Unzip the archive and open a terminal in **DiveBench-v0.1.1**. With Python 3.10 or later, run

```sh
python start.py
```

The launcher checks the board files and opens the site at a free port on `127.0.0.1`. Use the printed address if the browser does not open. Press Ctrl+C to stop. On some systems the command is `python3 start.py` or `py -3 start.py`. External links such as GitHub still need connectivity.

To test the site without opening a browser, run `python start.py --check`. To reconstruct all scores from the input traces, run `python experiments/audit.py`.

This mode includes the arena, desktop suite, lab, board, imports and replays. For a new CLI benchmark or a local server with model connections, follow the [setup instructions](README.md#run-locally). No model weights or API tokens are included.

## 离线使用

在 [GitHub 发布页](https://github.com/wind127/DiveBench/releases/tag/v0.1.1)下载带有 `offline` 字样的压缩包和 `SHA256SUMS`，核对摘要后解压。进入解压目录，用 Python 3.10 或更高版本运行 `python start.py`，网站会自动打开。如浏览器没有自动打开，请访问终端打印的本机地址。在终端按 Ctrl+C 结束。需要从原始操作记录复算成绩时，运行 `python experiments/audit.py`。

离线包包含编译好的网页、源码、实测记录和报告。竞技场、桌面套测、排行榜、导入和回放无需联网。若要新增命令行测试或接入外部模型，请按[中文说明](README.zh-CN.md)安装 Node.js 依赖。

## Build the archive

Use a clean checkout of the release commit. Run `npm ci`, `npm run check` and the Python audit before packaging. For a second integrity check, pass the downloaded archive to a trusted copy of the verifier.

```sh
python scripts/offline.py --out runs/release
python scripts/offline.py --verify runs/release/DiveBench-v0.1.1-offline.zip
```

The script reads Git's tracked revision and checks the published files against the production build. It records the full revision and member hashes in `RELEASE.json`. The ZIP hash in `SHA256SUMS` covers that manifest as well. A matching digest shows integrity relative to a trusted copy of the checksum.
