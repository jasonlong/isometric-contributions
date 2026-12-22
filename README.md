# Isometric Contributions extension

![Node.js CI](https://github.com/jasonlong/isometric-contributions/workflows/Node.js%20CI/badge.svg)
[![Biome code style](https://img.shields.io/badge/code_style-Biome-60a5fa.svg)](https://biomejs.dev)

See an interactive isometric pixel chart above GitHub’s contribution calendar. The chart uses a small Canvas 2D renderer and GitHub’s theme colors.

https://github.com/user-attachments/assets/72b01805-c236-4248-a20d-966ddf7f3668

- Hover over a bar to see its date and contribution count. Bars in front of it fade to reveal the full height.
- On a touchscreen, tap a bar to inspect it. Tap it again or tap outside the chart to clear the selection.
- Drag sideways to rotate or down for a more overhead view. A quick flick glides briefly. **Reset** restores the original view.
- Turn on **Log scale** to see quieter days when a few large spikes dominate the chart. Only bar heights change.
- Use **Flatten** to inspect days hidden behind taller bars.
- Hovering over a calendar square reveals the corresponding bar.
- Hover over This week, Best day, or either streak to highlight matching days in both graphs. You can also focus these stats with Tab.
- With the chart focused, use ↑ and ↓ to move by day and ← and → to move by week. Hold Shift to flatten temporarily. Escape clears the selection.

## Installation

### Chrome/Brave

[Install from the Chrome Web Store](https://chrome.google.com/webstore/detail/isometric-contributions/mjoedlfflcchnleknnceiplgaeoegien?hl=en&gl=US)

### Firefox

[Install from Mozilla Add-ons site](https://addons.mozilla.org/en-US/firefox/addon/github-isometric-contributions/)

### Microsoft Edge

[Install from Microsoft Edge Add-ons site](https://microsoftedge.microsoft.com/addons/detail/github-isometric-contribu/hcicbpfcbdpfgibhlbphodkcbojakpej)

## Contributing

**_Note that I don't currently have any plans for adding new features to the extension. Please contact me before submitting a PR with new functionality._**

Run `npm ci` and then `npm run dev` to open a GitHub profile in Chrome for Testing. Look for **IC dev** and the last reload time in the tab title. Each successful rebuild updates the extension and refreshes that profile tab. Press Ctrl+C to stop the watcher.

For a manual install, run `npm run build:chrome`. On the Chrome Extensions page, enable Developer mode, choose **Load unpacked**, and select the `dist` directory.

<img src="img/dev-mode.png" width="981" />

After editing the source, rebuild and click Reload on the Extensions page. Refresh the GitHub profile to load the changes.

<img src="img/reload-link.png" width="410" />

Run `npm test` for local checks. Run `npm run test:e2e` to build the Chrome extension and check its permissions, rendering, linked highlights, keyboard navigation, drag, Log scale, Flatten and Reset on live GitHub profiles. If a browser check fails, look for `error-screenshot.png` in the project root.

## Community Forks

- [isometric-contributions-plus](https://github.com/Qiuner/isometric-contributions-plus) - Extended version with GitCode integration and additional features

## License

This project is licensed under the [MIT License](http://opensource.org/licenses/MIT).
