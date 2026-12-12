#!/usr/bin/env python3
"""Probe environment for document rendering tools and Python modules.
Emits JSON to stdout with structure:
{
  "tools": {tool_name: true|false|path},
  "modules": {interpreter_path: {module_name: true|false}},
  "doc_render_venv": path|null
}
Exit code always 0.
"""
import os
import sys
import json
import shutil
import glob
import subprocess
from pathlib import Path

def which_tool(name):
    """Return True if tool found in PATH via shutil.which, else False."""
    return shutil.which(name) is not None

def file_exists(path):
    return Path(path).is_file()

def probe_tools():
    tools = {}
    # binaries to check in PATH
    bin_names = [
        "pandoc", "typst", "soffice", "pdflatex", "lualatex", "xelatex",
        "tectonic", "pdftoppm", "pdftocairo", "gs", "dot", "mmdc",
        "ebook-convert", "java", "node",
    ]
    for name in bin_names:
        tools[name] = which_tool(name)
    # known Windows paths (direct file existence, not subprocess)
    known_paths = {
        "soffice": ["C:/Program Files/LibreOffice/program/soffice.exe"],
        "pdflatex": ["C:/Program Files/MiKTeX/miktex/bin/x64/pdflatex.exe"],
        "lualatex": ["C:/Program Files/MiKTeX/miktex/bin/x64/lualatex.exe"],
        "gs": ["C:/Program Files/gs/gs*/bin/gswin64c.exe"],
        "java": ["C:/Program Files/Java/jdk*/bin/java.exe"],
        "python_venv": [str(Path.home() / "AppData/Local/hermes/profiles/docs/runtime/doc-render-venv/Scripts/python.exe")],
        "edge": ["C:/Program Files*/Microsoft/EdgeCore/*/msedge.exe"],
        "chrome": [
            "C:/Program Files/Google/Chrome/Application/chrome.exe",
            "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
        ],
    }
    # check each known path, store first match path string if exists
    for tool, patterns in known_paths.items():
        found_path = None
        for pat in patterns:
            # expand glob patterns
            for p in glob.glob(pat, recursive=True):
                if file_exists(p):
                    found_path = p
                    break
            if found_path:
                break
        if found_path:
            # use specific key name for tool if matches known list; for python_venv and browsers store under separate keys later
            if tool in tools:
                tools[tool] = found_path
            else:
                tools[tool] = found_path
        else:
            # ensure key exists for those not already in tools dict
            if tool not in tools:
                tools[tool] = False
    return tools

def probe_python_modules(interpreter_path):
    """Return dict of module availability for given interpreter path."""
    modules = [
        "docx", "openpyxl", "pptx", "reportlab", "pypdf", "pypdfium2",
        "fitz", "ebooklib", "odf", "markdown", "typst",
    ]
    result = {}
    for mod in modules:
        # Use importlib.util.find_spec to avoid side effects
        cmd = (
            "import importlib.util, sys; "
            "spec = importlib.util.find_spec('" + mod + "'); "
            "sys.exit(0 if spec else 1)"
        )
        try:
            proc = subprocess.run([interpreter_path, "-c", cmd], capture_output=True, text=True)
            result[mod] = proc.returncode == 0
        except Exception:
            result[mod] = False
    return result

def main():
    tools = probe_tools()
    # Determine doc-render venv python path
    venv_python = str(Path.home() / "AppData/Local/hermes/profiles/docs/runtime/doc-render-venv/Scripts/python.exe")
    doc_render_venv = venv_python if file_exists(venv_python) else None
    tools["doc_render_venv"] = doc_render_venv if doc_render_venv else None
    # Prepare interpreter list
    interpreters = []
    # system python
    sys_python = "C:/Python314/python.exe"
    if file_exists(sys_python):
        interpreters.append(sys_python)
    # venv python if exists
    if doc_render_venv:
        interpreters.append(doc_render_venv)
    # Add any python found via which (fallback)
    which_py = shutil.which("python")
    if which_py:
        which_py_path = Path(which_py).resolve().as_posix()
        if which_py_path not in interpreters:
            interpreters.append(which_py_path)
    modules = {}
    for interp in interpreters:
        modules[interp] = probe_python_modules(interp)
    output = {
        "tools": tools,
        "modules": modules,
        "doc_render_venv": doc_render_venv,
    }
    json.dump(output, sys.stdout, ensure_ascii=False, indent=2)
    sys.stdout.flush()
    # Ensure exit 0
    sys.exit(0)

if __name__ == "__main__":
    main()
