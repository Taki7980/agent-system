"""
test_render.py – Regression tests for doc-render skill.

All tests call render.py / validate.py as subprocesses; nothing is imported
from those modules.  Uses only pytest + stdlib.

Test matrix (10 cases):
  1. Happy path – Markdown
  2. Happy path – HTML
  3. Happy path – plain text (.txt)
  4. Happy path – CSV
  5. Missing-tool graceful fallback (PDF, all converters absent)
  6. Non-ASCII / space path
  7. Shell-escape blocked (-no-shell-escape in attempt args)
  8. Macro-enabled format refused (.docm input)
  9. Corrupt output fallback (validate.py exits 1 on bad zip)
 10. All-routes-missing: rendered=false, input still in manifest
"""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

FIXTURES = Path(__file__).parent / "fixtures"
SCRIPTS  = Path(__file__).parent.parent / "scripts"
RENDER   = str(SCRIPTS / "render.py")
VALIDATE = str(SCRIPTS / "validate.py")

PYTHON = sys.executable  # the venv python that is also running pytest


def run_render(fmt: str, input_path: str, output_dir: str,
               extra_args: list[str] | None = None) -> subprocess.CompletedProcess:
    cmd = [
        PYTHON, RENDER,
        f"--format={fmt}",
        f"--input={input_path}",
        f"--output-dir={output_dir}",
    ]
    if extra_args:
        cmd.extend(extra_args)
    return subprocess.run(cmd, capture_output=True, text=True, timeout=60)


def run_validate(file_path: str, fmt: str) -> subprocess.CompletedProcess:
    cmd = [
        PYTHON, VALIDATE,
        f"--file={file_path}",
        f"--format={fmt}",
    ]
    return subprocess.run(cmd, capture_output=True, text=True, timeout=30)


def load_manifest(output_file: str) -> dict:
    """Load the .manifest.json written beside the output file."""
    manifest_path = output_file + ".manifest.json"
    with open(manifest_path, encoding="utf-8") as fh:
        return json.load(fh)


# ---------------------------------------------------------------------------
# Test 1: Happy path – Markdown  (MUST NOT be skipped)
# ---------------------------------------------------------------------------

def test_happy_markdown(tmp_path):
    """render.py --format=md generates manifest with rendered=true; validate exits 0."""
    input_file = str(FIXTURES / "hello.md")
    out_dir = str(tmp_path)

    proc = run_render("md", input_file, out_dir)
    # render.py prints manifest JSON; parse it
    assert proc.returncode == 0, (
        f"render.py exited {proc.returncode}\n"
        f"stdout: {proc.stdout}\nstderr: {proc.stderr}"
    )
    manifest = json.loads(proc.stdout)
    assert manifest["rendered"] is True, f"manifest rendered != True: {manifest}"
    assert manifest["error"] is None, f"unexpected error: {manifest['error']}"

    # output file must exist
    out_file = manifest["output"]
    assert out_file and Path(out_file).is_file(), f"output file missing: {out_file}"

    # validate.py must exit 0
    val = run_validate(out_file, "md")
    assert val.returncode == 0, (
        f"validate.py exited {val.returncode}\nstderr: {val.stderr}"
    )


# ---------------------------------------------------------------------------
# Test 2: Happy path – HTML  (MUST NOT be skipped)
# ---------------------------------------------------------------------------

def test_happy_html(tmp_path):
    """render.py --format=html on a local .html fixture; validate exits 0."""
    input_file = str(FIXTURES / "hello.html")
    out_dir = str(tmp_path)

    proc = run_render("html", input_file, out_dir)
    assert proc.returncode == 0, (
        f"render.py exited {proc.returncode}\n"
        f"stdout: {proc.stdout}\nstderr: {proc.stderr}"
    )
    manifest = json.loads(proc.stdout)
    assert manifest["rendered"] is True, f"manifest rendered != True: {manifest}"

    out_file = manifest["output"]
    assert out_file and Path(out_file).is_file(), f"output file missing: {out_file}"

    val = run_validate(out_file, "html")
    assert val.returncode == 0, (
        f"validate.py exited {val.returncode}\nstderr: {val.stderr}"
    )


# ---------------------------------------------------------------------------
# Test 3: Happy path – plain text (.txt)  (MUST NOT be skipped)
# ---------------------------------------------------------------------------

def test_happy_txt(tmp_path):
    """render.py --format=txt on .txt fixture; validate exits 0."""
    input_file = str(FIXTURES / "hello.txt")
    out_dir = str(tmp_path)

    proc = run_render("txt", input_file, out_dir)
    assert proc.returncode == 0, (
        f"render.py exited {proc.returncode}\n"
        f"stdout: {proc.stdout}\nstderr: {proc.stderr}"
    )
    manifest = json.loads(proc.stdout)
    assert manifest["rendered"] is True, f"manifest rendered != True: {manifest}"

    out_file = manifest["output"]
    assert out_file and Path(out_file).is_file(), f"output file missing: {out_file}"

    val = run_validate(out_file, "txt")
    assert val.returncode == 0, (
        f"validate.py exited {val.returncode}\nstderr: {val.stderr}"
    )


# ---------------------------------------------------------------------------
# Test 4: Happy path – CSV  (MUST NOT be skipped)
# ---------------------------------------------------------------------------

def test_happy_csv(tmp_path):
    """render.py --format=csv on .csv fixture; manifest rendered=true."""
    input_file = str(FIXTURES / "hello.csv")
    out_dir = str(tmp_path)

    proc = run_render("csv", input_file, out_dir)
    assert proc.returncode == 0, (
        f"render.py exited {proc.returncode}\n"
        f"stdout: {proc.stdout}\nstderr: {proc.stderr}"
    )
    manifest = json.loads(proc.stdout)
    assert manifest["rendered"] is True, f"manifest rendered != True: {manifest}"

    out_file = manifest["output"]
    assert out_file and Path(out_file).is_file(), f"output file missing: {out_file}"

    val = run_validate(out_file, "csv")
    assert val.returncode == 0, (
        f"validate.py exited {val.returncode}\nstderr: {val.stderr}"
    )


# ---------------------------------------------------------------------------
# Test 5: Missing-tool graceful fallback – PDF
# ---------------------------------------------------------------------------

def test_pdf_fallback_no_tools(tmp_path):
    """
    When pandoc, typst, soffice, pdflatex are all absent render.py exits 1,
    manifest has rendered=false, and the source file path is preserved in
    manifest['input'].
    
    We use an md input (render.py will try PDF converters on it).
    If PDF tools happen to be present on this machine the test is skipped.
    """
    # Check if any PDF tool is available
    pdf_tools = ["pandoc", "soffice", "pdflatex", "xelatex", "lualatex", "typst"]
    available = [t for t in pdf_tools if shutil.which(t)]
    if available:
        pytest.skip(f"PDF tools present ({available}); fallback test requires no tools")

    input_file = str(FIXTURES / "hello.md")
    out_dir = str(tmp_path)

    proc = run_render("pdf", input_file, out_dir)
    # Should exit 1 (rendered=false)
    assert proc.returncode == 1, (
        f"Expected exit 1 (fallback), got {proc.returncode}\n"
        f"stdout: {proc.stdout}\nstderr: {proc.stderr}"
    )
    manifest = json.loads(proc.stdout)
    assert manifest["rendered"] is False, f"Expected rendered=false: {manifest}"
    # Source file path preserved
    assert manifest["input"], "manifest['input'] is empty"
    assert Path(manifest["input"]).is_file(), (
        f"manifest['input'] path not found: {manifest['input']}"
    )


# ---------------------------------------------------------------------------
# Test 6: Non-ASCII / space path
# ---------------------------------------------------------------------------

def test_nonascii_space_path(tmp_path):
    """
    Copy fixture to a path with spaces and non-ASCII chars; render.py must succeed.
    """
    # Build the exotic path using the pytest tmp_path (already a valid dir)
    exotic_dir = tmp_path / "doc test 集"
    exotic_dir.mkdir(parents=True, exist_ok=True)
    exotic_file = exotic_dir / "héllo.md"
    shutil.copy2(str(FIXTURES / "hello.md"), str(exotic_file))

    out_dir = str(tmp_path / "out")
    os.makedirs(out_dir, exist_ok=True)

    proc = run_render("md", str(exotic_file), out_dir)
    assert proc.returncode == 0, (
        f"render.py failed on non-ASCII path\n"
        f"stdout: {proc.stdout}\nstderr: {proc.stderr}"
    )
    manifest = json.loads(proc.stdout)
    assert manifest["rendered"] is True, f"Expected rendered=true: {manifest}"
    out_file = manifest["output"]
    assert out_file and Path(out_file).is_file(), f"Output missing: {out_file}"


# ---------------------------------------------------------------------------
# Test 7: Shell-escape blocked
# ---------------------------------------------------------------------------

def test_shell_escape_blocked(tmp_path):
    """
    A .tex file containing \\write18{malicious} is either refused or processed
    with -no-shell-escape in the LaTeX engine args.

    render.py uses -no-shell-escape flag for every latex engine call.
    When no latex engine is installed, the fallback copies the source and
    rendered=false; we verify the manifest's attempts list never contains
    a call *without* -no-shell-escape.

    If a latex engine IS present: check that -no-shell-escape appears in
    the engine's attempt args OR the output is rendered=false.
    """
    input_file = str(FIXTURES / "malicious.tex")
    out_dir = str(tmp_path)

    proc = run_render("tex", input_file, out_dir)
    # returncode may be 0 (latex compiled) or 1 (fallback); either is acceptable
    # but stdout must be parseable manifest JSON
    manifest = json.loads(proc.stdout)

    # For every attempt that involved a LaTeX engine, -no-shell-escape must be
    # present in the args, OR the attempt must have exit_code != 0 (engine absent).
    latex_engines = {"pdflatex", "xelatex", "lualatex"}
    for attempt in manifest.get("attempts", []):
        tool = attempt.get("tool", "")
        if tool in latex_engines:
            args_str = " ".join(str(a) for a in attempt.get("args", []))
            if attempt.get("exit_code") == 0 or attempt.get("note") != "not found":
                assert "-no-shell-escape" in args_str, (
                    f"LaTeX attempt for '{tool}' missing -no-shell-escape: "
                    f"args={attempt.get('args')}"
                )


# ---------------------------------------------------------------------------
# Test 8: Macro-enabled format refused
# ---------------------------------------------------------------------------

def test_macro_docm_refused(tmp_path):
    """
    render.py --format=docx --input=file.docm must produce rendered=false
    with error='macro-enabled format refused'.
    """
    # Create a fake .docm file (just needs to exist)
    docm_file = tmp_path / "evil.docm"
    docm_file.write_bytes(b"PK\x03\x04fake docm content")  # not a real zip, doesn't matter
    out_dir = str(tmp_path / "out")
    os.makedirs(out_dir, exist_ok=True)

    proc = run_render("docx", str(docm_file), out_dir)
    # render.py exits 1 for macro formats
    assert proc.returncode == 1, (
        f"Expected exit 1 for macro format, got {proc.returncode}\n"
        f"stdout: {proc.stdout}\nstderr: {proc.stderr}"
    )
    manifest = json.loads(proc.stdout)
    assert manifest["rendered"] is False, f"Expected rendered=false: {manifest}"
    assert manifest.get("error") == "macro-enabled format refused", (
        f"Expected 'macro-enabled format refused', got: {manifest.get('error')}"
    )


# ---------------------------------------------------------------------------
# Test 9: Corrupt output fallback – validate.py exits 1 on bad zip
# ---------------------------------------------------------------------------

def test_validate_corrupt_docx(tmp_path):
    """
    A deliberately corrupt docx (not a valid zip) causes validate.py to exit 1.
    """
    corrupt = tmp_path / "corrupt.docx"
    corrupt.write_bytes(b"This is not a zip file at all. \x00\x01\x02")

    proc = run_validate(str(corrupt), "docx")
    assert proc.returncode == 1, (
        f"validate.py should exit 1 for corrupt docx, got {proc.returncode}\n"
        f"stdout: {proc.stdout}\nstderr: {proc.stderr}"
    )
    assert "ERROR" in proc.stderr or "error" in proc.stderr.lower(), (
        f"Expected error message in stderr: {proc.stderr}"
    )


# ---------------------------------------------------------------------------
# Test 10: All-routes-missing – manifest['input'] preserved
# ---------------------------------------------------------------------------

def test_all_routes_missing_input_preserved(tmp_path):
    """
    When all tools are absent for a format (PDF with no converters), manifest
    still has the correct 'input' path.  This is the same scenario as test 5
    but verifies the 'input' field specifically (deduplication allowed per task).

    If PDF tools are present, fall back to verifying the field exists and
    is a file path (rendered=true path) - the field always exists regardless.
    """
    input_file = str(FIXTURES / "hello.md")
    out_dir = str(tmp_path)

    pdf_tools = ["pandoc", "soffice", "pdflatex", "xelatex", "lualatex", "typst"]
    tools_absent = not any(shutil.which(t) for t in pdf_tools)

    proc = run_render("pdf", input_file, out_dir)
    manifest = json.loads(proc.stdout)

    # manifest['input'] must always be present and point to an existing file
    assert "input" in manifest, "manifest missing 'input' key"
    assert manifest["input"], "manifest['input'] is empty/null"
    assert Path(manifest["input"]).is_file(), (
        f"manifest['input'] not a file: {manifest['input']}"
    )

    if tools_absent:
        assert manifest["rendered"] is False, (
            f"Expected rendered=false when no tools; got: {manifest}"
        )
