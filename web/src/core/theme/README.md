# Theme core

This directory owns the Soft Violet token catalog, vendored fonts and icons, colour-mode resolution and the first-paint boot script.

`theme-tokens.v1.json` lists the 50 semantic colour tokens a later theme pack may set. `contrast-pairs.v1.json` is the contrast contract those packs will be checked against. `tokens.css` ships Soft Violet light and dark values as `--hos-ref-*` reference tokens and `--hos-*` semantic tokens. Components read only the semantic layer.

`ThemeService` stores `system`, `light` or `dark` in `homeos.appearance.v1`, migrating `homeos.preview.theme.v1` once. The default follows the operating system. `theme-boot.js` applies the saved preference and a same-day resolved cache before first paint. Blocked `localStorage` falls back to the system mode without throwing.

Under **Display settings**, Contrast and Motion each default to System.
Choosing High contrast or Reduced motion enables that option on this display
even when its OS has no preference. HomeOS listens for live system changes
and honours native forced colours. The 3D house uses the same effective
motion setting as the document.

The boot script and ThemeService read the same two browser keys before
first paint and at startup. `homeos.accessibility.contrast.v1` accepts
`more` and `homeos.accessibility.motion.v1` accepts `reduce`. Other values
follow the system. A blocked write keeps the choice until reload.

Fonts are Plus Jakarta Sans and Figtree under the SIL Open Font License 1.1. Starter icons are Lucide SVG files under the ISC license. See [LICENSES.md](LICENSES.md).

`npm run theme-check` rejects raw colours (hex, colour functions and named colours) in stylesheets and inline styles outside the token layer. The shared theme check also rejects the retired variable names in application styles.
