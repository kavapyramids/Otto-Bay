> **DRAFT for review by a New Zealand lawyer. Not legal advice. Not signed or in force.**

# Ottobay: Third-Party Notices

Ottobay is made by KP Enterprise, a partnership of Karlos Hennings and [EYAD FULL LEGAL NAME], who own it. It includes open-source software made by others. This page lists that software, its licence and its copyright notice, as those licences require.

**About this file**

- This file will become an in-app "Open-source licences" page later.
- It covers code shipped to people's browsers: the direct runtime dependencies in `package.json` and the packages they pull in at runtime. Versions are those installed on 27 November 2026.
- Build-only tools (Vite, TypeScript, Tailwind CSS, Vitest, Playwright, oxlint and the testing libraries) are not shipped to users, so they are not listed [check]. Tailwind generates CSS at build time; lawyer to confirm no notice is needed for the generated styles [check].
- The Cloudflare Turnstile robot check script is loaded from Cloudflare under Cloudflare's own terms. It is not open source and is not listed here.

## 1. Software

### 1.1 Direct dependencies

| Package | Version | Licence | Copyright notice |
|---|---|---|---|
| @date-fns/tz | 1.5.0 | MIT | Copyright © 2024 Sasha Koss |
| @supabase/supabase-js | 2.119.2 | MIT | Copyright (c) 2020 Supabase |
| date-fns | 4.4.0 | MIT | Copyright (c) 2021 Sasha Koss and Lesha Koss https://kossnocorp.mit-license.org |
| lucide-react | 1.77.0 | ISC, and MIT for icons derived from Feather | Copyright (c) 2026 Lucide Icons and Contributors; Copyright (c) 2013-present Cole Bemis (Feather-derived icons) |
| react | 19.3.1 | MIT | Copyright (c) Meta Platforms, Inc. and affiliates. |
| react-dom | 19.3.1 | MIT | Copyright (c) Meta Platforms, Inc. and affiliates. |
| react-router | 8.5.2 | MIT | Copyright (c) React Training LLC 2015-2019; Copyright (c) Remix Software Inc. 2020-2021; Copyright (c) Shopify Inc. 2022-2023 |

### 1.2 Packages pulled in at runtime

| Package | Version | Pulled in by | Licence | Copyright notice |
|---|---|---|---|---|
| @supabase/auth-js | 2.119.2 | supabase-js | MIT | Copyright (c) 2020 Supabase |
| @supabase/functions-js | 2.119.2 | supabase-js | MIT | Copyright (c) 2020 Supabase |
| @supabase/postgrest-js | 2.119.2 | supabase-js | MIT | Copyright (c) 2020 Supabase |
| @supabase/realtime-js | 2.119.2 | supabase-js | MIT | Copyright (c) 2020 Supabase |
| @supabase/storage-js | 2.119.2 | supabase-js | MIT | Copyright (c) 2020 Supabase |
| @supabase/phoenix | 0.4.5 | realtime-js | MIT | Copyright (c) 2014 Chris McCord |
| iceberg-js | 0.8.1 | storage-js | MIT | Copyright (c) 2025 Supabase |
| tslib | 2.8.1 | Supabase packages | 0BSD | Copyright (c) Microsoft Corporation. |
| scheduler | 0.28.0 | react-dom | MIT | Copyright (c) Meta Platforms, Inc. and affiliates. |
| @remix-run/route-pattern | 0.22.1 | react-router | MIT | Copyright (c) 2025 Shopify Inc. |
| cookie-es | 3.1.1 | react-router | MIT | Cookie-es copyright (c) Pooya Parsa; Copyright (c) 2012-2014 Roman Shtylman; Copyright (c) 2015 Douglas Christopher Wilson; Copyright (c) 2015 Nathan Friedly |

The bundler drops code the app does not use, so some of these may not end up in the shipped files. They are listed to be safe [check].

## 2. Fonts

These fonts are loaded from Google Fonts (fonts.googleapis.com and fonts.gstatic.com). KP does not copy or change the font files.

| Font | Licence | Copyright notice |
|---|---|---|
| Outfit | SIL Open Font License 1.1 | Copyright 2021 The Outfit Project Authors (https://github.com/Outfitio/Outfit-Fonts) |
| Inter | SIL Open Font License 1.1 | Copyright 2020 The Inter Project Authors (https://github.com/rsms/inter) |
| JetBrains Mono | SIL Open Font License 1.1 | Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono) |

Confirmed against the OFL.txt files in Google's public google/fonts repository on 2026-11-28. The full licence text is at https://openfontlicense.org.

## 3. Licence texts

### 3.1 MIT License

Applies to every package marked MIT above, with that package's copyright notice in place of the first line.

```
MIT License

Copyright (c) [YEAR AND HOLDER, AS LISTED ABOVE]

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### 3.2 ISC License (lucide-react)

```
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

Some Lucide icons are derived from the Feather project and are under the MIT License (section 3.1) with the notice "Copyright (c) 2013-present Cole Bemis". The list of those icons is in lucide-react's LICENSE file.

### 3.3 Zero-Clause BSD (0BSD) License (tslib)

```
Copyright (c) Microsoft Corporation.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR
OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.
```

0BSD does not require this notice. It is included as a courtesy.

## Notes for the lawyer

1. **Scope.** Only browser-shipped code is listed. Confirm build-only tools need no notice, and that Tailwind-generated CSS needs none [check].
2. **Bundled or not.** Transitive packages are listed even where the bundler may have removed them [check]. Over-listing seems harmless; confirm.
3. **One MIT text with listed notices.** The MIT text is given once, with each holder's notice in the tables. Confirm this meets the "copyright notice and this permission notice shall be included" condition, or whether each package's full LICENSE file should be reproduced.
4. **Fonts.** KP does not redistribute the font files (Google serves them), so the OFL text is linked rather than copied. Confirm this is enough. Separately, loading fonts from Google sends each visitor's IP address to Google: that belongs in the privacy notice, or the fonts could be self-hosted (then include the full OFL text and the "Plex" reserved name rule).
5. **Edge Functions.** Server code in Supabase Edge Functions may import further libraries (for example for web push). It is not shipped to users, so it is not listed here [check whether any licence requires notice for server-side use].
6. **Keeping it current.** The list must be regenerated whenever dependencies change. A build step that produces this page from the installed packages is recommended.
