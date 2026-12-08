"""Check the map catalogue against the official PDF without rewriting anything.

Reads backend/chat/figures.json and frontend/plan.json and confirms, from the PDF's own text layer:
the file is the verified 2025 plan, every caption sits on its recorded page with its printed label,
the catalogue lists every "Rajah <letter><n>.<n>|" map in the document, and plan.json matches.
It also reports whether the words "tunnel" or "terowong" appear anywhere in the PDF.

Run (needs PyMuPDF: pip install pymupdf):
    python tests/verify_catalogue.py "AWS cendi/source_dl/plan_official_current.pdf" [report.md]
"""
import hashlib
import json
import os
import re
import sys

import fitz  # PyMuPDF

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import build_catalogue  # noqa: E402  (imported for its map_text and caption_of functions; main() is not run)


def squash(text):
    return " ".join(text.split())


def main(pdf_path, report_path=None):
    with open(os.path.join(ROOT, "backend", "chat", "figures.json"), encoding="utf-8") as f:
        catalogue = json.load(f)
    with open(os.path.join(ROOT, "frontend", "plan.json"), encoding="utf-8") as f:
        site = json.load(f)
    data = open(pdf_path, "rb").read()
    doc = fitz.open(stream=data, filetype="pdf")
    texts = [page.get_text() for page in doc]
    problems, lines = [], []

    def check(ok, message):
        lines.append("- %s: %s" % ("ok" if ok else "PROBLEM", message))
        if not ok:
            problems.append(message)

    check(hashlib.sha1(data).hexdigest() == catalogue["source_pdf_sha1"], "PDF is the verified file (sha1 %s)" % catalogue["source_pdf_sha1"][:12])
    check(doc.page_count == catalogue["page_count"] == site["page_count"], "page count is %d in the PDF, figures.json and plan.json" % doc.page_count)

    spec = {row[0]: row for row in build_catalogue.FIGURES}
    for fig in catalogue["figures"]:
        pid, page_number = fig["id"], fig["pdf_page"]
        page = doc[page_number - 1]
        text = squash(texts[page_number - 1])
        labels = set(re.findall(r"\bD-\d{1,3}\b", text))
        issues = []
        try:
            caption = build_catalogue.caption_of(page, pid, spec[pid][4])
        except SystemExit as error:
            caption = None
            issues.append(str(error))
        if caption != fig["caption_ms_exact"]:
            issues.append("caption on the page is %r" % caption)
        if labels != {fig["printed_page_label"]}:
            issues.append("printed labels on the page are %s" % sorted(labels))
        if fig["page_link"] != "%s#page=%d" % (catalogue["source_pdf_url"], page_number):
            issues.append("page link is %s" % fig["page_link"])
        if caption and build_catalogue.map_text(page, caption) != fig["map_text"]:
            issues.append("map_text differs from the page's text layer")
        for key in ("image_file", "image_preview"):
            if not os.path.isfile(os.path.join(ROOT, "frontend", fig[key])):
                issues.append("missing %s" % fig[key])
        mirrored = next((f for f in site["figures"] if f["id"] == pid), None)
        if mirrored != {k: v for k, v in fig.items() if k != "map_text"}:
            issues.append("plan.json record differs")
        check(not issues, "%s on PDF page %d, printed %s%s" % (pid, page_number, fig["printed_page_label"], "" if not issues else ": " + "; ".join(issues)))

    # Every map caption in the document, so a map the catalogue misses shows up here.
    found = {}
    for index, text in enumerate(texts):
        for match in re.finditer(r"Rajah\s+([A-Z]\d+\.\d+)\s*\|", text):
            found.setdefault(match.group(1), []).append(index + 1)
    listed = {fig["id"] for fig in catalogue["figures"]}
    missing = {pid: pages for pid, pages in found.items() if pid not in listed}
    check(not missing, "every 'Rajah <letter><n>.<n>|' caption in the PDF is in the catalogue (%d found)%s"
          % (len(found), "" if not missing else "; not in the catalogue: %s" % missing))
    check(listed <= set(found), "every catalogue map has a caption in the PDF")
    check(site["page_words"] == [len(t.split()) for t in texts], "plan.json words-per-page match the PDF")

    whole = " ".join(texts).lower()
    counts = {word: len(re.findall(word, whole)) for word in ("smart tunnel", "tunnel", "terowong")}
    lines.append("- note: occurrences in the PDF text layer: %s" % ", ".join("%r %d" % item for item in counts.items()))
    check(counts["smart tunnel"] == 0, "the phrase 'smart tunnel' does not appear in the PDF text layer")

    report = "\n".join(["# Catalogue check against the PDF", "", "PDF: %s" % pdf_path, ""] + lines
                       + ["", "%d problem(s)." % len(problems)]) + "\n"
    if report_path:
        with open(report_path, "w", encoding="utf-8") as f:
            f.write(report)
    else:
        print(report)
    return 1 if problems else 0


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit('Usage: python tests/verify_catalogue.py "AWS cendi/source_dl/plan_official_current.pdf" [report.md]')
    sys.exit(main(*sys.argv[1:3]))
