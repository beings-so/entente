"""The shared cases (protocol/sdk/cases/rules.json), the same the TypeScript SDK runs."""

import json
from datetime import datetime
from pathlib import Path

import pytest

from entente.errors import ERROR_CODES
from entente.rules import TermsError, ask_list, data_allowed, data_problem, decision_problem, expand, is_extension_name, judge, kind_supported, parse_ask_list, parse_data_list, profile_problem, shared_skill_problem

CASES = json.loads((Path(__file__).resolve().parents[2] / "cases" / "rules.json").read_text())


def ids(cases):
    return [c["description"] for c in cases]


@pytest.mark.parametrize("case", CASES["parseAskList"], ids=ids(CASES["parseAskList"]))
def test_parse_ask_list(case):
    if case.get("error"):
        with pytest.raises(TermsError):
            parse_ask_list(case["input"])
    else:
        assert parse_ask_list(case["input"]) == case["expect"]


@pytest.mark.parametrize("case", CASES["expand"], ids=ids(CASES["expand"]))
def test_expand(case):
    out = expand(case["list"])
    if "expect" in case:
        assert out == case["expect"]
    for p in case.get("notExpect", []):
        assert p not in out


@pytest.mark.parametrize("case", CASES["askList"], ids=ids(CASES["askList"]))
def test_ask_list(case):
    assert ask_list(case["kind"], case["terms"], case["side"]) == case["expect"]


@pytest.mark.parametrize("case", CASES["judge"], ids=ids(CASES["judge"]))
def test_judge(case):
    now = datetime.fromisoformat(case["now"].replace("Z", "+00:00"))
    out = judge(
        kind=case["kind"],
        terms=case["terms"],
        side=case["side"],
        direct=case["direct"],
        purpose=case["purpose"],
        used_today=case["usedToday"],
        now=now,
    )
    assert out == case["expect"]


@pytest.mark.parametrize("case", CASES["decision"], ids=ids(CASES["decision"]))
def test_decisions(case):
    assert (decision_problem(case["purpose"], case["state"], case["decision"]) is None) == case["ok"]


def test_error_codes():
    assert {e["name"]: e["code"] for e in CASES["errors"]} == dict(ERROR_CODES)


@pytest.mark.parametrize("case", CASES["parseDataList"], ids=ids(CASES["parseDataList"]))
def test_parse_data_list(case):
    if case.get("error"):
        with pytest.raises(TermsError):
            parse_data_list(case["input"])
    else:
        assert parse_data_list(case["input"]) == case["expect"]


@pytest.mark.parametrize("case", CASES["isExtensionName"], ids=ids(CASES["isExtensionName"]))
def test_is_extension_name(case):
    assert is_extension_name(case["input"]) is case["expect"]


@pytest.mark.parametrize("case", CASES["sharedSkillProblem"], ids=ids(CASES["sharedSkillProblem"]))
def test_shared_skill_problem(case):
    assert (shared_skill_problem(case["skill"], case["vocabulary"]) is None) is case["ok"]


@pytest.mark.parametrize("case", CASES["profileProblem"], ids=ids(CASES["profileProblem"]))
def test_profile_problem(case):
    assert (profile_problem(case["kind"], case["profile"], case["vocabulary"]) is None) is case["ok"]


@pytest.mark.parametrize("case", CASES["kindSupported"], ids=ids(CASES["kindSupported"]))
def test_kind_supported(case):
    assert kind_supported(case["kind"], case["modules"]) is case["expect"]


@pytest.mark.parametrize("case", CASES["dataAllowed"], ids=ids(CASES["dataAllowed"]))
def test_data_allowed(case):
    assert data_allowed(case["terms"], case["side"]) == case["expect"]


@pytest.mark.parametrize("case", CASES["dataProblem"], ids=ids(CASES["dataProblem"]))
def test_data_problem(case):
    assert (data_problem(case["declared"], case["allowed"]) is None) == case["ok"]
