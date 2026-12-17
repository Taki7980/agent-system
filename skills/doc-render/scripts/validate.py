#!/usr/bin/env python3
"""validate.py – Validate a rendered document by format and file structure.

Usage:
    python validate.py --file=<path> --format=<fmt>

Exits 0 if valid; exits 1 with error to stderr if not.
"""

import argparse
import sys
import zipfile
from pathlib import Path


def fail(msg: str) -> None:
    print(f"ERROR: {msg}", file=sys.stderr)
    sys.exit(1)


def validate(file_path: str, fmt: str) -> None:
    p = Path(file_path)
    f = fmt.lower()

    # --- 1. Existence and size ---
    if not p.exists():
        fail(f"file not found: {file_path}")
    if p.stat().st_size == 0:
        fail(f"file is empty: {file_path}")

    # --- 2. Format-specific magic / structure checks ---

    if f == "pdf":
        with open(file_path, "rb") as fh:
            magic = fh.read(4)
        if magic != b"%PDF":
            fail(f"not a valid PDF (bad magic bytes): {file_path}")

    elif f in ("docx", "xlsx", "pptx", "ods", "odp", "odt"):
        try:
            with zipfile.ZipFile(file_path, "r") as zf:
                zf.namelist()  # just verify it's a readable ZIP
        except zipfile.BadZipFile:
            fail(f"not a valid ZIP/Office Open XML file: {file_path}")
        except Exception as e:
            fail(f"error reading ZIP for {fmt}: {e}")

    elif f == "epub":
        # Must be valid ZIP and first entry must be 'mimetype' with correct content
        try:
            with zipfile.ZipFile(file_path, "r") as zf:
                names = zf.namelist()
                if not names or names[0] != "mimetype":
                    fail(f"EPUB invalid: first entry in ZIP must be 'mimetype', got {names[0] if names else '(empty)'}: {file_path}")
                mt = zf.read("mimetype").decode("utf-8", errors="replace").strip()
                if mt != "application/epub+zip":
                    fail(f"EPUB invalid: mimetype content is '{mt}', expected 'application/epub+zip': {file_path}")
        except zipfile.BadZipFile:
            fail(f"EPUB is not a valid ZIP file: {file_path}")
        except SystemExit:
            raise
        except Exception as e:
            fail(f"error reading EPUB: {e}")

    elif f in ("html", "htm"):
        with open(file_path, "r", encoding="utf-8", errors="replace") as fh:
            head = fh.read(300)
        if "<html" not in head.lower() and "<!doctype" not in head.lower():
            fail(f"not a valid HTML file (no <html or <!DOCTYPE in first 300 chars): {file_path}")

    elif f in ("markdown", "md"):
        # Just exists + non-empty (already checked above)
        pass

    elif f in ("jpeg", "jpg"):
        with open(file_path, "rb") as fh:
            magic = fh.read(2)
        if magic != b"\xff\xd8":
            fail(f"not a valid JPEG (bad magic bytes FF D8): {file_path}")

    elif f == "png":
        with open(file_path, "rb") as fh:
            magic = fh.read(4)
        if magic != b"\x89PNG":
            fail(f"not a valid PNG (bad magic bytes 89 50 4E 47): {file_path}")

    elif f in ("tex", "latex"):
        with open(file_path, "rb") as fh:
            first = fh.read(1)
        if not first:
            fail(f"LaTeX file is empty: {file_path}")
        # not binary: first byte should be printable ASCII or UTF-8 text
        if first[0] > 127:
            fail(f"LaTeX file appears binary (first byte 0x{first[0]:02X}): {file_path}")

    elif f in ("typst", "typ"):
        with open(file_path, "rb") as fh:
            first = fh.read(1)
        if not first:
            fail(f"Typst file is empty: {file_path}")
        if first[0] > 127:
            fail(f"Typst file appears binary (first byte 0x{first[0]:02X}): {file_path}")

    elif f == "svg":
        with open(file_path, "rb") as fh:
            head_bytes = fh.read(300)
        head_str = head_bytes.decode("utf-8", errors="replace")
        if "<svg" not in head_str.lower():
            fail(f"not a valid SVG (no '<svg' in first 300 bytes): {file_path}")

    elif f == "rtf":
        with open(file_path, "rb") as fh:
            magic = fh.read(4)
        # RTF starts with {\rtf  — bytes: 7B 5C 72 74
        if magic not in (b"{\\rt", b"{\rtf"[:4]):
            # More robust: check the first 5 bytes for {\\rtf
            with open(file_path, "rb") as fh:
                first5 = fh.read(5)
            if not first5.startswith(b"{\\rtf"):
                fail(f"not a valid RTF file (expected {{\\rtf at start): {file_path}")

    elif f in ("csv", "tsv", "txt", "text"):
        # Just exists + non-empty (already checked above)
        pass

    else:
        # Unknown format: just check exists + non-empty (already done)
        pass

    # All checks passed
    print(f"OK: {file_path} is valid {fmt}")
    sys.exit(0)


def main():
    parser = argparse.ArgumentParser(
        description="Validate a rendered document file by format and file structure.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("--file", required=True, help="Path to the file to validate")
    parser.add_argument("--format", required=True, help="Expected format (e.g. pdf, docx, html)")
    args = parser.parse_args()

    validate(args.file, args.format)


if __name__ == "__main__":
    main()
