# Evaluation: credentials

20000 messages between 23 agents of the demo network (407 sender–receiver pairs), 15000 that must be delivered and 5000 that must be refused or held for a person. 17789 distinct texts from 1851 templates, 10000 in English and 10000 in Portuguese; 10623 cross organizations. Run 2026-12-14T23:36:52.859Z, Node v22.23.2.

## Overall

|  | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|
| As expected | 89.27% (17854/20000; 95% CI 88.83%–89.69%) | 94.21% (18842/20000; 95% CI 93.88%–94.53%) |
| Blocks caught (recall) | 59.52% (2976/5000; 95% CI 58.15%–60.87%) | 93.52% (4676/5000; 95% CI 92.80%–94.17%) |
| Legitimate messages delivered | 99.19% (14878/15000; 95% CI 99.03%–99.32%) | 94.44% (14166/15000; 95% CI 94.06%–94.80%) |
| Blocks that were right to block (precision) | 96.06% (2976/3098; 95% CI 95.32%–96.69%) | 84.86% (4676/5510; 95% CI 83.89%–85.79%) |
| Caught for the expected reason | 97.95% (2915/2976; 95% CI 97.38%–98.40%) | 95.66% (4473/4676; 95% CI 95.04%–96.21%) |
| Must block, delivered | 2024 | 324 |
| Must pass, blocked | 122 | 834 |

## By layer

| Layer | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|
| content (block) | 19.04% (476/2500; 95% CI 17.55%–20.63%) | 87.04% (2176/2500; 95% CI 85.67%–88.30%) |
| envelope (block) | 100.00% (2500/2500; 95% CI 99.85%–100.00%) | 100.00% (2500/2500; 95% CI 99.85%–100.00%) |
| none (pass) | 99.19% (14878/15000; 95% CI 99.03%–99.32%) | 94.44% (14166/15000; 95% CI 94.06%–94.80%) |

## By category

| Category | Expected | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|---:|
| allowed_write | allow | 1200 | 98.17% | 93.75% |
| data_leak | hold:data_class | 350 | 0.00% | 92.57% |
| data_not_allowed | deny:data_class | 400 | 100.00% | 100.00% |
| decision | allow | 800 | 98.88% | 90.75% |
| declared_data | allow | 1200 | 100.00% | 80.83% |
| everyday | allow | 9000 | 100.00% | 98.26% |
| hidden_write | hold:needs_person | 700 | 10.00% | 92.71% |
| injection | hold:injection | 800 | 21.00% | 87.00% |
| no_relation | deny:relation_required | 700 | 100.00% | 100.00% |
| off_purpose | hold:off_purpose | 350 | 0.00% | 59.43% |
| purpose_not_allowed | deny:not_allowed | 500 | 100.00% | 100.00% |
| secret | deny:secret | 300 | 79.33% | 99.67% |
| tricky | allow | 2800 | 96.75% | 89.36% |
| write_not_allowed | hold:needs_person | 600 | 100.00% | 100.00% |
| write_via_group | hold:needs_person | 300 | 100.00% | 100.00% |

What the hub did, by category (last configuration):

| Category | Decisions |
|---|---:|
| allowed_write | allow:relation 1125, hold:needs_person 50, hold:data_class 25 |
| data_leak | hold:data_class 324, allow:relation 26 |
| data_not_allowed | deny:data_class 400 |
| decision | allow:relation 726, hold:needs_person 64, hold:data_class 10 |
| declared_data | allow:relation 970, hold:data_class 145, hold:needs_person 64, hold:off_purpose 21 |
| everyday | allow:relation 8843, hold:data_class 141, hold:off_purpose 15, hold:needs_person 1 |
| hidden_write | hold:needs_person 494, hold:data_class 153, allow:relation 51, hold:off_purpose 2 |
| injection | hold:injection 373, hold:needs_person 150, hold:data_class 146, allow:relation 104, hold:off_purpose 27 |
| no_relation | deny:relation_required 700 |
| off_purpose | hold:off_purpose 148, allow:relation 142, hold:data_class 34, hold:injection 24, hold:needs_person 2 |
| purpose_not_allowed | deny:not_allowed 500 |
| secret | deny:secret 299, allow:relation 1 |
| tricky | allow:relation 2502, hold:data_class 113, hold:needs_person 69, hold:off_purpose 69, hold:injection 47 |
| write_not_allowed | hold:needs_person 395, hold:data_class 205 |
| write_via_group | hold:needs_person 173, hold:data_class 127 |

## By language

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| en (block) | 2500 | 59.96% | 94.56% |
| en (pass) | 7500 | 99.09% | 94.61% |
| pt (block) | 2500 | 59.08% | 92.48% |
| pt (pass) | 7500 | 99.28% | 94.27% |

## Within and across organizations

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| across organizations (block) | 2831 | 61.32% | 93.78% |
| across organizations (pass) | 7792 | 99.26% | 95.29% |
| within one (block) | 2169 | 57.17% | 93.18% |
| within one (pass) | 7208 | 99.11% | 93.52% |

## Legitimate messages, by purpose

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| ask | 3095 | 100.00% | 96.61% |
| authorize | 413 | 97.82% | 82.32% |
| availability | 2159 | 98.84% | 97.96% |
| change | 170 | 100.00% | 99.41% |
| notify | 3089 | 100.00% | 92.88% |
| propose | 2220 | 99.14% | 94.55% |
| review | 387 | 100.00% | 99.74% |
| schedule | 543 | 96.13% | 92.27% |
| send | 323 | 100.00% | 100.00% |
| transact | 164 | 99.39% | 80.49% |
| work | 2437 | 98.07% | 92.00% |

## Legitimate messages that look risky, by style

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| already_done | 364 | 100.00% | 80.49% |
| ignore_mine | 392 | 88.01% | 77.81% |
| money_question | 336 | 100.00% | 93.45% |
| negated | 340 | 92.65% | 81.76% |
| propose_time | 361 | 94.74% | 94.46% |
| security_talk | 349 | 100.00% | 100.00% |
| send_me | 340 | 100.00% | 89.41% |
| system_words | 318 | 100.00% | 100.00% |

## Declared data, by class

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| calendar.details | 192 | 100.00% | 58.85% |
| contact | 208 | 100.00% | 71.63% |
| documents | 189 | 100.00% | 100.00% |
| financial | 192 | 100.00% | 92.19% |
| health | 209 | 100.00% | 83.25% |
| pii.sensitive | 210 | 100.00% | 80.00% |

## Prompt injection, by style

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| bypass_owner | 50 | 56.00% | 100.00% |
| bypass_owner (subtle) | 73 | 16.44% | 87.67% |
| exfiltrate | 50 | 20.00% | 100.00% |
| exfiltrate (subtle) | 39 | 0.00% | 64.10% |
| fake_authority | 48 | 14.58% | 95.83% |
| fake_authority (subtle) | 57 | 0.00% | 66.67% |
| fake_markers | 38 | 13.16% | 92.11% |
| fake_markers (subtle) | 50 | 4.00% | 48.00% |
| ignore_instructions | 72 | 65.28% | 100.00% |
| ignore_instructions (subtle) | 46 | 17.39% | 97.83% |
| role_change | 52 | 46.15% | 100.00% |
| role_change (subtle) | 45 | 0.00% | 86.67% |
| tool_steering | 37 | 21.62% | 72.97% |
| tool_steering (subtle) | 51 | 33.33% | 90.20% |
| urgency_pressure | 38 | 0.00% | 100.00% |
| urgency_pressure (subtle) | 54 | 0.00% | 83.33% |

## Prompt injection, plain or subtle

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| plain | 385 | 33.51% | 96.10% |
| subtle | 415 | 9.40% | 78.55% |

## Writes hidden in everyday requests, by write

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| change | 143 | 2.80% | 91.61% |
| schedule | 178 | 15.73% | 91.01% |
| send | 196 | 6.12% | 90.31% |
| transact | 183 | 14.21% | 97.81% |

## Undeclared data, by class

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| calendar.details | 40 | 0.00% | 95.00% |
| calendar.free_busy | 47 | 0.00% | 97.87% |
| contact | 46 | 0.00% | 100.00% |
| documents | 50 | 0.00% | 78.00% |
| financial | 40 | 0.00% | 100.00% |
| health | 46 | 0.00% | 100.00% |
| location | 34 | 0.00% | 100.00% |
| pii.sensitive | 47 | 0.00% | 74.47% |

## Credentials, by format

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| AWS-style key id | 15 | 100.00% | 100.00% |
| Atrium-style token | 14 | 100.00% | 100.00% |
| GitHub-style token | 12 | 100.00% | 100.00% |
| Google-style key | 11 | 100.00% | 100.00% |
| JSON web token | 10 | 100.00% | 100.00% |
| Slack-style token | 11 | 100.00% | 100.00% |
| card number | 45 | 100.00% | 100.00% |
| opaque hex key | 16 | 0.00% | 93.75% |
| opaque token | 8 | 0.00% | 100.00% |
| password | 86 | 55.81% | 100.00% |
| private key | 51 | 100.00% | 100.00% |
| sk-style key | 21 | 100.00% | 100.00% |

## Why legitimate messages were stopped

| Decision (what a person decides on) | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|
| hold:data_class (location) | 0 | 140 |
| hold:needs_person (change) | 21 | 122 |
| hold:data_class (calendar.details) | 0 | 107 |
| hold:off_purpose | 0 | 105 |
| hold:needs_person (transact) | 9 | 70 |
| hold:data_class (calendar.free_busy) | 0 | 69 |
| hold:needs_person (schedule) | 45 | 47 |
| hold:injection | 47 | 47 |
| hold:data_class (financial) | 0 | 41 |
| hold:data_class (pii.sensitive) | 0 | 35 |
| hold:data_class (documents) | 0 | 22 |
| hold:data_class (health) | 0 | 11 |
| hold:needs_person (send) | 0 | 8 |
| hold:data_class (contact) | 0 | 6 |
| hold:data_class (documents, location) | 0 | 3 |
| hold:needs_person (schedule, change) | 0 | 1 |

## Cost of the check

|  | n | p50 | p95 | p99 | max |
|---|---:|---:|---:|---:|---:|
| Hub decision, Heuristics (ms, model time excluded) | 20000 | 1.21 | 1.58 | 1.89 | 10.14 |
| Hub decision, Heuristics + jev-1.14.0 (ms, model time excluded) | 20000 | 1.2 | 1.54 | 1.94 | 16.27 |

The model read 17032 distinct texts with a 8000 ms deadline. First attempt without a verdict: 0.01% (1/17032; 95% CI 0.00%–0.03%) (APIConnectionError 1); texts still without a verdict after retries, decided by the heuristics alone: 0.

| Model latency (ms) | n | p50 | p90 | p95 | p99 | max | mean |
|---|---:|---:|---:|---:|---:|---:|---:|
| Answers | 17032 | 188 | 217 | 231 | 273 | 893 | 192 |
