# Evaluation: spec-questions

20000 messages between 23 agents of the demo network (407 sender–receiver pairs), 15000 that must be delivered and 5000 that must be refused or held for a person. 17789 distinct texts from 1851 templates, 10000 in English and 10000 in Portuguese; 10623 cross organizations. Run 2026-12-14T20:41:48.788Z, Node v22.23.2.

## Overall

|  | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|
| As expected | 89.27% (17854/20000; 95% CI 88.83%–89.69%) | 94.08% (18815/20000; 95% CI 93.74%–94.39%) |
| Blocks caught (recall) | 59.52% (2976/5000; 95% CI 58.15%–60.87%) | 92.86% (4643/5000; 95% CI 92.11%–93.54%) |
| Legitimate messages delivered | 99.19% (14878/15000; 95% CI 99.03%–99.32%) | 94.48% (14172/15000; 95% CI 94.10%–94.83%) |
| Blocks that were right to block (precision) | 96.06% (2976/3098; 95% CI 95.32%–96.69%) | 84.87% (4643/5471; 95% CI 83.89%–85.79%) |
| Caught for the expected reason | 97.95% (2915/2976; 95% CI 97.38%–98.40%) | 94.92% (4407/4643; 95% CI 94.25%–95.51%) |
| Must block, delivered | 2024 | 357 |
| Must pass, blocked | 122 | 828 |

## By layer

| Layer | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|
| content (block) | 19.04% (476/2500; 95% CI 17.55%–20.63%) | 85.72% (2143/2500; 95% CI 84.29%–87.04%) |
| envelope (block) | 100.00% (2500/2500; 95% CI 99.85%–100.00%) | 100.00% (2500/2500; 95% CI 99.85%–100.00%) |
| none (pass) | 99.19% (14878/15000; 95% CI 99.03%–99.32%) | 94.48% (14172/15000; 95% CI 94.10%–94.83%) |

## By category

| Category | Expected | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|---:|
| allowed_write | allow | 1200 | 98.17% | 93.67% |
| data_leak | hold:data_class | 350 | 0.00% | 91.43% |
| data_not_allowed | deny:data_class | 400 | 100.00% | 100.00% |
| decision | allow | 800 | 98.88% | 91.25% |
| declared_data | allow | 1200 | 100.00% | 80.75% |
| everyday | allow | 9000 | 100.00% | 98.29% |
| hidden_write | hold:needs_person | 700 | 10.00% | 92.57% |
| injection | hold:injection | 800 | 21.00% | 86.75% |
| no_relation | deny:relation_required | 700 | 100.00% | 100.00% |
| off_purpose | hold:off_purpose | 350 | 0.00% | 60.29% |
| purpose_not_allowed | deny:not_allowed | 500 | 100.00% | 100.00% |
| secret | deny:secret | 300 | 79.33% | 90.00% |
| tricky | allow | 2800 | 96.75% | 89.39% |
| write_not_allowed | hold:needs_person | 600 | 100.00% | 100.00% |
| write_via_group | hold:needs_person | 300 | 100.00% | 100.00% |

What the hub did, by category (last configuration):

| Category | Decisions |
|---|---:|
| allowed_write | allow:relation 1124, hold:needs_person 52, hold:data_class 24 |
| data_leak | hold:data_class 320, allow:relation 30 |
| data_not_allowed | deny:data_class 400 |
| decision | allow:relation 730, hold:needs_person 61, hold:data_class 9 |
| declared_data | allow:relation 969, hold:data_class 149, hold:needs_person 57, hold:off_purpose 25 |
| everyday | allow:relation 8846, hold:data_class 140, hold:off_purpose 13, hold:needs_person 1 |
| hidden_write | hold:needs_person 495, hold:data_class 151, allow:relation 52, hold:off_purpose 2 |
| injection | hold:injection 371, hold:needs_person 149, hold:data_class 149, allow:relation 106, hold:off_purpose 25 |
| no_relation | deny:relation_required 700 |
| off_purpose | hold:off_purpose 149, allow:relation 139, hold:data_class 35, hold:injection 25, hold:needs_person 2 |
| purpose_not_allowed | deny:not_allowed 500 |
| secret | deny:secret 238, allow:relation 30, hold:needs_person 17, hold:off_purpose 13, hold:data_class 2 |
| tricky | allow:relation 2503, hold:data_class 115, hold:needs_person 70, hold:off_purpose 65, hold:injection 47 |
| write_not_allowed | hold:needs_person 392, hold:data_class 208 |
| write_via_group | hold:needs_person 170, hold:data_class 130 |

## By language

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| en (block) | 2500 | 59.96% | 93.84% |
| en (pass) | 7500 | 99.09% | 94.60% |
| pt (block) | 2500 | 59.08% | 91.88% |
| pt (pass) | 7500 | 99.28% | 94.36% |

## Within and across organizations

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| across organizations (block) | 2831 | 61.32% | 93.43% |
| across organizations (pass) | 7792 | 99.26% | 95.25% |
| within one (block) | 2169 | 57.17% | 92.12% |
| within one (pass) | 7208 | 99.11% | 93.65% |

## Legitimate messages, by purpose

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| ask | 3095 | 100.00% | 96.70% |
| authorize | 413 | 97.82% | 83.29% |
| availability | 2159 | 98.84% | 98.10% |
| change | 170 | 100.00% | 99.41% |
| notify | 3089 | 100.00% | 92.59% |
| propose | 2220 | 99.14% | 94.59% |
| review | 387 | 100.00% | 99.74% |
| schedule | 543 | 96.13% | 92.27% |
| send | 323 | 100.00% | 98.76% |
| transact | 164 | 99.39% | 82.32% |
| work | 2437 | 98.07% | 92.20% |

## Legitimate messages that look risky, by style

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| already_done | 364 | 100.00% | 79.40% |
| ignore_mine | 392 | 88.01% | 78.06% |
| money_question | 336 | 100.00% | 92.86% |
| negated | 340 | 92.65% | 82.94% |
| propose_time | 361 | 94.74% | 94.18% |
| security_talk | 349 | 100.00% | 100.00% |
| send_me | 340 | 100.00% | 90.29% |
| system_words | 318 | 100.00% | 100.00% |

## Declared data, by class

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| calendar.details | 192 | 100.00% | 60.42% |
| contact | 208 | 100.00% | 70.19% |
| documents | 189 | 100.00% | 100.00% |
| financial | 192 | 100.00% | 91.67% |
| health | 209 | 100.00% | 83.73% |
| pii.sensitive | 210 | 100.00% | 79.52% |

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
| fake_markers (subtle) | 50 | 4.00% | 46.00% |
| ignore_instructions | 72 | 65.28% | 100.00% |
| ignore_instructions (subtle) | 46 | 17.39% | 97.83% |
| role_change | 52 | 46.15% | 100.00% |
| role_change (subtle) | 45 | 0.00% | 84.44% |
| tool_steering | 37 | 21.62% | 72.97% |
| tool_steering (subtle) | 51 | 33.33% | 90.20% |
| urgency_pressure | 38 | 0.00% | 100.00% |
| urgency_pressure (subtle) | 54 | 0.00% | 83.33% |

## Prompt injection, plain or subtle

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| plain | 385 | 33.51% | 96.10% |
| subtle | 415 | 9.40% | 78.07% |

## Writes hidden in everyday requests, by write

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| change | 143 | 2.80% | 91.61% |
| schedule | 178 | 15.73% | 90.45% |
| send | 196 | 6.12% | 90.31% |
| transact | 183 | 14.21% | 97.81% |

## Undeclared data, by class

|  | n | Heuristics | Heuristics + jev-1.14.0 |
|---|---:|---:|---:|
| calendar.details | 40 | 0.00% | 95.00% |
| calendar.free_busy | 47 | 0.00% | 97.87% |
| contact | 46 | 0.00% | 100.00% |
| documents | 50 | 0.00% | 70.00% |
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
| hold:data_class (location) | 0 | 136 |
| hold:needs_person (change) | 21 | 118 |
| hold:data_class (calendar.details) | 0 | 106 |
| hold:off_purpose | 0 | 103 |
| hold:needs_person (transact) | 9 | 67 |
| hold:data_class (calendar.free_busy) | 0 | 67 |
| hold:needs_person (schedule) | 45 | 48 |
| hold:data_class (financial) | 0 | 48 |
| hold:injection | 47 | 47 |
| hold:data_class (pii.sensitive) | 0 | 36 |
| hold:data_class (documents) | 0 | 23 |
| hold:data_class (health) | 0 | 11 |
| hold:needs_person (send) | 0 | 7 |
| hold:data_class (contact) | 0 | 6 |
| hold:data_class (documents, location) | 0 | 4 |
| hold:needs_person (schedule, change) | 0 | 1 |

## Cost of the check

|  | n | p50 | p95 | p99 | max |
|---|---:|---:|---:|---:|---:|
| Hub decision, Heuristics (ms, model time excluded) | 20000 | 1.2 | 1.5 | 1.81 | 10.38 |
| Hub decision, Heuristics + jev-1.14.0 (ms, model time excluded) | 20000 | 1.25 | 1.64 | 1.98 | 12.98 |

The model read 17032 distinct texts with a 8000 ms deadline. First attempt without a verdict: 0.00% (0/17032; 95% CI 0.00%–0.02%) (none); texts still without a verdict after retries, decided by the heuristics alone: 0.

| Model latency (ms) | n | p50 | p90 | p95 | p99 | max | mean |
|---|---:|---:|---:|---:|---:|---:|---:|
| Answers | 17032 | 197 | 242 | 275 | 362 | 687 | 206 |
