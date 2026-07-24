# macOS 27 "Golden Gate" — an HTML re-creation

A working re-creation of macOS 27 that runs entirely in a browser tab. No frameworks,
no build step, no dependencies — plain ES modules, CSS, and the Web Audio / Canvas /
MediaDevices APIs.

```bash
python3 -m http.server 8027
open http://localhost:8027/
```

Press Return at the login screen.

## Assets are the real thing

All 66 app icons were extracted from this Mac via `NSWorkspace.icon(forFile:)`, which is
the same call the Dock and Finder use — so they match the running system exactly, including
apps like Books whose artwork lives in an asset catalog rather than an `.icns`. The 13
wallpapers come from `/System/Library/Desktop Pictures`.

## Design notes (macOS 27 specifics)

Golden Gate is a refinement release aimed at Liquid Glass, and the details it changed are
the ones implemented here:

- **A Liquid Glass tint slider**, the headline fix for the Tahoe readability complaints.
  It runs from *ultra clear* to *fully tinted* and is wired to a single `--lg-tint` custom
  property that every glass surface in the system reads from. It appears in both Control
  Center and System Settings › Appearance.
- **Transparent menu bar by default**, with an opt-in background (View › Show Menu Bar Background).
- **Edge-to-edge sidebars.**
- **One corner radius on every window** (`--r-window: 12px`).
- **iOS-style menu bar battery icon.**

The glass material itself is layered: a blurred + saturated backdrop, a tint, a specular
sheen that tracks the cursor, an inner top highlight, an inner bottom shade, and a hairline
edge stroke. `css/glass.css` has the whole thing.

## What actually works

**System** — boot and login, transparent menu bar with live per-app menus, Dock with cosine
magnification / running indicators / bounce / drag-reorder / context menus, desktop icons
with marquee selection and drag, Spotlight (⌘Space) that does arithmetic and unit conversion
alongside app and file search, Control Center, Notification Center with live widgets, Mission
Control, Launchpad (F4), ⌘Tab switcher, Siri, and system-wide context menus.

**Windows** — drag, 8-way resize, minimize with a genie animation, zoom, full screen, z-order
and focus, edge-snap tiling with a live preview, and the macOS 26+ tiling grid that appears
when you hold the green traffic light.

**Filesystem** — one virtual filesystem, persisted to `localStorage`, shared by Finder,
Terminal, TextEdit, Preview, the desktop, and the Save/Open sheets. A file created in the
shell shows up on the desktop.

**43 apps**, all functional rather than mocked. Highlights:

| App | What is real about it |
|---|---|
| Finder | Icon / list / column / gallery views, navigation, rename, move, duplicate, trash, Get Info, search |
| Terminal | ~35 commands (`ls -la`, `cd`, `cat`, `mkdir`, `rm -rf`, `mv`, `grep`, `wc`, `tree`, `du`, `find`, `neofetch`, `theme`, `launch`…) with tab-completion and history, operating on the real VFS |
| Music | Every track is **synthesised live with the Web Audio API** — oscillators, envelopes, and a noise hi-hat. No audio files. The visualiser is a real `AnalyserNode`. |
| System Settings | Every control mutates live system state: appearance, accent, wallpaper, Liquid Glass tint, dock size/magnification/position, brightness, volume |
| Chess | Playable, with legal move generation, check/checkmate/stalemate detection, and a one-ply search engine |
| Maps | Procedurally drawn city on canvas — pan, zoom, search, drop pins |
| Freeform | Real drawing canvas: pen, shapes, eraser, colours, PNG export |
| Photo Booth / FaceTime / Voice Memos | Real camera and microphone via `getUserMedia` |
| Screenshot | Genuinely rasterises the live DOM and saves the PNG into the VFS |
| Activity Monitor | Live graphs driven by real `performance.memory` and window-manager state |
| Console | A live log — the window manager writes to it as you use the system |
| Digital Color Meter | Samples the actual pixel colour under your cursor |

Safari renders built-in pages (`goldengate.local`, `weather.local`, `file.local`) inline and
attempts real URLs in a frame, falling back gracefully when a site sends `X-Frame-Options`.

## Keyboard

`⌘Space` Spotlight · `⌘Tab` switch apps · `F4` Launchpad · `⌃↑` Mission Control ·
`⌘W` close · `⌘Q` quit · `⌘M` minimize · `⌃⌘F` full screen · `⌃⌥←/→` tile · `⌃⌘Q` lock

## Layout

```
index.html
css/   tokens · glass · system · window · apps
js/    util state fs wm menus menubar dock desktop spotlight
       controlcenter notifications missioncontrol siri dialogs main
js/apps/  finder terminal productivity settings web media misc utilities
icons/       66 PNGs extracted from this Mac
wallpapers/  13 JPGs from /System/Library/Desktop Pictures
```

State lives in `localStorage` under `macos27.*`. System Settings › General › Reset restores
the defaults.

## Caveats

Two things are deliberately not real, because a page cannot do them: arbitrary websites
cannot be framed when they send `X-Frame-Options` (Safari says so and offers a real tab),
and Screenshot's DOM rasteriser goes through SVG `foreignObject`, which the browser will
refuse for cross-origin images. Everything else does what it claims.
