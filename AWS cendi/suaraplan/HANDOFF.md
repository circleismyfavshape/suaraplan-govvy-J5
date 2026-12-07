# SuaraPlan: milestone 1 handoff (7 Dec 2026)

**Live app (link-only):** https://partyrock.aws/u/khaled312/9PuApvpP31Yi/SuaraPlan
Built and tested in PartyRock as a 2-widget Flow: Static Text + Chat Box (Claude Sonnet 5). All 8 required tests and 3 edge checks pass on the final prompt. See `test_plan.md`.

## What changed from the brief (read this first)

1. **The plan URL in the brief is dead.** `…/draf_rkk_seksyen_19_51_51a_petaling_jaya.pdf` now returns HTTP 404.
2. **MBPJ's announcement page links a newer file:** `https://www.mbpj.gov.my/sites/default/files/laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf`. It was created 29 Sep 2025 and appears beside the same feedback form, so it is the version exhibited during the 26 Sep – 27 Oct 2025 consultation. The app uses this file.
3. **The earlier research came from an older draft dated April 2024.** I retrieved it from an Internet Archive snapshot. In that draft the figures sit on different pages (B1.3 on PDF page 79, B1.5 on PDF page 83). Its B1.5 caption included "dan Laluan Smart Tunnel".
4. **The 2025 B1.5 is "Cadangan Laluan Baru Di Seksyen 51A".** The phrase "Smart Tunnel" does not appear anywhere in the 2025 PDF's text. Do not mention a Smart Tunnel in the pitch as if it were part of this consultation.

## Verified figures (2025 official file)

| Figure | Exact caption | Printed label | PDF viewer page | Link |
|---|---|---|---|---|
| B1.3 | Rajah B1.3\| Cadangan Penambahbaikan Jalan dan Simpang dengan rizab 20 meter serta 30 meter di Seksyen 51A | D-23 | 68 | …laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf#page=68 |
| B1.5 | Rajah B1.5\| Cadangan Laluan Baru Di Seksyen 51A | D-27 | 72 | …laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf#page=72 |

- **Captions and map images:** verified. I rendered and inspected each page; caption, map, legend and printed label are all on the same page. See `images/`.
- **Links in the app:** the app outputs both links as clickable anchors with exactly these URLs.
- **Page-link landing:** only partly verified. The PDF has no page labels and is served inline, so `#page=68` and `#page=72` should open those pages. I could not click through in a real PDF viewer because the agent's browser downloads PDFs. You need to check this (step 1 below).
- **Not verified:** effects on individual streets, crossings or houses, and whether MBPJ adopted the proposals after 27 Oct 2025.

## Files

| File | What it is |
|---|---|
| `widgets.txt` | Exact widget settings and prompts as built (prompt hash-checked against the live app), plus PartyRock gotchas and an unused Plan B |
| `test_plan.md` | Actual results for all tests, plus the fix history |
| `proposals.json` | Structured figure records with verification status |
| `catalogue.txt` | Plain-text catalogue (embedded in the chat box prompt) |
| `images/B1-3_pdfpage68_150dpi.png`, `images/B1-5_pdfpage72_150dpi.png` | Original map pages with caption and legend |
| `screenshots/app_running_test3_test4_part1.jpg`, `_part2.jpg` | Running app: ambiguous concern → clarifying question → "Maksud saya jalan baru." → B1.5 |
| `screenshots/widget1_edit.jpg` | Static Text edit panel |
| `screenshots/widget2_edit_prompt_1…9.jpg`, `widget2_edit_instructions.jpg`, `widget2_edit_advanced_model.jpg` | Chat Box edit panel: full final prompt (top to bottom), hint/opening message, model |
| `partyrock_builder_prompt.txt` | Builder prompt for a rebuild from scratch (not used: the app was built manually) |
| `../source_dl/plan_official_current.pdf` | Local copy of the official 2025 plan (sha1 9f03c5b8…) |

## What's left for you

1. **Check the links** in desktop Chrome or Edge: open both links from `test_plan.md` and confirm they land on the B1.3 and B1.5 map pages (labels D-23 and D-27). Fill in the "Link landing check" table.
2. **Open the share link in a private/incognito window** to confirm it works signed out.
3. **Making it public** (Anyone on the web) is optional. It is currently "Anyone with the link".

## Pitch answer: "Why not just upload the PDF to a chatbot?"

- The resident never finds, downloads or uploads the 38 MB, 164-page PDF. Its URL has even changed since the earlier draft.
- The figure, caption and page are fixed and verified before any resident uses the app. The model picks between two checked records instead of searching the PDF, so it cannot cite a wrong page.
- When a concern fits both proposals (for example, Jalan 51A/223 appears in both), SuaraPlan asks one plain question instead of guessing (test 10).
- The council form asks for *Kawasan, Mukasurat, Peta*. SuaraPlan gives both the printed page label (D-23) and the viewer page (68), which differ.
