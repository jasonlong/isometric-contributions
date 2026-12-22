# 立体贡献图浏览器拓展程序

[英文版](https://github.com/jasonlong/isometric-contributions/blob/main/README.md) | 中文版

![Node.js CI](https://github.com/jasonlong/isometric-contributions/workflows/Node.js%20CI/badge.svg)
[![XO 代码样式](https://img.shields.io/badge/code_style-XO-5ed9c7.svg)](https://github.com/xojs/xo)

这个浏览器扩展会在 GitHub 原生贡献日历上方显示交互式立体像素图。立体图使用 Canvas 2D 绘制，颜色随 GitHub 主题变化。

https://github.com/user-attachments/assets/72b01805-c236-4248-a20d-966ddf7f3668

悬停查看日期和贡献次数，前方遮挡视线的柱子会逐渐变透明。横向拖动可旋转图表，向下拖动可获得更接近俯视的视角。快速拖动后松开，图表会沿原方向短暂滑动。点击 **Reset** 恢复初始视图。使用 **Flatten** 压平柱形图，查看被挡住的日期。悬停在日历方格上会高亮对应的柱子。

如果少数几天的贡献次数特别高，可以勾选 **Log scale**（对数刻度），让贡献较少的日子也清晰可见。此选项只改变柱子的高度。

在触摸屏上，轻点柱子可查看当天的贡献详情。再次轻点同一根柱子或轻点图表外部即可取消选择。

悬停在本周、最佳单日或连续贡献天数上，或按 Tab 键聚焦该项，两张图都会高亮对应日期。图表获得焦点后，按上下方向键逐日移动，按左右方向键逐周移动。按住 Shift 暂时压平图表，按 Esc 取消选择。

## 安装方式

### Chrome / Brave

[Install from the Chrome Web Store](https://chrome.google.com/webstore/detail/isometric-contributions/mjoedlfflcchnleknnceiplgaeoegien?hl=en&gl=US)

### Firefox

[Install from Mozilla Add-ons site](https://addons.mozilla.org/en-US/firefox/addon/github-isometric-contributions/)

#### GitHub Enterprise

默认情况下，这个拓展程序只会渲染 `github.com` 上的贡献图，而我们可以点击拓展程序图标，选择 `Enable Isometric Contributions on this domain`，手动让拓展程序能够在我们的 Enterprise 版域名上显示。

<img src="img/enterprise.png" width="396" />

## 贡献

在项目目录依次运行 `npm ci` 和 `npm run dev`。Chrome for Testing 会自动打开 GitHub 个人主页，标签页标题中会显示 **IC dev** 和上次刷新时间。每次构建成功后，扩展程序和该标签页都会自动重新加载。按 Ctrl+C 停止监听。

如需手动安装，请运行 `npm run build:chrome`。在 Chrome 扩展程序页面启用开发者模式，点击“加载已解压的扩展程序”，选择 `dist` 目录。

<img src="img/dev-mode.png" width="981" />

要自定义该扩展程序，首先需要确保已在开发人员模式下安装了该扩展程序（参见上文）。对扩展程序进行更改后，请返回 “扩展程序” 页面，然后单击扩展程序条目下的 “重新加载” 链接。

<img src="img/reload-link.png" width="410" />

运行 `npm test` 进行本地检查。运行 `npm run test:e2e` 构建 Chrome 扩展程序并检查权限，然后在真实的 GitHub 个人主页上测试图表绘制、联动高亮、键盘导航、拖动、对数刻度、压平和重置功能。如果浏览器测试失败，可在项目根目录查看 `error-screenshot.png`。

如果你有什么改进的内容，请随时打开一个拉取请求。

## 开源协议

本项目以 [MIT License](http://opensource.org/licenses/MIT) 协议开源。
