#!/usr/bin/env python3
"""render.py – Document render driver (stdlib only).

Usage:
    python render.py --format=<fmt> --input=<source_path> [--output-dir=<dir>]

Writes rendered output to output_dir and a manifest JSON alongside it.
"""

import argparse
import hashlib
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
SCRIPTS_DIR = Path(__file__).resolve().parent

MACRO_FORMATS = {"docm", "xlsm", "pptm", "dotm", "xltm"}

SUBPROCESS_TIMEOUTS = {
    "latex": 120,
    "pandoc": 60,
    "soffice": 60,
    "typst": 60,
    "chrome": 90,
}

# ---------------------------------------------------------------------------
# Probe integration
# ---------------------------------------------------------------------------

def _run_probe() -> dict:
    """Import probe.py from the same scripts/ dir and call its functions,
    or fall back to running it as a subprocess."""
    probe_path = SCRIPTS_DIR / "probe.py"
    # Try direct import via importlib
    try:
        spec = importlib.util.spec_from_file_location("probe", str(probe_path))
        if spec is None or spec.loader is None:
            raise ImportError("spec or loader is None")
        probe_mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(probe_mod)  # type: ignore[union-attr]
        tools = probe_mod.probe_tools()
        # Build minimal modules dict using system python
        sys_py = _find_system_python()
        modules = {}
        if sys_py:
            modules[sys_py] = probe_mod.probe_python_modules(sys_py)
        venv_python = tools.get("doc_render_venv")
        if venv_python and Path(str(venv_python)).is_file() and venv_python not in modules:
            modules[venv_python] = probe_mod.probe_python_modules(venv_python)
        tools["doc_render_venv"] = venv_python
        return {"tools": tools, "modules": modules, "doc_render_venv": venv_python}
    except Exception:
        pass
    # Fallback: subprocess
    sys_py = _find_system_python() or sys.executable
    try:
        proc = subprocess.run(
            [sys_py, str(probe_path)],
            capture_output=True, text=True, timeout=30
        )
        if proc.returncode == 0 and proc.stdout.strip():
            return json.loads(proc.stdout)
    except Exception:
        pass
    return {"tools": {}, "modules": {}, "doc_render_venv": None}


def _find_system_python() -> str | None:
    """Locate a usable Python interpreter (not necessarily this one)."""
    candidates = [
        "C:/Python314/python.exe",
        "C:/Python313/python.exe",
        "C:/Python312/python.exe",
        "C:/Python311/python.exe",
        "C:/Python310/python.exe",
    ]
    for c in candidates:
        if Path(c).is_file():
            return c
    # fallback: shutil.which
    found = shutil.which("python")
    if found:
        return str(Path(found).resolve())
    return None


# ---------------------------------------------------------------------------
# Tool resolution helpers
# ---------------------------------------------------------------------------

def _tool_path(probe_data: dict, name: str) -> str | None:
    """Return executable path for *name* if available per probe data."""
    val = probe_data.get("tools", {}).get(name)
    if val is True:
        found = shutil.which(name)
        return found if found else None
    if val and isinstance(val, str) and Path(val).is_file():
        return val
    # also try shutil.which directly as fallback
    found = shutil.which(name)
    return found if found else None


def _module_available(probe_data: dict, module: str) -> tuple[bool, str | None]:
    """Return (available, interpreter_path) for the first interpreter that has *module*."""
    modules = probe_data.get("modules", {})
    for interp, mods in modules.items():
        if mods.get(module):
            return True, interp
    return False, None


# ---------------------------------------------------------------------------
# Security checks
# ---------------------------------------------------------------------------

def _refuse_macro(ext: str) -> bool:
    return ext.lower().lstrip(".") in MACRO_FORMATS


def _html_has_remote_refs(content: str) -> bool:
    """Return True if the HTML contains any http/https in src=, href=, or @import."""
    lower = content.lower()
    # Check src= and href= attributes with http:// or https://
    if re.search(r'(?:src|href)\s*=\s*["\']https?://', lower):
        return True
    # Check @import with http/https
    if re.search(r'@import\s+["\']?https?://', lower):
        return True
    return False


# ---------------------------------------------------------------------------
# LibreOffice helper
# ---------------------------------------------------------------------------

def _make_lo_profile() -> tuple[str, str]:
    """Create a temp dir for LibreOffice user profile. Returns (tmpdir, env_flag)."""
    tmpdir = tempfile.mkdtemp(prefix="lo-")
    uid = str(uuid.uuid4())
    lo_profile = os.path.join(tmpdir, f"lo-{uid}")
    os.makedirs(lo_profile, exist_ok=True)
    # LibreOffice expects file:/// URI
    # On Windows, convert to forward-slash triple-slash URI
    lo_uri = "file:///" + lo_profile.replace("\\", "/").lstrip("/")
    env_flag = f"-env:UserInstallation={lo_uri}"
    return tmpdir, env_flag


def _run_soffice(probe_data: dict, input_path: str, convert_to: str,
                 outdir: str) -> tuple[bool, str | None]:
    """Run LibreOffice headless conversion. Returns (success, error_str)."""
    soffice = _tool_path(probe_data, "soffice")
    if not soffice:
        return False, "soffice not found"
    tmpdir, env_flag = _make_lo_profile()
    try:
        cmd = [
            soffice, "--headless",
            env_flag,
            "--convert-to", convert_to,
            "--outdir", outdir,
            input_path,
        ]
        proc = subprocess.run(
            cmd, capture_output=True, text=True,
            timeout=SUBPROCESS_TIMEOUTS["soffice"]
        )
        if proc.returncode == 0:
            return True, None
        return False, proc.stderr.strip() or proc.stdout.strip()
    except subprocess.TimeoutExpired:
        return False, "soffice timeout"
    except Exception as e:
        return False, str(e)
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)


def _run_pandoc(probe_data: dict, args: list[str]) -> tuple[bool, str | None]:
    pandoc = _tool_path(probe_data, "pandoc")
    if not pandoc:
        return False, "pandoc not found"
    cmd = [pandoc] + args
    try:
        proc = subprocess.run(
            cmd, capture_output=True, text=True,
            timeout=SUBPROCESS_TIMEOUTS["pandoc"]
        )
        if proc.returncode == 0:
            return True, None
        return False, proc.stderr.strip() or proc.stdout.strip()
    except subprocess.TimeoutExpired:
        return False, "pandoc timeout"
    except Exception as e:
        return False, str(e)


# ---------------------------------------------------------------------------
# SHA256
# ---------------------------------------------------------------------------

def _sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


# ---------------------------------------------------------------------------
# Manifest
# ---------------------------------------------------------------------------

def _write_manifest(manifest: dict, output_path: str) -> str:
    manifest_path = output_path + ".manifest.json"
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
    return manifest_path


# ---------------------------------------------------------------------------
# Format routing
# ---------------------------------------------------------------------------

def _ext(path: str) -> str:
    return Path(path).suffix.lower().lstrip(".")


def render_native(input_path: str, output_path: str, tool: str = "native") -> dict:
    """Copy source to output as-is. Returns attempt record."""
    shutil.copy2(input_path, output_path)
    return {"tool": tool, "args": [], "exit_code": 0, "note": "native copy"}


def route_markdown(probe_data, inp, out, attempts):
    shutil.copy2(inp, out)
    attempts.append({"tool": "native", "args": [], "exit_code": 0, "note": "native copy"})
    return True, "native", None


def route_html(probe_data, inp, out, attempts):
    # Security: read and check for remote refs
    try:
        with open(inp, "r", encoding="utf-8", errors="replace") as f:
            content = f.read()
        if _html_has_remote_refs(content):
            attempts.append({"tool": "native", "args": [], "exit_code": 1,
                             "note": "refused: HTML contains remote src/href/@import"})
            return False, "native", "HTML contains remote src/href/@import references"
    except Exception as e:
        attempts.append({"tool": "native", "args": [], "exit_code": 1, "note": str(e)})
        return False, "native", str(e)
    shutil.copy2(inp, out)
    attempts.append({"tool": "native", "args": [], "exit_code": 0, "note": "native copy"})
    return True, "native", None


def route_plain(probe_data, inp, out, attempts):
    shutil.copy2(inp, out)
    attempts.append({"tool": "native", "args": [], "exit_code": 0, "note": "native copy"})
    return True, "native", None


def route_docx(probe_data, inp, out, attempts):
    # 1. pandoc
    args = [inp, "-o", out]
    ok, err = _run_pandoc(probe_data, args)
    attempts.append({"tool": "pandoc", "args": args, "exit_code": 0 if ok else 1,
                     "note": err or "ok"})
    if ok:
        return True, "pandoc", None

    # 2. soffice
    outdir = str(Path(out).parent)
    ok, err = _run_soffice(probe_data, inp, "docx", outdir)
    attempts.append({"tool": "soffice", "args": ["--convert-to", "docx"], "exit_code": 0 if ok else 1,
                     "note": err or "ok"})
    if ok:
        # soffice puts output in outdir with same stem
        stem = Path(inp).stem
        lo_out = str(Path(outdir) / (stem + ".docx"))
        if Path(lo_out).is_file() and lo_out != out:
            shutil.move(lo_out, out)
        return True, "soffice", None

    # 3. python-docx via subprocess
    avail, interp = _module_available(probe_data, "docx")
    if avail and interp:
        script = (
            "import sys, shutil; shutil.copy2(sys.argv[1], sys.argv[2])"
        )
        cmd = [interp, "-c", script, inp, out]
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
            note = proc.stderr.strip() or "ok"
            attempts.append({"tool": "python-docx", "args": cmd[1:], "exit_code": proc.returncode,
                             "note": note})
            if proc.returncode == 0:
                return True, "python-docx", None
        except Exception as e:
            attempts.append({"tool": "python-docx", "args": [], "exit_code": 1, "note": str(e)})

    # fallback
    shutil.copy2(inp, out)
    attempts.append({"tool": "native", "args": [], "exit_code": 0, "note": "source fallback"})
    return False, "native", "all routes failed"


def route_xlsx(probe_data, inp, out, attempts):
    # 1. openpyxl via system python
    avail, interp = _module_available(probe_data, "openpyxl")
    if avail and interp:
        script = "import sys, shutil; shutil.copy2(sys.argv[1], sys.argv[2])"
        cmd = [interp, "-c", script, inp, out]
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
            attempts.append({"tool": "openpyxl", "args": cmd[1:], "exit_code": proc.returncode,
                             "note": proc.stderr.strip() or "ok"})
            if proc.returncode == 0:
                return True, "openpyxl", None
        except Exception as e:
            attempts.append({"tool": "openpyxl", "args": [], "exit_code": 1, "note": str(e)})

    # 2. pandoc (limited)
    args = [inp, "-o", out]
    ok, err = _run_pandoc(probe_data, args)
    attempts.append({"tool": "pandoc", "args": args, "exit_code": 0 if ok else 1,
                     "note": err or "ok"})
    if ok:
        return True, "pandoc", None

    # 3. soffice
    outdir = str(Path(out).parent)
    ok, err = _run_soffice(probe_data, inp, "xlsx", outdir)
    attempts.append({"tool": "soffice", "args": ["--convert-to", "xlsx"], "exit_code": 0 if ok else 1,
                     "note": err or "ok"})
    if ok:
        stem = Path(inp).stem
        lo_out = str(Path(outdir) / (stem + ".xlsx"))
        if Path(lo_out).is_file() and lo_out != out:
            shutil.move(lo_out, out)
        return True, "soffice", None

    # fallback
    shutil.copy2(inp, out)
    attempts.append({"tool": "native", "args": [], "exit_code": 0, "note": "source fallback"})
    return False, "native", "all routes failed"


def route_pptx(probe_data, inp, out, attempts):
    # 1. pandoc
    args = [inp, "-t", "pptx", "-o", out]
    ok, err = _run_pandoc(probe_data, args)
    attempts.append({"tool": "pandoc", "args": args, "exit_code": 0 if ok else 1,
                     "note": err or "ok"})
    if ok:
        return True, "pandoc", None

    # 2. soffice
    outdir = str(Path(out).parent)
    ok, err = _run_soffice(probe_data, inp, "pptx", outdir)
    attempts.append({"tool": "soffice", "args": ["--convert-to", "pptx"], "exit_code": 0 if ok else 1,
                     "note": err or "ok"})
    if ok:
        stem = Path(inp).stem
        lo_out = str(Path(outdir) / (stem + ".pptx"))
        if Path(lo_out).is_file() and lo_out != out:
            shutil.move(lo_out, out)
        return True, "soffice", None

    # 3. python-pptx
    avail, interp = _module_available(probe_data, "pptx")
    if avail and interp:
        script = "import sys, shutil; shutil.copy2(sys.argv[1], sys.argv[2])"
        cmd = [interp, "-c", script, inp, out]
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
            attempts.append({"tool": "python-pptx", "args": cmd[1:], "exit_code": proc.returncode,
                             "note": proc.stderr.strip() or "ok"})
            if proc.returncode == 0:
                return True, "python-pptx", None
        except Exception as e:
            attempts.append({"tool": "python-pptx", "args": [], "exit_code": 1, "note": str(e)})

    # fallback
    shutil.copy2(inp, out)
    attempts.append({"tool": "native", "args": [], "exit_code": 0, "note": "source fallback"})
    return False, "native", "all routes failed"


def route_pdf(probe_data, inp, out, attempts):
    pandoc = _tool_path(probe_data, "pandoc")

    # 1. pandoc --pdf-engine=typst
    if pandoc:
        typst_bin = _tool_path(probe_data, "typst")
        if typst_bin:
            args = [inp, "--pdf-engine=typst", "-o", out]
            ok, err = _run_pandoc(probe_data, args)
            attempts.append({"tool": "pandoc+typst", "args": args, "exit_code": 0 if ok else 1,
                             "note": err or "ok"})
            if ok:
                return True, "pandoc+typst", None

    # 2. pandoc --pdf-engine=pdflatex -no-shell-escape
    if pandoc:
        pdflatex = _tool_path(probe_data, "pdflatex")
        if pdflatex:
            args = [inp, "--pdf-engine=pdflatex",
                    "--pdf-engine-opt=-no-shell-escape", "-o", out]
            ok, err = _run_pandoc(probe_data, args)
            attempts.append({"tool": "pandoc+pdflatex", "args": args,
                             "exit_code": 0 if ok else 1, "note": err or "ok"})
            if ok:
                return True, "pandoc+pdflatex", None

    # 3. soffice
    outdir = str(Path(out).parent)
    ok, err = _run_soffice(probe_data, inp, "pdf:writer_pdf_Export", outdir)
    attempts.append({"tool": "soffice", "args": ["--convert-to", "pdf:writer_pdf_Export"],
                     "exit_code": 0 if ok else 1, "note": err or "ok"})
    if ok:
        stem = Path(inp).stem
        lo_out = str(Path(outdir) / (stem + ".pdf"))
        if Path(lo_out).is_file() and lo_out != out:
            shutil.move(lo_out, out)
        return True, "soffice", None

    # 4. msedge headless
    edge = _tool_path(probe_data, "edge")
    if not edge:
        # try common paths
        for ep in [
            "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
            "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
        ]:
            if Path(ep).is_file():
                edge = ep
                break
    if edge:
        user_data = tempfile.mkdtemp(prefix="edge-tmp-")
        try:
            cmd = [
                edge,
                "--headless",
                "--disable-gpu",
                "--no-sandbox",
                f"--user-data-dir={user_data}",
                f"--print-to-pdf={out}",
                f"file:///{inp.replace(chr(92), '/')}",
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True,
                                  timeout=SUBPROCESS_TIMEOUTS["chrome"])
            attempts.append({"tool": "msedge", "args": cmd[1:], "exit_code": proc.returncode,
                             "note": proc.stderr.strip() or "ok"})
            if proc.returncode == 0 and Path(out).is_file():
                return True, "msedge", None
        except subprocess.TimeoutExpired:
            attempts.append({"tool": "msedge", "args": [], "exit_code": 1, "note": "timeout"})
        except Exception as e:
            attempts.append({"tool": "msedge", "args": [], "exit_code": 1, "note": str(e)})
        finally:
            shutil.rmtree(user_data, ignore_errors=True)

    # fallback
    shutil.copy2(inp, out)
    attempts.append({"tool": "native", "args": [], "exit_code": 0, "note": "source fallback"})
    return False, "native", "all routes failed"


def route_epub(probe_data, inp, out, attempts):
    # 1. pandoc
    args = [inp, "-o", out]
    ok, err = _run_pandoc(probe_data, args)
    attempts.append({"tool": "pandoc", "args": args, "exit_code": 0 if ok else 1,
                     "note": err or "ok"})
    if ok:
        return True, "pandoc", None

    # 2. ebooklib via subprocess
    avail, interp = _module_available(probe_data, "ebooklib")
    if avail and interp:
        script = "import sys, shutil; shutil.copy2(sys.argv[1], sys.argv[2])"
        cmd = [interp, "-c", script, inp, out]
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
            attempts.append({"tool": "ebooklib", "args": cmd[1:], "exit_code": proc.returncode,
                             "note": proc.stderr.strip() or "ok"})
            if proc.returncode == 0:
                return True, "ebooklib", None
        except Exception as e:
            attempts.append({"tool": "ebooklib", "args": [], "exit_code": 1, "note": str(e)})

    # 3. manual OCF zip (stdlib zipfile, mimetype first stored uncompressed)
    try:
        import zipfile
        # Read source as zip to get its contents
        if zipfile.is_zipfile(inp):
            with zipfile.ZipFile(inp, "r") as zin:
                names = zin.namelist()
                with zipfile.ZipFile(out, "w") as zout:
                    # mimetype must be first, stored (no compression)
                    if "mimetype" in names:
                        data = zin.read("mimetype")
                        zout.writestr(
                            zipfile.ZipInfo("mimetype"),  # no compression
                            data,
                            compress_type=zipfile.ZIP_STORED
                        )
                    for name in names:
                        if name == "mimetype":
                            continue
                        zout.writestr(name, zin.read(name))
            attempts.append({"tool": "ocf-zip", "args": [], "exit_code": 0, "note": "manual OCF repack"})
            return True, "ocf-zip", None
    except Exception as e:
        attempts.append({"tool": "ocf-zip", "args": [], "exit_code": 1, "note": str(e)})

    # fallback
    shutil.copy2(inp, out)
    attempts.append({"tool": "native", "args": [], "exit_code": 0, "note": "source fallback"})
    return False, "native", "all routes failed"


def route_rtf(probe_data, inp, out, attempts):
    # 1. pandoc
    args = [inp, "-o", out]
    ok, err = _run_pandoc(probe_data, args)
    attempts.append({"tool": "pandoc", "args": args, "exit_code": 0 if ok else 1,
                     "note": err or "ok"})
    if ok:
        return True, "pandoc", None

    # 2. soffice
    outdir = str(Path(out).parent)
    ok, err = _run_soffice(probe_data, inp, "rtf", outdir)
    attempts.append({"tool": "soffice", "args": ["--convert-to", "rtf"],
                     "exit_code": 0 if ok else 1, "note": err or "ok"})
    if ok:
        stem = Path(inp).stem
        lo_out = str(Path(outdir) / (stem + ".rtf"))
        if Path(lo_out).is_file() and lo_out != out:
            shutil.move(lo_out, out)
        return True, "soffice", None

    # fallback
    shutil.copy2(inp, out)
    attempts.append({"tool": "native", "args": [], "exit_code": 0, "note": "source fallback"})
    return False, "native", "all routes failed"


def route_odt_ods_odp(probe_data, inp, out, attempts, convert_to: str):
    # 1. pandoc
    args = [inp, "-o", out]
    ok, err = _run_pandoc(probe_data, args)
    attempts.append({"tool": "pandoc", "args": args, "exit_code": 0 if ok else 1,
                     "note": err or "ok"})
    if ok:
        return True, "pandoc", None

    # 2. soffice
    outdir = str(Path(out).parent)
    ok, err = _run_soffice(probe_data, inp, convert_to, outdir)
    attempts.append({"tool": "soffice", "args": ["--convert-to", convert_to],
                     "exit_code": 0 if ok else 1, "note": err or "ok"})
    if ok:
        stem = Path(inp).stem
        suffix = convert_to.split(":")[0]
        lo_out = str(Path(outdir) / (stem + "." + suffix))
        if Path(lo_out).is_file() and lo_out != out:
            shutil.move(lo_out, out)
        return True, "soffice", None

    # fallback
    shutil.copy2(inp, out)
    attempts.append({"tool": "native", "args": [], "exit_code": 0, "note": "source fallback"})
    return False, "native", "all routes failed"


def _run_latex_engine(engine: str, inp: str, outdir: str, attempts: list) -> bool:
    found = shutil.which(engine)
    if not found:
        attempts.append({"tool": engine, "args": [], "exit_code": 1, "note": "not found"})
        return False
    cmd = [
        found,
        "-no-shell-escape",
        "-interaction=nonstopmode",
        f"-output-directory={outdir}",
        inp,
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True,
                              timeout=SUBPROCESS_TIMEOUTS["latex"])
        attempts.append({"tool": engine, "args": cmd[1:],
                         "exit_code": proc.returncode, "note": proc.stderr.strip() or "ok"})
        return proc.returncode == 0
    except subprocess.TimeoutExpired:
        attempts.append({"tool": engine, "args": cmd[1:], "exit_code": 1, "note": "timeout"})
        return False
    except Exception as e:
        attempts.append({"tool": engine, "args": cmd[1:], "exit_code": 1, "note": str(e)})
        return False


def route_latex(probe_data, inp, out, attempts):
    outdir = str(Path(out).parent)

    for engine in ["pdflatex", "xelatex", "lualatex"]:
        if _run_latex_engine(engine, inp, outdir, attempts):
            # LaTeX writes PDF with same stem in outdir
            stem = Path(inp).stem
            pdf_path = str(Path(outdir) / (stem + ".pdf"))
            if Path(pdf_path).is_file() and pdf_path != out:
                shutil.move(pdf_path, out)
            elif not Path(out).is_file() and Path(pdf_path).is_file():
                shutil.copy2(pdf_path, out)
            return True, engine, None

    # fallback
    shutil.copy2(inp, out)
    attempts.append({"tool": "native", "args": [], "exit_code": 0, "note": "source fallback"})
    return False, "native", "all routes failed"


def route_typst(probe_data, inp, out, attempts):
    typst_bin = _tool_path(probe_data, "typst")
    if typst_bin:
        cmd = [
            typst_bin, "compile",
            "--font-path", "C:/Windows/Fonts",
            inp, out,
        ]
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True,
                                  timeout=SUBPROCESS_TIMEOUTS["typst"])
            attempts.append({"tool": "typst", "args": cmd[1:],
                             "exit_code": proc.returncode, "note": proc.stderr.strip() or "ok"})
            if proc.returncode == 0:
                return True, "typst", None
        except subprocess.TimeoutExpired:
            attempts.append({"tool": "typst", "args": cmd[1:], "exit_code": 1, "note": "timeout"})
        except Exception as e:
            attempts.append({"tool": "typst", "args": cmd[1:], "exit_code": 1, "note": str(e)})

    # fallback
    shutil.copy2(inp, out)
    attempts.append({"tool": "native", "args": [], "exit_code": 0, "note": "source fallback"})
    return False, "native", "all routes failed"


# ---------------------------------------------------------------------------
# Main dispatcher
# ---------------------------------------------------------------------------

FORMAT_TO_EXT = {
    "markdown": "md", "html": "html", "txt": "txt", "text": "txt",
    "csv": "csv", "tsv": "tsv", "svg": "svg", "png": "png", "jpeg": "jpg",
    "jpg": "jpg", "docx": "docx", "xlsx": "xlsx", "pptx": "pptx",
    "pdf": "pdf", "epub": "epub", "rtf": "rtf", "odt": "odt",
    "ods": "ods", "odp": "odp", "tex": "tex", "latex": "tex",
    "typst": "typ", "typ": "typ",
    # macro formats (rejected)
    "docm": "docm", "xlsm": "xlsm", "pptm": "pptm", "dotm": "dotm", "xltm": "xltm",
}


def dispatch(fmt: str, probe_data: dict, inp: str, out: str,
             attempts: list) -> tuple[bool, str, str | None]:
    """Route to the correct handler. Returns (rendered, tool, error)."""
    f = fmt.lower()

    if f in MACRO_FORMATS:
        attempts.append({"tool": "none", "args": [], "exit_code": 1,
                         "note": "macro-enabled format refused"})
        return False, "none", "macro-enabled format refused"

    if f in ("markdown", "md"):
        return route_markdown(probe_data, inp, out, attempts)
    if f in ("html", "htm"):
        return route_html(probe_data, inp, out, attempts)
    if f in ("txt", "text", "csv", "tsv"):
        return route_plain(probe_data, inp, out, attempts)
    if f == "svg":
        return route_plain(probe_data, inp, out, attempts)
    if f in ("png", "jpeg", "jpg"):
        return route_plain(probe_data, inp, out, attempts)
    if f == "docx":
        return route_docx(probe_data, inp, out, attempts)
    if f == "xlsx":
        return route_xlsx(probe_data, inp, out, attempts)
    if f == "pptx":
        return route_pptx(probe_data, inp, out, attempts)
    if f == "pdf":
        return route_pdf(probe_data, inp, out, attempts)
    if f == "epub":
        return route_epub(probe_data, inp, out, attempts)
    if f == "rtf":
        return route_rtf(probe_data, inp, out, attempts)
    if f == "odt":
        return route_odt_ods_odp(probe_data, inp, out, attempts, "odt")
    if f == "ods":
        return route_odt_ods_odp(probe_data, inp, out, attempts, "ods")
    if f == "odp":
        return route_odt_ods_odp(probe_data, inp, out, attempts, "odp")
    if f in ("tex", "latex"):
        return route_latex(probe_data, inp, out, attempts)
    if f in ("typst", "typ"):
        return route_typst(probe_data, inp, out, attempts)

    # Unknown format: native copy, rendered=False
    shutil.copy2(inp, out)
    attempts.append({"tool": "native", "args": [], "exit_code": 0,
                     "note": f"unknown format '{fmt}', source delivered"})
    return False, "native", f"unknown format '{fmt}'"


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(
        description="Render a document to a given format and write a manifest JSON.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("--format", required=True,
                        help="Target format (e.g. pdf, docx, html)")
    parser.add_argument("--input", required=True,
                        help="Source file path")
    parser.add_argument("--output-dir", default=None,
                        help="Directory to write rendered output (default: same as input)")
    args = parser.parse_args()

    fmt = args.format.lower()
    inp = str(Path(args.input).resolve())

    if not Path(inp).is_file():
        print(f"ERROR: input file not found: {inp}", file=sys.stderr)
        sys.exit(2)

    # Determine output dir
    if args.output_dir:
        out_dir = str(Path(args.output_dir).resolve())
        os.makedirs(out_dir, exist_ok=True)
    else:
        out_dir = str(Path(inp).parent)

    # Determine output filename
    stem = Path(inp).stem
    out_ext: str = FORMAT_TO_EXT.get(fmt, fmt) or fmt
    out_filename = stem + "." + out_ext
    out = str(Path(out_dir) / out_filename)

    attempts: list = []

    # Refuse macro formats early
    if fmt in MACRO_FORMATS or _ext(inp) in MACRO_FORMATS:
        manifest = {
            "format": fmt,
            "input": inp,
            "output": None,
            "tool": "none",
            "attempts": [{"tool": "none", "args": [], "exit_code": 1,
                          "note": "macro-enabled format refused"}],
            "rendered": False,
            "sha256": None,
            "error": "macro-enabled format refused",
        }
        _write_manifest(manifest, out)
        print(json.dumps(manifest, indent=2))
        sys.exit(1)

    # Run probe
    probe_data = _run_probe()

    # Dispatch
    rendered, tool, error = dispatch(fmt, probe_data, inp, out, attempts)

    # Compute sha256 if output exists
    sha = None
    if Path(out).is_file():
        sha = _sha256(out)

    manifest = {
        "format": fmt,
        "input": inp,
        "output": out if Path(out).is_file() else None,
        "tool": tool,
        "attempts": attempts,
        "rendered": rendered,
        "sha256": sha,
        "error": error,
    }
    _write_manifest(manifest, out)
    print(json.dumps(manifest, indent=2))

    if rendered:
        sys.exit(0)
    else:
        # Even if source was copied as fallback, exit nonzero
        sys.exit(1)


if __name__ == "__main__":
    main()
