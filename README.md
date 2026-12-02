# 澪的涟漪 · mio-ripples

一个不带界面的交互式网页背景：鼠标划过或轻点水面会起波，波纹会叠加、遇边回返；漂浮的绣球会随波抬起、侧倾并改变漂移轨迹。运行时不需要框架、后台、账号或外部资源。

A standalone, UI-free water background with pointer and touch ripples, edge reflections, and drifting hydrangeas that respond to the waves. No framework, backend, account, or external assets are required.

## 浏览器实测截图 · Live screenshots

桌面鼠标划过水面，波纹沿轨迹扩散。  
Move the pointer across the desktop preview to create a trail of ripples.

![桌面划动水波，四朵绣球围绕水面](docs/images/desktop-swipe.png)

| 桌面轻点 · Desktop click | 手机轻触 · Simulated mobile tap |
| :---: | :---: |
| <img src="docs/images/desktop-click.png" alt="鼠标轻点后扩散的环形波纹" width="470"> | <img src="docs/images/mobile-tap.png" alt="390 px 窄屏模拟轻触后出现的涟漪" width="180"> |

截图来自真实浏览器运行，手机画面为 390 px 触屏模拟。  
Captured from the running preview; the mobile example uses touch emulation at 390 px.

## 快速接入 · Quick start

把 `water-background.js` 放在网页同目录，加入下面一行。放在子目录也可以，把 `src` 改成相应的文件路径即可。

Serve `water-background.js` alongside your page and add this line. If you host it in a subdirectory, adjust `src`.

```html
<script defer src="./water-background.js"></script>
```

- 背景固定铺在内容后面，不遮挡输入、点击或滚动。若完全看不到，先检查前景容器是否有不透明背景。避免给 `body` 设置会改变固定定位参照的 `transform`、`filter` 或 `contain`。
- 不希望某个区域触发水波时，在容器上加 `data-water-ignore`。低画质模式是在 `script` 上加 `data-water-quality="low"`。系统启用「减少动态效果」时显示静态底色。
- 双击 `preview.html` 可离线看纯背景，无需本地服务器。`preview.html` 自带脚本，真正接入网站时只需带上 `water-background.js`。

The layer sits behind page content and does not intercept input. Opaque foreground surfaces cover it. Add `data-water-ignore` to areas that should not generate ripples, or `data-water-quality="low"` to the script tag to use low quality. System reduced-motion settings switch it to a static backdrop. Open `preview.html` for a self-contained offline preview.

## 源码与验收 · Build and test

- `source/` 为可读源码；运行 `python3 build.py` 重建 `water-background.js` 和 `preview.html`。
- `node tests/bloom-motion.mjs` 检查漂移、近远波的推力、退波回稳和边界。
- 可选浏览器测试：安装 Python Playwright 和 Chromium 后运行 `python3 tests/smoke.py`。也可以把已有 Chromium 可执行文件的路径作为第一个参数。它不属于运行时依赖。
- Chromium 桌面和 390 px 触屏模拟已验收；Firefox 用于桌面展示录制。实体手机、Safari 尚未验收。

## 署名与许可 · Credit and license

公开署名：**YUMEC**。

本软件采用 [PolyForm Noncommercial License 1.0.0](LICENSE.md)。符合许可条款的非商用使用无需另行申请。超出许可范围的商业用途，请联系 YUMEC 另行取得授权。分发时请随附许可文本或其官方链接，并保留 [NOTICE](NOTICE) 中的声明。

This software is available under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). Noncommercial use within the terms does not require separate approval. For commercial use outside the license, obtain separate permission from YUMEC. Include the license or its official URL and the [required notice](NOTICE) with redistributed copies.
