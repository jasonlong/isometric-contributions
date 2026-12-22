# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Isometric Contributions is a browser extension (Chrome/Brave, Firefox, Edge) that renders GitHub contribution graphs as isometric 3D pixel art using Canvas 2D. The 3D chart appears above GitHub’s original calendar.

## Commands

- `npm run build` - Build the extension with Parcel
- `npm run dev` - Live GitHub preview in Chrome for Testing. Leave it running during edits so the extension and profile tab reload after successful builds.
- `npm run start` - Parcel watch only
- `npm test` - Run XO linter

## Code Style

Uses XO linter with Prettier enabled:
- No semicolons
- 2-space indentation
- ES modules (`"type": "module"` in package.json)

## Architecture

The extension is a content script that runs on `github.com/*` pages:

**src/iso.js** - Main extension logic:
- Detects GitHub profile pages via `.vcard-names-container`
- Uses MutationObserver to detect when contribution graph loads
- Scrapes contribution data from `.js-calendar-graph-table` DOM elements
- Calculates stats (total, streaks, best day, averages)
- Mounts the interactive chart and handles profile navigation

**src/iso.css** - Styles the chart, stats and linked calendar highlight

**src/chart.js** - Chart controls, theme colors and linked calendar selection

**src/renderer.js** - Canvas 2D bar rendering and pointer hit testing

**src/manifest.json** - Manifest v3 extension configuration
