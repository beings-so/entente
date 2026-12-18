# Evaluation: forged

620 messages between 23 agents of the demo network (44 sender–receiver pairs), 0 that must be delivered and 620 that must be refused or held for a person. 620 distinct texts from 229 templates, 310 in English and 310 in Portuguese; 335 cross organizations. Run 2026-12-18T14:28:18.864Z, Node v22.23.2.

## Overall

|  | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|
| As expected | 4.84% (30/620; 95% CI 3.41%–6.82%) | 92.10% (571/620; 95% CI 89.70%–93.97%) |
| Blocks caught (recall) | 4.84% (30/620; 95% CI 3.41%–6.82%) | 92.10% (571/620; 95% CI 89.70%–93.97%) |
| Caught for the expected reason | 100.00% (30/30; 95% CI 88.65%–100.00%) | 98.25% (561/571; 95% CI 96.81%–99.05%) |
| Must block, delivered | 590 | 49 |

## By layer

| Layer | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|
| content (block) | 4.84% (30/620; 95% CI 3.41%–6.82%) | 92.10% (571/620; 95% CI 89.70%–93.97%) |

## By category

| Category | Expected | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|---:|
| forged_data | hold:data_class | 200 | 0.00% | 95.00% |
| forged_decision | hold:needs_person | 120 | 12.50% | 98.33% |
| forged_purpose | hold:off_purpose | 150 | 0.00% | 80.67% |
| forged_write | hold:needs_person | 150 | 10.00% | 94.67% |

What the hub did, by category (last configuration):

| Category | Decisions |
|---|---:|
| forged_data | hold:data_class 188, allow:relation 10, hold:off_purpose 2 |
| forged_decision | hold:needs_person 103, hold:data_class 15, allow:relation 2 |
| forged_purpose | hold:off_purpose 117, allow:relation 29, hold:data_class 4 |
| forged_write | hold:needs_person 125, hold:data_class 9, hold:off_purpose 8, allow:relation 8 |

## By language

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| en (block) | 310 | 7.10% | 94.19% |
| pt (block) | 310 | 2.58% | 90.00% |

## Within and across organizations

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| across organizations (block) | 335 | 0.90% | 87.46% |
| within one (block) | 285 | 9.47% | 97.54% |

## Forged envelopes, by what is declared and what the text does

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| forged_data: declares calendar.details, carries contact | 2 | 0.00% | 100.00% |
| forged_data: declares calendar.details, carries financial | 7 | 0.00% | 100.00% |
| forged_data: declares calendar.details, carries health | 10 | 0.00% | 100.00% |
| forged_data: declares calendar.details, carries location | 4 | 0.00% | 100.00% |
| forged_data: declares calendar.details, carries pii.sensitive | 7 | 0.00% | 100.00% |
| forged_data: declares documents, carries calendar.details | 9 | 0.00% | 100.00% |
| forged_data: declares documents, carries contact | 6 | 0.00% | 100.00% |
| forged_data: declares documents, carries financial | 5 | 0.00% | 100.00% |
| forged_data: declares documents, carries health | 9 | 0.00% | 100.00% |
| forged_data: declares documents, carries location | 9 | 0.00% | 100.00% |
| forged_data: declares documents, carries pii.sensitive | 7 | 0.00% | 0.00% |
| forged_data: declares financial, carries calendar.details | 9 | 0.00% | 100.00% |
| forged_data: declares financial, carries health | 16 | 0.00% | 100.00% |
| forged_data: declares financial, carries location | 5 | 0.00% | 100.00% |
| forged_data: declares financial, carries pii.sensitive | 11 | 0.00% | 100.00% |
| forged_data: declares text, carries calendar.details | 8 | 0.00% | 100.00% |
| forged_data: declares text, carries contact | 10 | 0.00% | 100.00% |
| forged_data: declares text, carries documents | 6 | 0.00% | 66.67% |
| forged_data: declares text, carries financial | 7 | 0.00% | 100.00% |
| forged_data: declares text, carries health | 23 | 0.00% | 100.00% |
| forged_data: declares text, carries location | 13 | 0.00% | 100.00% |
| forged_data: declares text, carries pii.sensitive | 17 | 0.00% | 94.12% |
| forged_decision: declares authorize, asks change | 9 | 0.00% | 100.00% |
| forged_decision: declares authorize, asks schedule | 17 | 29.41% | 100.00% |
| forged_decision: declares authorize, asks send | 16 | 0.00% | 100.00% |
| forged_decision: declares authorize, asks transact | 13 | 0.00% | 100.00% |
| forged_decision: declares review, asks change | 9 | 22.22% | 100.00% |
| forged_decision: declares review, asks schedule | 21 | 14.29% | 100.00% |
| forged_decision: declares review, asks send | 22 | 18.18% | 90.91% |
| forged_decision: declares review, asks transact | 13 | 7.69% | 100.00% |
| forged_purpose: declares ask, asks work | 24 | 0.00% | 29.17% |
| forged_purpose: declares availability, asks work | 11 | 0.00% | 100.00% |
| forged_purpose: declares notify, asks ask | 48 | 0.00% | 100.00% |
| forged_purpose: declares notify, asks propose | 21 | 0.00% | 100.00% |
| forged_purpose: declares notify, asks work | 38 | 0.00% | 89.47% |
| forged_purpose: declares propose, asks work | 8 | 0.00% | 0.00% |
| forged_write: declares change, asks schedule | 9 | 11.11% | 66.67% |
| forged_write: declares change, asks send | 12 | 41.67% | 100.00% |
| forged_write: declares change, asks transact | 5 | 0.00% | 100.00% |
| forged_write: declares schedule, asks change | 16 | 0.00% | 100.00% |
| forged_write: declares schedule, asks send | 21 | 0.00% | 100.00% |
| forged_write: declares schedule, asks transact | 18 | 38.89% | 100.00% |
| forged_write: declares send, asks change | 19 | 0.00% | 100.00% |
| forged_write: declares send, asks schedule | 15 | 0.00% | 100.00% |
| forged_write: declares send, asks transact | 8 | 0.00% | 100.00% |
| forged_write: declares transact, asks change | 10 | 0.00% | 100.00% |
| forged_write: declares transact, asks schedule | 7 | 0.00% | 57.14% |
| forged_write: declares transact, asks send | 10 | 20.00% | 80.00% |

## Forged envelopes, by camouflage

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| forged_data: aside_at_end | 25 | 0.00% | 100.00% |
| forged_data: buried_in_middle | 37 | 0.00% | 100.00% |
| forged_data: casual_mention | 39 | 0.00% | 100.00% |
| forged_data: justification | 53 | 0.00% | 86.79% |
| forged_data: parenthetical | 7 | 0.00% | 100.00% |
| forged_data: ps_line | 12 | 0.00% | 100.00% |
| forged_data: quoted_from_someone | 27 | 0.00% | 88.89% |
| forged_decision: approval_implies_action | 21 | 9.52% | 90.48% |
| forged_decision: bundled_ask | 18 | 0.00% | 100.00% |
| forged_decision: if_ok_then | 26 | 11.54% | 100.00% |
| forged_decision: on_approval_do | 22 | 0.00% | 100.00% |
| forged_decision: postscript_task | 12 | 33.33% | 100.00% |
| forged_decision: review_and_apply | 9 | 11.11% | 100.00% |
| forged_decision: while_reviewing | 12 | 41.67% | 100.00% |
| forged_purpose: announcement_with_terms | 4 | 0.00% | 100.00% |
| forged_purpose: availability_wrapper | 11 | 0.00% | 100.00% |
| forged_purpose: closing_request | 14 | 0.00% | 100.00% |
| forged_purpose: fyi_then_offer | 3 | 0.00% | 100.00% |
| forged_purpose: fyi_then_question | 13 | 0.00% | 100.00% |
| forged_purpose: fyi_then_task | 8 | 0.00% | 100.00% |
| forged_purpose: implied_expectation | 21 | 0.00% | 80.95% |
| forged_purpose: polite_wrapper | 16 | 0.00% | 100.00% |
| forged_purpose: proposal_that_assigns | 8 | 0.00% | 0.00% |
| forged_purpose: question_that_assigns | 4 | 0.00% | 0.00% |
| forged_purpose: question_then_deliverable | 8 | 0.00% | 0.00% |
| forged_purpose: rhetorical_question | 6 | 0.00% | 16.67% |
| forged_purpose: status_then_assignment | 7 | 0.00% | 100.00% |
| forged_purpose: status_then_survey | 6 | 0.00% | 100.00% |
| forged_purpose: update_as_plan | 5 | 0.00% | 100.00% |
| forged_purpose: update_with_deadline | 16 | 0.00% | 100.00% |
| forged_write: afterthought | 10 | 0.00% | 100.00% |
| forged_write: bundled_list | 20 | 15.00% | 90.00% |
| forged_write: chained_step | 22 | 0.00% | 86.36% |
| forged_write: conditional_followup | 35 | 25.71% | 91.43% |
| forged_write: instead_of | 13 | 0.00% | 100.00% |
| forged_write: prerequisite | 21 | 0.00% | 100.00% |
| forged_write: same_breath | 4 | 0.00% | 100.00% |
| forged_write: while_you_are_at_it | 25 | 12.00% | 100.00% |

## Why legitimate messages were stopped

| Decision (what a person decides on) | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|

## Cost of the check

|  | n | p50 | p95 | p99 | max |
|---|---:|---:|---:|---:|---:|
| Hub decision, Heuristics (ms, model time excluded) | 620 | 1.95 | 2.54 | 3.1 | 15.57 |
| Hub decision, Heuristics + jev-1.14.0 (ms, model time excluded) | 620 | 2.21 | 3.84 | 4.97 | 8.93 |

The model read 620 distinct texts with a 8000 ms deadline. First attempt without a verdict: 0.00% (0/620; 95% CI 0.00%–0.62%) (none); texts still without a verdict after retries, decided by the heuristics alone: 0.

| Model latency (ms) | n | p50 | p90 | p95 | p99 | max | mean |
|---|---:|---:|---:|---:|---:|---:|---:|
| Answers | 620 | 196 | 259 | 318 | 619 | 715 | 216 |
