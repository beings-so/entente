"""Generates src/entente/models.py from the protocol's JSON Schema.

    uv run python scripts/generate_models.py          # write
    uv run python scripts/generate_models.py --check  # fail when stale

The schema is protocol/schema/draft/schema.json, itself generated from
schema.ts. Never edit models.py by hand.
"""

from __future__ import annotations

import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
SCHEMA = HERE.parent.parent / "schema" / "draft" / "schema.json"
TARGET = HERE / "src" / "entente" / "models.py"
HEADER = '"""Pydantic models for every Entente object, generated from protocol/schema/draft/schema.json.\n\nDo not edit: run scripts/generate_models.py.\n"""\n\n'


def generate() -> str:
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "models.py"
        subprocess.run(
            [
                sys.executable, "-m", "datamodel_code_generator",
                "--input", str(SCHEMA),
                "--input-file-type", "jsonschema",
                "--output", str(out),
                "--output-model-type", "pydantic_v2.BaseModel",
                "--target-python-version", "3.10",
                "--use-annotated",
                "--use-standard-collections",
                "--use-union-operator",
                "--use-schema-description",
                "--use-field-description",
                "--field-constraints",
                "--allow-extra-fields",
                "--disable-timestamp",
                "--enum-field-as-literal", "all",
                "--use-title-as-name",
                "--capitalise-enum-members",
                "--formatters", "builtin",
                "--collapse-root-models",
                "--use-type-alias",
            ],
            check=True,
        )
        body = out.read_text()
    # Drop the generator's own header comment; ours says where it comes from.
    lines = body.splitlines(keepends=True)
    while lines and (lines[0].startswith("#") or not lines[0].strip()):
        lines.pop(0)
    return HEADER + "".join(lines)


def main() -> int:
    text = generate()
    current = TARGET.read_text() if TARGET.exists() else ""
    if text == current:
        print("models.py is up to date.")
        return 0
    if "--check" in sys.argv:
        print("models.py is out of date. Run: uv run python scripts/generate_models.py", file=sys.stderr)
        return 1
    TARGET.write_text(text)
    print("Wrote src/entente/models.py.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
