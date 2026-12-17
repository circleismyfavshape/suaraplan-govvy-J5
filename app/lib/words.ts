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
    open: "Open map",
    sourceDetails: "Source details",
    aiExplain: "AI explanation based on this map",
    from: "From the council's map",
    page: "page",
    zoom: "Enlarge map",
    copy: "Copy answer",
    copied: "Answer copied",
    nocopy: "Couldn’t copy. Select the text to copy it manually.",
    copyFallbackLabel: "Selectable answer text",
    hide: "Hide",
    retry: "Try again",
  },
  ms: {
    why: "Kenapa peta ini",
    items: "Disenaraikan pada peta",
    more: "Tunjukkan semua {n}",
    caption: "Kapsyen majlis",
    next: "Tanya seterusnya:",
    explain: "Terangkan dalam bahasa mudah",
    when: "Bila, dan berapa kosnya?",
    open: "Buka peta",
    sourceDetails: "Butiran sumber",
    aiExplain: "Penjelasan AI berdasarkan peta ini",
    from: "Daripada peta majlis",
    page: "halaman",
    zoom: "Besarkan peta",
    copy: "Salin jawapan",
    copied: "Jawapan disalin",
    nocopy: "Tidak dapat menyalin. Pilih teks untuk menyalinnya secara manual.",
    copyFallbackLabel: "Teks jawapan untuk disalin",
    hide: "Sembunyikan",
    retry: "Cuba lagi",
  },
};
export const DRAFT_TEXT = {
  en: {
    confirm: "This is the one: prepare a feedback draft",
    heading: "Feedback draft",
    closed:
      "This consultation closed on 27 Oct 2025, so this draft can't be submitted. Copy it for your own records.",
    label: "Your observation or question, in your own words",
    prefilled:
      "This is what you asked earlier. Edit it to say what you want to ask or tell the council.",
    empty: "Write your observation or question first.",
    preview: "Text that will be copied",
    copy: "Copy draft",
    copied: "Draft copied",
    count: {
      heading: "Tell the council where you stand",
      note: "Adds your view to the anonymous count the council sees for this map. SuaraPlan keeps only the map, your choice and the topic, never your words. This is not a formal submission to MBPJ.",
      stances: { support: "I support it", concern: "I have a concern", question: "I have a question" },
      send: "Add my view",
      sending: "Adding your view...",
      done: "Your view was added to the council's count.",
      topic: "Counted under: ",
      preview: "Saving feedback is temporarily unavailable. Please try again later.",
      failed: "Your view couldn't be added. Try again in a moment.",
    },
    failed: "Couldn't copy. Select the text above and copy it by hand.",
    title: "FEEDBACK DRAFT (historical example: consultation closed 27 Oct 2025)",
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
    confirm: "Ya, ini cadangannya: sediakan draf maklum balas",
    heading: "Draf maklum balas",
    closed:
      "Konsultasi ini ditutup pada 27 Okt 2025, jadi draf ini tidak boleh dihantar. Salin untuk simpanan anda sendiri.",
    label: "Pemerhatian atau soalan anda, dalam kata-kata anda sendiri",
    prefilled:
      "Ini ialah apa yang anda tanya tadi. Ubah supaya ia menyatakan apa yang anda mahu tanya atau beritahu majlis.",
    empty: "Tulis pemerhatian atau soalan anda dahulu.",
    preview: "Teks yang akan disalin",
    copy: "Salin draf",
    copied: "Draf disalin",
    count: {
      heading: "Beritahu majlis pendirian anda",
      note: "Menambah pandangan anda ke dalam kiraan tanpa nama yang dilihat majlis untuk peta ini. SuaraPlan hanya menyimpan peta, pilihan anda dan topik, bukan kata-kata anda. Ini bukan penghantaran rasmi kepada MBPJ.",
      stances: { support: "Saya menyokong", concern: "Saya ada kebimbangan", question: "Saya ada soalan" },
      send: "Tambah pandangan saya",
      sending: "Menambah pandangan anda...",
      done: "Pandangan anda telah ditambah ke dalam kiraan majlis.",
      topic: "Dikira di bawah: ",
      preview: "Penyimpanan maklum balas tidak tersedia buat sementara waktu. Sila cuba lagi nanti.",
      failed: "Pandangan anda tidak dapat ditambah. Cuba lagi sebentar lagi.",
    },
    failed: "Tidak dapat menyalin. Pilih teks di atas dan salin secara manual.",
    title: "DRAF MAKLUM BALAS (contoh sejarah: konsultasi ditutup 27 Okt 2025)",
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
