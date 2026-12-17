# Document Render Routing Table

This table maps input document formats to primary rendering tools, ordered fallback tools, security considerations, and Windows‑specific notes.

| Format | Primary Route (tool & flags) | Fallbacks (ordered) | Security Flags | Windows Note |
|-------|------------------------------|---------------------|----------------|--------------|
| PDF | `pandoc "{input}" --pdf-engine=typst -o "{output}.pdf"` | `pdflatex -no-shell-escape -interaction=nonstopmode "{input}.tex"` → `wkhtmltopdf "{input}.html" "{output}.pdf"` → `soffice --headless -env:UserInstallation=file:///TMPDIR/lo-profile-UUID --convert-to pdf:writer_pdf_Export --outdir "{outdir}" "{input}.pdf"` → *deliver source, rendered=false* | No macro formats; ensure no `--shell-escape` flag | Use full path `C:/Program Files/Typst/typst.exe` if not in PATH; quote paths.
| DOCX | `pandoc "{input}.docx" -o "{output}.docx"` | `python-docx write` (via custom script) → `soffice --headless ... --convert-to docx` → *deliver source* | Reject `.docm` macro files | LibreOffice may require `soffice.exe` executable.
| ODT | `pandoc "{input}.odt" -o "{output}.odt"` | `soffice --headless ... --convert-to odt` → *deliver source* | No macro concerns | Same `soffice.exe` note.
| PPTX | `pandoc "{input}.pptx" -t pptx -o "{output}.pptx"` | `python-pptx` script → `soffice --headless ... --convert-to pptx` → *deliver source* | Reject `.pptm` macro files | Ensure PowerPoint fonts are available head‑less.
| PPT (legacy) | `soffice --headless ... --convert-to ppt "{input}.ppt"` | *deliver source* | No macro flag | Use `soffice.exe`.
| RTF | `pandoc "{input}.rtf" -o "{output}.rtf"` | `soffice --headless ... --convert-to rtf` → *deliver source* | No macro | Same note.
| EPUB | `pandoc "{input}.epub" -o "{output}.epub"` | `ebooklib` (Python) → `zip -r "{output}.epub" OCF_structure` → *deliver source* | No macro | Ensure `zip` respects Windows path quoting.
| HTML | *No tool needed* – raw HTML string is served directly. | `pandoc` to other formats if conversion required → *deliver source* | Must sanitize any remote `src`, `href`, or `@import` URLs before rendering. | Edge/Chromium binary path may be versioned; use `C:/Program Files/Microsoft/Edge/Application/msedge.exe` for preview if needed.
| Markdown | *No tool needed* – raw Markdown is accepted. | `pandoc` to other formats if needed → *deliver source* | No macro | Ensure UTF‑8 encoding.
| LaTeX (.tex) | `pdflatex -no-shell-escape -interaction=nonstopmode "{input}.tex"` | `xelatex -no-shell-escape "{input}.tex"` → `lualatex -no-shell-escape "{input}.tex"` → `soffice` conversion via intermediate PDF → *deliver source* | Must NOT include `--shell-escape` flag. | Use MiKTeX `pdflatex.exe`; quote `C:/path/to/file.tex`.
| Typst (.typ) | `typst compile "{input}.typ" "{output}.pdf" --font-path "C:/Windows/Fonts"` | `pandoc` from `.typ` to PDF (if typst unavailable) → *deliver source* | No macro | Path to `typst.exe` may be `C:/Program Files/Typst/typst.exe`.
| ODS | `pandoc "{input}.ods" -o "{output}.ods"` | `soffice --headless ... --convert-to ods` → *deliver source* | No macro | Same LibreOffice note.
| ODP | `pandoc "{input}.odp" -o "{output}.odp"` | `soffice --headless ... --convert-to odp` → *deliver source* | No macro | Same.
| CSV / TSV | *No tool needed* – treat as plain text tables. | `pandoc` to other formats if requested → *deliver source* | No macro | Ensure proper delimiter handling.
| SVG | *No tool needed* – vector image can be embedded or delivered directly. | `inkscape` conversion to PNG if raster needed → *deliver source* | No macro | Use `inkscape.exe` with quoted paths.
| PNG / JPEG | *No tool needed* – binary image delivered as‑is. | `imagemagick` conversion to other formats if needed → *deliver source* | No macro | Use `magick.exe` with proper quoting.
| Plain Text | *No tool needed* – raw text.

**UNCLEAR Items**
- LibreOffice `-env:UserInstallation` flag usage is community‑sourced; not officially documented.
- Chrome/Edge network blocking: no official flag; we rely on local file input and HTML sanitization.
- Compatibility of `python-docx` 1.2.0, `openpyxl` 3.1.5, `python-pptx` 1.0.2, `ebooklib` 0.18, `odfpy` 1.4.1 with Python 3.14 is **UNVERIFIED**; may require back‑ports.
- PyMuPDF is AGPL‑3.0; commercial use requires a paid license – **NOTE** for projects considering it.
- Poppler Windows builds from `oschwartz10612/poppler-windows` are community builds, not official binaries.

*All paths in commands should be quoted with double quotes on Windows (e.g., `"C:/path/file.docx"`).*