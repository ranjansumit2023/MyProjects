INCOME TAX FILER (ITR-3, assessment year 2026-27)

app/            the page: index.html, app.js (screen, saving, reading papers), engine.js (tax rules), reader.js (reads the filed ITR-3), checks.js (draft and checks)
app/lib/        pdf.js 3.11.174 and SheetJS 0.20.3 (control characters written as escapes, nothing else changed)
tests/          node --test tests/engine.test.js tests/reader.test.js tests/checks.test.js
                node tests/page.test.js <folder>   (real browser; needs playwright, python3 with pypdf and reportlab)

This repository is PUBLIC. Never put a real return, PAN, Aadhaar or any real tax figure in it. All test figures are invented.
Each new year: update RULES and dates in engine.js, the challan date bands and official format in reader.js, and the store path in app.js.
