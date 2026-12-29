# Theme core

This directory owns the Soft Violet token catalog, vendored fonts and icons, colour-mode resolution and the first-paint boot script.

`theme-tokens.v1.json` lists the 50 semantic colour tokens a later theme pack may set. `contrast-pairs.v1.json` is the contrast contract those packs will be checked against. `tokens.css` ships Soft Violet light and dark values as `--hos-ref-*` reference tokens and `--hos-*` semantic tokens. Components read only the semantic layer. `legacy-shim.css` maps the preview's older `--page`, `--text` and related names onto those tokens so unmigrated screens keep working.

`ThemeService` stores `system`, `light` or `dark` in `homeos.appearance.v1`, migrating `homeos.preview.theme.v1` once. The default follows the operating system. `theme-boot.js` applies the saved preference and a same-day resolved cache before first paint. Blocked `localStorage` falls back to the system mode without throwing.

Fonts are Plus Jakarta Sans and Figtree under the SIL Open Font License 1.1. Starter icons are Lucide SVG files under the ISC license. See [LICENSES.md](LICENSES.md).

`npm run theme-check` rejects raw colours (hex, colour functions and named colours) in stylesheets and inline styles outside the token layer. Files still awaiting migration have a recorded count that only goes down.
