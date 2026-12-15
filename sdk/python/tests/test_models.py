"""The generated models read the schema's examples, and are up to date."""

import json
import subprocess
import sys
from pathlib import Path

import pytest
from pydantic import ValidationError

from entente import models

ROOT = Path(__file__).resolve().parents[1]
EXAMPLES = ROOT.parent.parent / "schema" / "draft" / "examples"
FILES = sorted(EXAMPLES.glob("*/*.json"))


@pytest.mark.parametrize("path", FILES, ids=[f"{p.parent.name}/{p.name}" for p in FILES])
def test_example(path):
    model = getattr(models, path.parent.name)
    data = json.loads(path.read_text())
    if path.name.startswith("invalid-"):
        with pytest.raises(ValidationError):
            model.model_validate(data)
    else:
        model.model_validate(data)


def test_models_are_up_to_date():
    done = subprocess.run([sys.executable, str(ROOT / "scripts" / "generate_models.py"), "--check"], capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
