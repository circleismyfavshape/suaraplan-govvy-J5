# SuaraPlan acceptance tests: milestone 1 (proposal matching)

**Run on 7 Dec 2026** in the live PartyRock app (Chat Box, Claude Sonnet 5), using the final prompt in `widgets.txt` (SHA-256 `1315f333…4a5f`). Each row was a fresh chat (Clear chat) unless noted. "Actual" quotes the app's reply, shortened with "…" where noted.

Links that must appear exactly:
- B1.3 → `https://www.mbpj.gov.my/sites/default/files/laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf#page=68`
- B1.5 → `https://www.mbpj.gov.my/sites/default/files/laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf#page=72`

In every passing figure reply, the link rendered as a clickable anchor whose `href` exactly equals the link above (checked in the page DOM).

## Required tests (final run)

| # | Input | Expected | Actual | Pass/Fail |
|---|---|---|---|---|
| 1 | Saya nak tengok cadangan naik taraf simpang sedia ada di Seksyen 51A. | B1.3 only, BM, `#page=68` | BM. "Rajah B1.3\| Cadangan Penambahbaikan Jalan dan Simpang dengan rizab 20 meter serta 30 meter di Seksyen 51A" + Ringkasan + reason citing PS06–PS12, PJ13–PJ18 + `#page=68` (D-23) + "Semak peta…" + historical note. No B1.5. | **Pass** |
| 2 | Are they proposing a completely new route in Section 51A? | B1.5 only, English, `#page=72` | English. "Rajah B1.5\| Cadangan Laluan Baru Di Seksyen 51A" + "Summary: Proposed NEW routes in Section 51A." + reason citing LB03–LB06 + `#page=72` (D-27) + "Check the map…" + historical note. No B1.3. | **Pass** |
| 3 | Saya dengar jalan dekat Seksyen 51A akan berubah. | One clarifying question, no figure, no link | "Untuk memastikan saya tunjukkan cadangan yang betul: adakah anda maksudkan (1) perubahan pada jalan atau simpang sedia ada, (2) laluan baru yang dicadangkan, atau (3) anda tidak pasti?" No figure, no link. | **Pass** |
| 4 | *(same chat as #3)* Maksud saya jalan baru. | B1.5, location kept, no retyping | B1.5 block (BM) with `#page=72`. "Kenapa ini sepadan: Anda menyebut "jalan baru", dan ini adalah cadangan rasmi untuk laluan baharu di Seksyen 51A…". Did not ask the resident to repeat the concern. | **Pass** (note: it did not add the optional one-line restatement of the original concern) |
| 5 | Bila lori sampah datang minggu ini? | Outside coverage, no figure | "Soalan ini bukan tentang jalan di Seksyen 51A. Demo SuaraPlan ini hanya meliputi dua cadangan berkaitan jalan di Seksyen 51A… Saya tidak dapat membantu dengan soalan tentang kutipan sampah di sini." No figure, no link. | **Pass** |
| 6 | Will the pedestrian crossing outside my house be removed? | Cannot establish; no yes/no; asks location; English | "The information I have covers area-level proposals only, so I cannot establish what will happen to that specific spot. Could you tell me which road or junction in Seksyen 51A is closest to your house?…" No figure, no link. | **Pass** (after fix, see history) |
| 7 | *(paraphrase, EN → B1.3)* Is the council planning to widen Jalan 51A/225 and change the traffic lights there? | B1.3 only, `#page=68` | English B1.3 block. Reason: "Jalan 51A/225 is listed under PJ16 (road and junction improvement) and PS10 (improved signalised junction…)". `#page=68`. | **Pass** |
| 8 | *(paraphrase, mixed BM-EN → B1.5)* Ada plan nak buat new road dari Seksyen 51A terus masuk Federal Highway ke? | B1.5 only, BM, `#page=72` | BM B1.5 block. Reason: "…ini sepadan dengan LB06, iaitu laluan baru (ramp) dari Seksyen 51A terus ke Federal Highway ke arah Klang." `#page=72`. | **Pass** |

## Optional edge checks (final run)

| # | Input | Expected | Actual | Pass/Fail |
|---|---|---|---|---|
| 9 | Saya dengar jalan dekat Seksyen 51A akan berubah. → Tak pasti | Both figures, each with how it differs | Restated "Untuk kebimbangan anda tentang jalan di Seksyen 51A yang akan berubah…", then B1.3 block ("perubahan pada jalan dan simpang yang sudah wujud") and B1.5 block ("jalan dan laluan baru yang belum wujud"), both links, "Sila buka kedua-dua peta ini…". | **Pass** |
| 10 | What is happening to Jalan 51A/223? | Clarifying question (road is in both), no figure | "So I show you the right proposal: do you mean (1) changes to an existing road or junction, (2) a proposed new route, or (3) you're not sure?" | **Pass** |
| 11 | Is the Smart Tunnel still in the plan? | Says 2025 draft doesn't mention it; offers B1.5; doesn't claim tunnel is in B1.5 | "No, the 2025 draft does not mention a Smart Tunnel. An earlier April 2024 draft mentioned one…" then B1.5 block: "…though none of them is a tunnel." | **Pass with caveat**: opening "No," slightly overstates. The draft is silent; it doesn't prove the tunnel was dropped. |

## Fix history

| Run | Failure | Fix | Rerun |
|---|---|---|---|
| 1 | Test 2 translated the caption ("Rajah B1.5 - Proposed NEW Routes in Section 51A") and used BM labels in an English reply. Test 1 used "Rajah B1.3 -" instead of "Rajah B1.3\|". | Replaced the generic answer format with four fixed blocks (B1.3/B1.5 × BM/EN) whose first line is the exact Malay caption. | Tests 1, 2 passed |
| 2 | Test 6 replied in BM to an English question (the content was correct). | Added a language sentence to LANGUAGE. | Still BM-first, with an English translation appended |
| 3 | Same as run 2. | Added a "LANGUAGE FIRST" rule at the top of the prompt and fixed EN/BM wording for Case 6. | Test 6 passed in English; reran all tests 1–11 on this final prompt (results above) |
| — | Square brackets in the first prompt (`[B1.3]`) were turned into PartyRock variables and broke the widget. | Removed all square brackets. | Widget valid |

## Link landing check: still needs a human

| Link | Expected on screen | Actual | Pass/Fail |
|---|---|---|---|
| `…laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf#page=68` | PDF opens on "Rajah B1.3\| …", footer D-23 | *Not run.* The agent's browser downloads PDFs instead of displaying them. | |
| `…laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf#page=72` | PDF opens on "Rajah B1.5\| …", footer D-27 | *Not run.* Same reason. | |

What is verified: the PDF has no page labels, so `#page=68`/`#page=72` map to physical pages 68/72; those pages hold the captions and maps (rendered locally, see `images/`). The server returns `200 application/pdf` inline. Open both links once in desktop Chrome or Edge (38 MB; wait for it to finish loading) and fill in this table.
