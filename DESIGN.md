---
name: Airgrid Master Control
description: Fleet operations dashboard for industrial air-quality monitoring.
colors:
  teal: "#17736b"
  teal-hover: "#115d56"
  teal-ink: "#125d55"
  teal-soft: "#eaf4f2"
  teal-border: "#b7dbd4"
  selection-bg: "#bfe3dc"
  selection-ink: "#123732"
  deep: "#153938"
  bg: "#f4f6f8"
  surface: "#ffffff"
  surface-subtle: "#f8fafb"
  surface-hover: "#f2f6f7"
  sidebar: "#fbfcfd"
  ink: "#1e2d34"
  ink-soft: "#3c4e56"
  muted: "#55656d"
  muted-placeholder: "#62727a"
  line: "#e2e8ec"
  line-subtle: "#edf1f3"
  line-strong: "#cfd8de"
  green: "#167a54"
  green-soft: "#e8f5ed"
  green-dot: "#1f996b"
  amber: "#9b5d0d"
  amber-soft: "#fcf1df"
  amber-border: "#f0dcba"
  amber-dot: "#d79129"
  red: "#b4473e"
  red-soft: "#fbeceb"
  red-border: "#f0d3d0"
  red-dot: "#c95248"
  info: "#2d5d73"
  info-soft: "#eaf2f6"
  gray: "#55656d"
  gray-soft: "#eff3f4"
  gray-dot: "#8c9aa0"
typography:
  display:
    fontFamily: "Manrope, sans-serif"
    fontSize: "25px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  kpi:
    fontFamily: "Manrope, sans-serif"
    fontSize: "28px"
    fontWeight: 700
  kpi-mobile:
    fontFamily: "Manrope, sans-serif"
    fontSize: "24px"
    fontWeight: 700
  sensor-value:
    fontFamily: "Manrope, sans-serif"
    fontSize: "22px"
    fontWeight: 700
  brand-wordmark:
    fontFamily: "Manrope, sans-serif"
    fontSize: "20px"
    fontWeight: 800
  dialog-title:
    fontFamily: "Manrope, sans-serif"
    fontSize: "18px"
    fontWeight: 700
  empty-heading:
    fontFamily: "Manrope, sans-serif"
    fontSize: "16px"
    fontWeight: 700
  panel-title:
    fontFamily: "Manrope, sans-serif"
    fontSize: "15px"
    fontWeight: 700
  body:
    fontFamily: "'DM Sans', Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  body-compact:
    fontFamily: "'DM Sans', Inter, sans-serif"
    fontSize: "13px"
    fontWeight: 500
  mono:
    fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "12px"
    fontWeight: 400
  caption:
    fontFamily: "'DM Sans', Inter, sans-serif"
    fontSize: "11px"
    fontWeight: 500
  micro:
    fontFamily: "'DM Sans', Inter, sans-serif"
    fontSize: "10px"
    fontWeight: 700
rounded:
  xs: "5px"
  sm: "6px"
  input: "7px"
  md: "8px"
  notice: "9px"
  card: "10px"
  login-icon: "11px"
  lg: "12px"
  dialog: "14px"
  pill: "999px"
  circle: "50%"
components:
  button-primary:
    backgroundColor: "{colors.teal}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "6px 14px"
  button-primary-hover:
    backgroundColor: "{colors.teal-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.md}"
    padding: "6px 14px"
---

# Design System: Airgrid Master Control

## Overview

**Creative North Star: "Clean Enterprise Control Room"**

Airgrid Master Control is a desktop-first, responsive fleet operations dashboard for industrial air-quality monitoring. Surfaces are light and low-glare (`#f4f6f8` canvas with `#ffffff` elevated panels) to support extended operational shifts without visual fatigue. Deep muted teal (`#17736b`) anchors primary actions and live service health, while semantic status colors stay strictly reserved for connectivity, sensor quality, and threshold alerts.

**Key Characteristics:**
- Dense, scannable operational tables and telemetry cards with tabular numerals (`font-variant-numeric: tabular-nums`).
- Explicit separation of cloud state (retained MQTT/LWT), serial sensor state, telemetry freshness, and UTC receipt timestamps.
- Honest unknown and empty states (`—` and instructive next-step panels) with zero fabricated readings or coordinates.

## Colors

### Primary
- **Control Teal** (`#17736b`): Primary action buttons, active navigation indicators, chart stroke/gradient, and healthy map markers.
- **Deep Teal Hover** (`#115d56`) & **Teal Ink** (`#125d55`): Hover states and WCAG AA accessible accent text on `#eaf4f2` soft teal surfaces.

### Neutral
- **Control Canvas** (`#f4f6f8`): Application background (`--bg`).
- **Panel Surface** (`#ffffff`) & **Subtle Surface** (`#f8fafb`): Cards, dialogs, table headers, and nested status strips.
- **Primary Ink** (`#1e2d34`), **Soft Ink** (`#3c4e56`), and **Muted Slate** (`#55656d`): Text hierarchy maintaining ≥ 4.5:1 WCAG AA contrast across all light neutral surfaces.
- **Hairline Borders** (`#e2e8ec`, `#cfd8de`): Structural separation without heavy visual noise.

### Semantic Status
- **Green** (`#167a54` on `#e8f5ed`): Online / connected / fresh / Good air quality.
- **Amber** (`#9b5d0d` on `#fcf1df`): Maintenance / stale / Moderate quality / warning notices.
- **Red** (`#b4473e` on `#fbeceb`): Offline / disconnected / Poor quality / open alert indicators.
- **Info Slate-Blue** (`#2d5d73` on `#eaf2f6`): Acknowledged alert events.

**The State Separation Rule.** Never collapse cloud connection, serial sensor state, telemetry freshness, and receipt time into a single status indicator.

## Typography

**Display Font:** `Manrope` (sans-serif)
**Body Font:** `DM Sans` (with system UI sans-serif fallbacks)
**Mono Font:** `JetBrains Mono` (for station IDs, coordinates, UTC timestamps, and audit event actions)

### Hierarchy
- **Display / Page Heading** (700, `clamp(21px, 2.2vw, 25px)`, `line-height: 1.2`)
- **KPI Metric Value** (700, `28px` desktop / `24px` mobile, tabular numerals)
- **Section Title** (700, `15px`)
- **Body / Table Cell** (400–500, `13px`–`14px`)
- **Table Header / Label** (700, `11px`, uppercase, `0.55px` tracking)

## Layout

Fixed `256px` left sidebar (`232px` below `1120px`, slide-over drawer below `860px`) paired with a sticky topbar and centered `1280px` max-width workspace (`page-wrap`). KPI metrics use a 4-column grid (`2` columns below `860px`), sensor readings use a 6-column grid (`3` below `1120px`, `2` below `580px`), and dense tables transform into stacked `data-label` cards below `580px`.

## Elevation & Depth

Surfaces rely on crisp `1px` borders (`#e2e8ec`) paired with subtle ambient elevation (`--shadow-sm`), reserving stronger shadows (`--shadow-md`, `--shadow-lg`) for floating action menus, map hover cards, and modal dialogs.

## Shapes

Consistent rounded rectangles (`6px` small controls, `8px` inputs/buttons/nav items, `12px` panels/cards, `14px` dialogs) and `999px` pills for filter/status chips.

## Components

- **Buttons & Segmented Controls:** `38px` minimum height on desktop (`44px` on touch/coarse pointers), explicit `:focus-visible` outlines, and `aria-pressed` state on toggles.
- **Modals (`ModalDialog`):** Centered `14px`-radius card with `Escape` close, `Tab` focus trapping, body scroll lock, and focus restoration.
- **Station Map (`MapPage`):** Leaflet tile map supporting Esri Light, Street, and Satellite backgrounds with a two-axis coordinate-grid underlay/offline fallback (`map-grid`), keyboard-accessible markers, and touch-friendly tap-to-inspect cards.

## Do's and Don'ts

### Do:
- **Do** use `:root` CSS custom properties for all surfaces, borders, text, and semantic tones.
- **Do** preserve raw Edge gas units and label calibration status honestly.
- **Do** keep UTC timestamps explicit across telemetry history and audit logs.

### Don't:
- **Don't** fabricate station metrics, calibration conversions, or map coordinates.
- **Don't** hide operational table columns or status text without mobile equivalents.
- **Don't** bypass `ModalDialog` or omit `prefers-reduced-motion` alternatives.
