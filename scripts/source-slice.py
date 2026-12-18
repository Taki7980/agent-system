"""Print complete top-level Python definitions without importing the target."""
import ast
import sys
import tokenize
from pathlib import Path


def select(source, names):
    nodes = ast.parse(source).body
    definitions = {}
    for node in nodes:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            definitions.setdefault(node.name, []).append(node)
    selected = set()
    for name in names:
        matches = definitions.get(name, [])
        if len(matches) != 1:
            raise ValueError(f"{name}: expected one top-level definition, found {len(matches)}")
        selected.add(matches[0])
    lines = source.splitlines(keepends=True)
    for node in nodes:
        if node in selected:
            start = min([node.lineno] + [d.lineno for d in node.decorator_list])
            yield start, node.end_lineno, "".join(lines[start - 1:node.end_lineno])


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit("source-slice.py FILE NAME [NAME ...]")
    path = Path(sys.argv[1]).resolve(strict=True)
    if not path.is_relative_to(Path.cwd().resolve()) or path.suffix != ".py":
        sys.exit("Expected a Python file under the working directory")
    with tokenize.open(path) as stream:
        parts = list(select(stream.read(), sys.argv[2:]))
    print("# Partial source. Check dependencies and callers separately.")
    for start, end, code in parts:
        print(f"# {path.name} lines {start}-{end}")
        print(code)
