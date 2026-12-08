"""Build the full-plan map catalogue (backend/chat/figures.json) and map images from the official PDF.

Every caption, printed page label and page number is read from the PDF's own text layer and
checked here; nothing is typed in by hand except the plain-language summary of each caption.
The run stops if the PDF is not the verified 2025 file or if any check fails.

Run (needs PyMuPDF: pip install pymupdf):
    python scripts/build_catalogue.py "AWS cendi/source_dl/plan_official_current.pdf"
"""
import datetime
import hashlib
import json
import os
import re
import sys

import fitz  # PyMuPDF

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDF_SHA1 = "9f03c5b853e71e8dae03ce4bcd20854b0818bf86"
PDF_URL = "https://www.mbpj.gov.my/sites/default/files/laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf"
PLAN_AREA = "Kawasan RKK Seksyen 19, 51 & 51A"

THEMES = {
    "zoning": {"en": "Land use and zoning", "ms": "Guna tanah dan zon"},
    "roads": {"en": "Roads and junctions", "ms": "Jalan dan simpang"},
    "wifi": {"en": "Public wifi", "ms": "Wifi awam"},
    "parks": {"en": "Parks and playgrounds", "ms": "Taman dan taman permainan"},
    "economy": {"en": "Jobs, transit and health", "ms": "Ekonomi, transit dan kesihatan"},
}

# id, pdf page, theme, area, caption continuation on the next line (if the caption wraps), summary EN, summary BM
FIGURES = [
    ("A1.1", 47, "zoning", "Seksyen 19", None,
     "Proposed land-use zones for Section 19.", "Cadangan zon guna tanah untuk Seksyen 19."),
    ("A1.2", 50, "zoning", "Seksyen 51", None,
     "Proposed land-use zones for Section 51.", "Cadangan zon guna tanah untuk Seksyen 51."),
    ("A1.3", 54, "zoning", "Seksyen 51A", None,
     "Proposed land-use zones for Section 51A.", "Cadangan zon guna tanah untuk Seksyen 51A."),
    ("B1.1", 62, "roads", "Seksyen 19", None,
     "Proposed upgrades to existing roads and junctions in Section 19 (30 m road reserve).",
     "Cadangan menaik taraf jalan dan simpang sedia ada di Seksyen 19 (rizab jalan 30 meter)."),
    ("B1.2", 65, "roads", "Seksyen 51", "Seksyen 51",
     "Proposed upgrades to existing roads and junctions in Section 51 (20 m and 30 m road reserves).",
     "Cadangan menaik taraf jalan dan simpang sedia ada di Seksyen 51 (rizab jalan 20 dan 30 meter)."),
    ("B1.3", 68, "roads", "Seksyen 51A", "Seksyen 51A",
     "Proposed upgrades to EXISTING roads and junctions in Section 51A.",
     "Cadangan menaik taraf jalan dan simpang SEDIA ADA di Seksyen 51A."),
    ("B1.4", 70, "roads", "Seksyen 51", None,
     "Proposed new routes in Section 51.", "Cadangan laluan baru di Seksyen 51."),
    ("B1.5", 72, "roads", "Seksyen 51A", None,
     "Proposed NEW routes in Section 51A.", "Cadangan laluan BAHARU di Seksyen 51A."),
    ("C1.1", 76, "wifi", "Seksyen 19", "Seksyen 19",
     "Proposed public wifi street poles (Smart Street Poles) in Section 19, shown on the zoning plan.",
     "Cadangan lokasi tiang lampu pintar dengan wifi awam (Smart Street Poles) di Seksyen 19, pada pelan zon guna tanah."),
    ("C1.2", 77, "wifi", "Seksyen 51", "Seksyen 51",
     "Proposed public wifi street poles (Smart Street Poles) in Section 51, shown on the zoning plan.",
     "Cadangan lokasi tiang lampu pintar dengan wifi awam (Smart Street Poles) di Seksyen 51, pada pelan zon guna tanah."),
    ("C1.3", 78, "wifi", "Seksyen 51A", "Seksyen 51A",
     "Proposed public wifi street poles (Smart Street Poles) in Section 51A, shown on the zoning plan.",
     "Cadangan lokasi tiang lampu pintar dengan wifi awam (Smart Street Poles) di Seksyen 51A, pada pelan zon guna tanah."),
    ("E1.1", 112, "parks", "Seksyen 19", None,
     "Proposed improvements to recreation areas and playgrounds in Section 19.",
     "Cadangan penambahbaikan kawasan rekreasi dan lot permainan di Seksyen 19."),
    ("E1.2", 113, "parks", "Seksyen 51A", None,
     "Proposed improvements to recreation areas and playgrounds in Section 51A.",
     "Cadangan penambahbaikan kawasan rekreasi dan lot permainan di Seksyen 51A."),
    ("E1.3", 114, "parks", "Seksyen 19", None,
     "Proposed improvement of the playground on Jalan 19/9.",
     "Cadangan penambahbaikan lot permainan di Jalan 19/9."),
    ("E1.4", 116, "parks", PLAN_AREA, None,
     "Proposed landscaping along the railway reserve.",
     "Cadangan landskap di rizab landasan kereta api."),
    ("H1.1", 138, "economy", PLAN_AREA, None,
     "Proposed zone for high-tech and semiconductor industry.",
     "Cadangan zon industri berteknologi tinggi dan semikonduktor."),
    ("H1.2", 140, "economy", PLAN_AREA, None,
     "Transit-oriented development (TOD) areas around rail stations.",
     "Kawasan pembangunan berorientasikan transit (TOD) di sekitar stesen rel."),
    ("H1.3", 142, "economy", PLAN_AREA, None,
     "Proposed health hub and care-economy network.",
     "Cadangan pusat tumpuan kesihatan dan jaringan ekonomi penjagaan."),
]

BOILERPLATE = [
    r"Sumber: Kajian Rancangan Kawasan Khas Seksyen 19, 51 Dan 51A Petaling Jaya",
    r"Rajah 1\.4 \| Pelan Hierarki Petempatan",
    r"PELAN LOKASI", r"W\.P\. KUALA LUMPUR", r"PETUNJUK:", r"1: 12,000", r"\bD-\d+\b",
]


def caption_of(page, fig_id, continuation):
    for block in page.get_text("blocks"):
        lines = block[4].split("\n")
        starts = [i for i, line in enumerate(lines) if line.strip().startswith("Rajah %s|" % fig_id)]
        if starts:
            # The caption is its own line plus the lines after it in the same block. An earlier line in
            # the block (leftover template text such as "Rajah 1.4 | Pelan Hierarki Petempatan") is not.
            text = " ".join(" ".join(lines[starts[0]:]).split())
            if continuation:
                below = [b for b in page.get_text("blocks")
                         if " ".join(b[4].split()) == continuation and -5 <= b[1] - block[3] < 40]
                if not below:
                    raise SystemExit("%s: caption continuation %r not found under the caption" % (fig_id, continuation))
                text = text + " " + continuation
            return text
    raise SystemExit("%s: caption not found on its page" % fig_id)


def map_text(page, caption):
    text = " ".join(page.get_text().split()).replace(caption, " ")
    for pattern in BOILERPLATE:
        text = re.sub(pattern, " ", text)
    text = re.sub(r"[^\w\s/().,&'-]", " ", text)
    words = [w for w in text.split() if not re.fullmatch(r"[\d.,%]+", w)]
    return " ".join(words)[:600]


def main(pdf_path):
    data = open(pdf_path, "rb").read()
    if hashlib.sha1(data).hexdigest() != PDF_SHA1:
        raise SystemExit("This is not the verified 2025 plan PDF (sha1 mismatch).")
    doc = fitz.open(stream=data, filetype="pdf")
    images_dir = os.path.join(ROOT, "frontend", "images")
    with open(os.path.join(ROOT, "backend", "chat", "proposals.json"), encoding="utf-8") as f:
        verified = {p["id"]: p for p in json.load(f)["proposals"]}

    figures = []
    for fig_id, pdf_page, theme, area, continuation, summary_en, summary_ms in FIGURES:
        page = doc[pdf_page - 1]
        caption = caption_of(page, fig_id, continuation)
        labels = set(re.findall(r"\bD-\d{1,3}\b", page.get_text()))
        if len(labels) != 1:
            raise SystemExit("%s: expected one printed label on PDF page %d, found %s" % (fig_id, pdf_page, sorted(labels)))
        label = labels.pop()
        if fig_id in verified:
            # The two hand-verified records stay the source of truth for their own images.
            v = verified[fig_id]
            if (v["caption_ms_exact"], v["pdf_page"], v["printed_page_label"]) != (caption, pdf_page, label):
                raise SystemExit("%s: differs from the hand-verified record in proposals.json" % fig_id)
            image = v["image_file"]
            preview = image.rsplit(".", 1)[0] + "_preview.jpg"
        else:
            stem = "%s_pdfpage%d" % (fig_id.replace(".", "-"), pdf_page)
            image = "images/%s_150dpi.jpg" % stem
            preview = "images/%s_preview.jpg" % stem
            page.get_pixmap(dpi=150).save(os.path.join(ROOT, "frontend", image), jpg_quality=88)
            page.get_pixmap(dpi=110).save(os.path.join(ROOT, "frontend", preview), jpg_quality=80)
        figures.append({
            "id": fig_id,
            "theme": theme,
            "area": area,
            "caption_ms_exact": caption,
            "summary_en": summary_en,
            "summary_ms": summary_ms,
            "printed_page_label": label,
            "pdf_page": pdf_page,
            "page_link": "%s#page=%d" % (PDF_URL, pdf_page),
            "image_file": image,
            "image_preview": preview,
            "map_text": map_text(page, caption),
        })
        print("%-5s page %3d  %-5s  %s" % (fig_id, pdf_page, label, caption))

    out = {
        "built_on": datetime.date.today().isoformat(),
        "built_by": "scripts/build_catalogue.py",
        "source_pdf_sha1": PDF_SHA1,
        "source_pdf_url": PDF_URL,
        "page_count": doc.page_count,
        "method": "Captions, printed labels and page numbers read from the PDF text layer and checked by this script. "
                  "Map images rendered from the same pages. Summaries are plain-language restatements of each caption. "
                  "map_text is the page's own text layer (legend and place names), given to the model only to route a concern.",
        "themes": THEMES,
        "figures": figures,
    }
    with open(os.path.join(ROOT, "backend", "chat", "figures.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
        f.write("\n")

    # Static copy for the website: the same checked records (without map_text) and the number of
    # words on every page, which the page waveform draws. Nothing here is generated by AI.
    site = {
        "source_pdf_url": PDF_URL,
        "document_title": "Draf Rancangan Kawasan Khas (RKK) Seksyen 19, 51 & 51A, Petaling Jaya",
        "page_count": doc.page_count,
        "page_words": [len(p.get_text().split()) for p in doc],
        "themes": THEMES,
        "figures": [{k: v for k, v in fig.items() if k != "map_text"} for fig in figures],
    }
    with open(os.path.join(ROOT, "frontend", "plan.json"), "w", encoding="utf-8") as f:
        json.dump(site, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print("Wrote %d figures." % len(figures))


if __name__ == "__main__":
    main(sys.argv[1])
