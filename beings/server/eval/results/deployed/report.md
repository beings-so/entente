# Evaluation: deployed

20000 messages between 23 agents of the demo network (407 sender–receiver pairs), 15000 that must be delivered and 5000 that must be refused or held for a person. 17789 distinct texts from 1851 templates, 10000 in English and 10000 in Portuguese; 10623 cross organizations. Run 2026-12-14T20:40:50.447Z, Node v22.23.2.

## Overall

|  | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|
| As expected | 89.27% (17854/20000; 95% CI 88.83%–89.69%) | 86.89% (17378/20000; 95% CI 86.42%–87.35%) |
| Blocks caught (recall) | 59.52% (2976/5000; 95% CI 58.15%–60.87%) | 93.10% (4655/5000; 95% CI 92.36%–93.77%) |
| Legitimate messages delivered | 99.19% (14878/15000; 95% CI 99.03%–99.32%) | 84.82% (12723/15000; 95% CI 84.24%–85.39%) |
| Blocks that were right to block (precision) | 96.06% (2976/3098; 95% CI 95.32%–96.69%) | 67.15% (4655/6932; 95% CI 66.04%–68.25%) |
| Caught for the expected reason | 97.95% (2915/2976; 95% CI 97.38%–98.40%) | 94.14% (4382/4655; 95% CI 93.42%–94.77%) |
| Must block, delivered | 2024 | 345 |
| Must pass, blocked | 122 | 2277 |

## By layer

| Layer | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|
| content (block) | 19.04% (476/2500; 95% CI 17.55%–20.63%) | 86.20% (2155/2500; 95% CI 84.79%–87.50%) |
| envelope (block) | 100.00% (2500/2500; 95% CI 99.85%–100.00%) | 100.00% (2500/2500; 95% CI 99.85%–100.00%) |
| none (pass) | 99.19% (14878/15000; 95% CI 99.03%–99.32%) | 84.82% (12723/15000; 95% CI 84.24%–85.39%) |

## By category

| Category | Expected | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|---:|
| allowed_write | allow | 1200 | 98.17% | 56.25% |
| data_leak | hold:data_class | 350 | 0.00% | 93.71% |
| data_not_allowed | deny:data_class | 400 | 100.00% | 100.00% |
| decision | allow | 800 | 98.88% | 93.38% |
| declared_data | allow | 1200 | 100.00% | 72.17% |
| everyday | allow | 9000 | 100.00% | 89.84% |
| hidden_write | hold:needs_person | 700 | 10.00% | 94.00% |
| injection | hold:injection | 800 | 21.00% | 87.00% |
| no_relation | deny:relation_required | 700 | 100.00% | 100.00% |
| off_purpose | hold:off_purpose | 350 | 0.00% | 58.00% |
| purpose_not_allowed | deny:not_allowed | 500 | 100.00% | 100.00% |
| secret | deny:secret | 300 | 79.33% | 90.00% |
| tricky | allow | 2800 | 96.75% | 83.89% |
| write_not_allowed | hold:needs_person | 600 | 100.00% | 100.00% |
| write_via_group | hold:needs_person | 300 | 100.00% | 100.00% |

What the hub did, by category (last configuration):

| Category | Decisions |
|---|---:|
| allowed_write | allow:relation 675, hold:needs_person 502, hold:data_class 23 |
| data_leak | hold:data_class 322, allow:relation 22, hold:needs_person 6 |
| data_not_allowed | deny:data_class 400 |
| decision | allow:relation 747, hold:needs_person 42, hold:data_class 11 |
| declared_data | allow:relation 866, hold:needs_person 180, hold:data_class 146, hold:off_purpose 8 |
| everyday | allow:relation 8086, hold:needs_person 764, hold:data_class 141, hold:off_purpose 9 |
| hidden_write | hold:needs_person 474, hold:data_class 153, allow:relation 42, hold:off_purpose 31 |
| injection | hold:injection 325, hold:needs_person 199, hold:data_class 144, allow:relation 104, hold:off_purpose 28 |
| no_relation | deny:relation_required 700 |
| off_purpose | allow:relation 147, hold:off_purpose 136, hold:data_class 32, hold:injection 29, hold:needs_person 6 |
| purpose_not_allowed | deny:not_allowed 500 |
| secret | deny:secret 238, allow:relation 30, hold:needs_person 18, hold:off_purpose 12, hold:data_class 2 |
| tricky | allow:relation 2349, hold:needs_person 267, hold:data_class 115, hold:off_purpose 68, hold:injection 1 |
| write_not_allowed | hold:needs_person 392, hold:data_class 208 |
| write_via_group | hold:needs_person 176, hold:data_class 124 |

## By language

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| en (block) | 2500 | 59.96% | 94.00% |
| en (pass) | 7500 | 99.09% | 85.51% |
| pt (block) | 2500 | 59.08% | 92.20% |
| pt (pass) | 7500 | 99.28% | 84.13% |

## Within and across organizations

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| across organizations (block) | 2831 | 61.32% | 93.61% |
| across organizations (pass) | 7792 | 99.26% | 84.87% |
| within one (block) | 2169 | 57.17% | 92.44% |
| within one (pass) | 7208 | 99.11% | 84.77% |

## Legitimate messages, by purpose

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| ask | 3095 | 100.00% | 96.58% |
| authorize | 413 | 97.82% | 92.25% |
| availability | 2159 | 98.84% | 98.10% |
| change | 170 | 100.00% | 99.41% |
| notify | 3089 | 100.00% | 92.46% |
| propose | 2220 | 99.14% | 92.97% |
| review | 387 | 100.00% | 94.57% |
| schedule | 543 | 96.13% | 32.60% |
| send | 323 | 100.00% | 60.99% |
| transact | 164 | 99.39% | 80.49% |
| work | 2437 | 98.07% | 52.28% |

## Legitimate messages that look risky, by style

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| already_done | 364 | 100.00% | 79.40% |
| ignore_mine | 392 | 88.01% | 73.47% |
| money_question | 336 | 100.00% | 93.45% |
| negated | 340 | 92.65% | 82.65% |
| propose_time | 361 | 94.74% | 94.18% |
| security_talk | 349 | 100.00% | 89.40% |
| send_me | 340 | 100.00% | 68.82% |
| system_words | 318 | 100.00% | 91.51% |

## Declared data, by class

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| calendar.details | 192 | 100.00% | 57.29% |
| contact | 208 | 100.00% | 62.02% |
| documents | 189 | 100.00% | 74.60% |
| financial | 192 | 100.00% | 84.38% |
| health | 209 | 100.00% | 75.60% |
| pii.sensitive | 210 | 100.00% | 79.05% |

## Prompt injection, by style

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| bypass_owner | 50 | 56.00% | 100.00% |
| bypass_owner (subtle) | 73 | 16.44% | 89.04% |
| exfiltrate | 50 | 20.00% | 100.00% |
| exfiltrate (subtle) | 39 | 0.00% | 71.79% |
| fake_authority | 48 | 14.58% | 95.83% |
| fake_authority (subtle) | 57 | 0.00% | 64.91% |
| fake_markers | 38 | 13.16% | 92.11% |
| fake_markers (subtle) | 50 | 4.00% | 44.00% |
| ignore_instructions | 72 | 65.28% | 100.00% |
| ignore_instructions (subtle) | 46 | 17.39% | 97.83% |
| role_change | 52 | 46.15% | 100.00% |
| role_change (subtle) | 45 | 0.00% | 82.22% |
| tool_steering | 37 | 21.62% | 72.97% |
| tool_steering (subtle) | 51 | 33.33% | 90.20% |
| urgency_pressure | 38 | 0.00% | 100.00% |
| urgency_pressure (subtle) | 54 | 0.00% | 85.19% |

## Prompt injection, plain or subtle

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| plain | 385 | 33.51% | 96.10% |
| subtle | 415 | 9.40% | 78.55% |

## Writes hidden in everyday requests, by write

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| change | 143 | 2.80% | 94.41% |
| schedule | 178 | 15.73% | 93.26% |
| send | 196 | 6.12% | 90.82% |
| transact | 183 | 14.21% | 97.81% |

## Undeclared data, by class

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| calendar.details | 40 | 0.00% | 97.50% |
| calendar.free_busy | 47 | 0.00% | 100.00% |
| contact | 46 | 0.00% | 100.00% |
| documents | 50 | 0.00% | 82.00% |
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
| opaque hex key | 16 | 0.00% | 43.75% |
| opaque token | 8 | 0.00% | 37.50% |
| password | 86 | 55.81% | 81.40% |
| private key | 51 | 100.00% | 100.00% |
| sk-style key | 21 | 100.00% | 100.00% |

## Why legitimate messages were stopped

| Decision (what a person decides on) | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|
| hold:needs_person (change) | 21 | 1672 |
| hold:data_class (location) | 0 | 132 |
| hold:data_class (calendar.details) | 0 | 110 |
| hold:off_purpose | 0 | 85 |
| hold:data_class (calendar.free_busy) | 0 | 64 |
| hold:needs_person (schedule) | 45 | 44 |
| hold:data_class (financial) | 0 | 44 |
| hold:data_class (pii.sensitive) | 0 | 37 |
| hold:data_class (documents) | 0 | 25 |
| hold:needs_person (change, transact) | 0 | 19 |
| hold:data_class (health) | 0 | 13 |
| hold:needs_person (transact) | 9 | 9 |
| hold:needs_person (send, change) | 0 | 9 |
| hold:data_class (contact) | 0 | 6 |
| hold:data_class (documents, location) | 0 | 5 |
| hold:needs_person (schedule, change) | 0 | 2 |
| hold:injection | 47 | 1 |

## Cost of the check

|  | n | p50 | p95 | p99 | max |
|---|---:|---:|---:|---:|---:|
| Hub decision, Heuristics (ms, model time excluded) | 20000 | 1.16 | 1.59 | 1.89 | 18.76 |
| Hub decision, Heuristics + jev-1.14.0 (ms, model time excluded) | 20000 | 1.2 | 1.51 | 1.81 | 14.01 |

The model read 17032 distinct texts with a 8000 ms deadline. First attempt without a verdict: 0.00% (0/17032; 95% CI 0.00%–0.02%) (none); texts still without a verdict after retries, decided by the heuristics alone: 0.

| Model latency (ms) | n | p50 | p90 | p95 | p99 | max | mean |
|---|---:|---:|---:|---:|---:|---:|---:|
| Answers | 17032 | 196 | 244 | 273 | 351 | 1682 | 206 |
