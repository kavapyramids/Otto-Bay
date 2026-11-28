# Fonts served from the site

Ottobay serves its three typefaces itself, so no page view sends anything to Google and the Content-Security-Policy in `vercel.json` allows no outside font or style host. Karlos approved the download on 29 Nov 2026.

Each family has two files: the Latin subset (U+0000-00FF and the usual punctuation and currency signs) and the Latin-extended subset (U+0100 onwards: macrons such as ā and ō, and other accented letters). Each is a variable font in `woff2`, downloaded unchanged from Google Fonts' own file host (`fonts.gstatic.com`), the same files the site loaded from before. A variable file holds every weight, so one file per family covers all of them. `src/index.css` declares one `@font-face` per weight the app uses: Outfit 600 and 700, Inter 400 and 600, JetBrains Mono 500 and 600 (the same declarations Google's stylesheet gave).

| File | Family | Source | Bytes | SHA-256 |
|---|---|---|---|---|
| `Outfit-latin.woff2` | Outfit | https://fonts.gstatic.com/s/outfit/v15/QGYvz_MVcBeNP4NJtEtq.woff2 | 32292 | `6c18d579fd87c3776be068b762cbc83fde3acb543d49eabd3ade842eb987e887` |
| `Inter-latin.woff2` | Inter | https://fonts.gstatic.com/s/inter/v20/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7.woff2 | 48256 | `3100e775e8616cd2611beecfa23a4263d7037586789b43f035236a2e6fbd4c62` |
| `JetBrainsMono-latin.woff2` | JetBrains Mono | https://fonts.gstatic.com/s/jetbrainsmono/v24/tDbv2o-flEEny0FZhsfKu5WU4zr3E_BX0PnT8RD8yKwBNntkaToggR7BYRbKPxDcwg.woff2 | 31432 | `83c005d49d8a6a50474c73a5a36ac0468076e9c4a29da7bdb14995d80560a5be` |
| `Outfit-latin-ext.woff2` | Outfit | https://fonts.gstatic.com/s/outfit/v15/QGYvz_MVcBeNP4NJuktqQ4E.woff2 | 14808 | `0f53d1c03b3918d744a843b5039001ee31695ca1e255e3914188df81beb461e9` |
| `Inter-latin-ext.woff2` | Inter | https://fonts.gstatic.com/s/inter/v20/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa25L7SUc.woff2 | 85068 | `34b9c504cab7a73e37b746343a449132e56cf7b5481af2cb81dc74dcff25c956` |
| `JetBrainsMono-latin-ext.woff2` | JetBrains Mono | https://fonts.gstatic.com/s/jetbrainsmono/v24/tDbv2o-flEEny0FZhsfKu5WU4zr3E_BX0PnT8RD8yKwBNntkaToggR7BYRbKPx7cwhsk.woff2 | 11624 | `db5ff4db83e580426280e9337a58dc57d3a83784a1b03ad80914651594441d52` |

Total: 223,480 bytes (111,980 Latin and 111,500 Latin-extended). The Latin-extended files are declared in `src/index.css` with Google's own `unicode-range` and are not preloaded, so a page downloads them only when it shows a character in that range. Chromium draws a macron from the Latin file's combining macron (U+0304), so in practice they are mostly a safety net for other browsers and other accented letters; `e2e/csp.spec.ts` proves both paths.

## Licence

All three families are licensed under the SIL Open Font License, Version 1.1. The licence text, with each family's copyright line, sits beside the fonts (copied from the Google Fonts font repository, `ofl/<family>/OFL.txt`):

- `OFL-Outfit.txt`: Copyright 2021 The Outfit Project Authors (https://github.com/Outfitio/Outfit-Fonts)
- `OFL-Inter.txt`: Copyright 2020 The Inter Project Authors (https://github.com/rsms/inter)
- `OFL-JetBrainsMono.txt`: Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono)

None of the three copyright lines declares a Reserved Font Name. The fonts are redistributed unmodified, with the licence and copyright notice kept with them, and are not sold on their own.

## Changing a file

File names carry no version, so the cache header in `vercel.json` for `/fonts/*` is one week, not "immutable". If a font file is ever replaced, give it a new name (and update `src/index.css` and the preloads in `index.html`) and a longer cache becomes safe.
