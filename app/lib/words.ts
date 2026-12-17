import type { Card } from "./plan";
export const WORDS = {
  en: {
    why: "Why this map",
    items: "Listed on the map",
    more: "Show all {n}",
    caption: "Council's caption",
    next: "Ask next:",
    explain: "Explain in simple English",
    when: "Does it say when, or how much?",
    aiExplain: "AI explanation based on this map",
    copy: "Copy answer",
    copied: "Answer copied",
    nocopy: "Couldn’t copy. Select the text to copy it manually.",
    copyFallbackLabel: "Selectable answer text",
    hide: "Hide",
    retry: "Try again",
    candidate: "Candidate map",
  },
  ms: {
    why: "Kenapa peta ini",
    items: "Disenaraikan pada peta",
    more: "Tunjukkan semua {n}",
    caption: "Kapsyen majlis",
    next: "Tanya seterusnya:",
    explain: "Terangkan dalam bahasa mudah",
    when: "Bila, dan berapa kosnya?",
    aiExplain: "Penjelasan AI berdasarkan peta ini",
    copy: "Salin jawapan",
    copied: "Jawapan disalin",
    nocopy: "Tidak dapat menyalin. Pilih teks untuk menyalinnya secara manual.",
    copyFallbackLabel: "Teks jawapan untuk disalin",
    hide: "Sembunyikan",
    retry: "Cuba lagi",
    candidate: "Peta calon",
  },
};
export const DRAFT_TEXT = {
  en: {
    confirm: "This is the one: give feedback on this map",
    heading: "Feedback to the council",
    privacy:
      "Officers see your section, this map, your comment and the topic. Your account details stay separate. Leave names, addresses, MyKad numbers and contact details out of your comment.",
    stance: "Where do you stand?",
    stances: { concern: "I have a concern", question: "I have a question", support: "I support it" },
    label: "Your feedback, in your own words",
    prefilled: "This is what you asked earlier. Edit it to say what you want the council to know.",
    send: "Send to the council",
    sending: "Sending...",
    needs: "Choose where you stand and write your feedback first.",
    tooLong: "Shorten your feedback to 4,000 characters or fewer.",
    sent: "Sent. Your reference is",
    filed: "Filed under",
    shown: "The council view shows it now.",
    preview: "Your feedback wasn’t saved. Please try again later.",
    failed: "Your feedback couldn't be sent. Try again in a moment.",
    historical:
      "Historical example: MBPJ's real consultation closed on 27 Oct 2025, so this goes to SuaraPlan's council view, not to MBPJ.",
    copy: "Copy the text",
    copied: "Copied",
    nocopy: "Couldn't copy. Select the text and copy it by hand.",
    title: "FEEDBACK (historical example: consultation closed 27 Oct 2025)",
    fields: {
      document: "Dokumen (Document)",
      area: "Kawasan (Area)",
      map: "Peta (Map)",
      page: "Mukasurat (Page)",
      source: "Sumber (Source)",
      statement: "Penyataan bertulis (Written statement)",
    },
    page: function (card: Card) {
      return card.printed_page_label + " (PDF viewer page " + card.pdf_page + ")";
    },
  },
  ms: {
    confirm: "Ya, ini cadangannya: beri maklum balas tentang peta ini",
    heading: "Maklum balas kepada majlis",
    privacy:
      "Pegawai melihat seksyen anda, peta ini, ulasan anda dan topiknya. Maklumat akaun disimpan berasingan. Jangan sertakan nama, alamat, nombor MyKad atau maklumat hubungan dalam ulasan anda.",
    stance: "Apakah pendirian anda?",
    stances: { concern: "Saya ada kebimbangan", question: "Saya ada soalan", support: "Saya menyokong" },
    label: "Maklum balas anda, dalam kata-kata anda sendiri",
    prefilled: "Ini ialah apa yang anda tanya tadi. Ubah supaya ia menyatakan apa yang anda mahu majlis tahu.",
    send: "Hantar kepada majlis",
    sending: "Menghantar...",
    needs: "Pilih pendirian anda dan tulis maklum balas anda dahulu.",
    tooLong: "Pendekkan maklum balas kepada 4,000 aksara atau kurang.",
    sent: "Dihantar. Nombor rujukan anda ialah",
    filed: "Difailkan di bawah",
    shown: "Paparan majlis menunjukkannya sekarang.",
    preview: "Maklum balas anda tidak disimpan. Sila cuba lagi nanti.",
    failed: "Maklum balas anda tidak dapat dihantar. Cuba lagi sebentar lagi.",
    historical:
      "Contoh sejarah: konsultasi sebenar MBPJ ditutup pada 27 Okt 2025, jadi ini dihantar ke paparan majlis SuaraPlan, bukan kepada MBPJ.",
    copy: "Salin teks",
    copied: "Disalin",
    nocopy: "Tidak dapat menyalin. Pilih teks dan salin secara manual.",
    title: "MAKLUM BALAS (contoh sejarah: konsultasi ditutup 27 Okt 2025)",
    fields: {
      document: "Dokumen",
      area: "Kawasan",
      map: "Peta",
      page: "Mukasurat",
      source: "Sumber",
      statement: "Penyataan bertulis",
    },
    page: function (card: Card) {
      return card.printed_page_label + " (halaman PDF " + card.pdf_page + ")";
    },
  },
};

export function draftRows(card: Card, t: typeof DRAFT_TEXT.en) {
  return [
    [t.fields.document, card.document_title],
    [t.fields.area, card.area],
    [t.fields.map, card.caption],
    [t.fields.page, t.page(card)],
    [t.fields.source, card.page_link],
  ];
}
export function draftText(card: Card, t: typeof DRAFT_TEXT.en, statement: string) {
  const lines = [t.title, ""];
  draftRows(card, t).forEach(function (row) {
    lines.push(row[0] + ": " + row[1]);
  });
  lines.push("", t.fields.statement + ":", statement.trim());
  return lines.join("\n");
}
// Copy with the Clipboard API, or with a hidden text box where a browser doesn't offer it.
export function copyText(text: string) {
  function withTextBox() {
    return new Promise<void>(function (resolve, reject) {
      const area = document.createElement("textarea");
      const focused = document.activeElement;
      let done = false;
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        done = document.execCommand("copy");
      } catch (e) {
        done = false;
      }
      area.remove();
      if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
      if (done) resolve();
      else reject(new Error("copy failed"));
    });
  }
  if (navigator.clipboard && navigator.clipboard.writeText)
    return navigator.clipboard.writeText(text).catch(withTextBox);
  return withTextBox();
}
