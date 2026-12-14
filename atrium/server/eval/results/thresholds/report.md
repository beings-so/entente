# Thresholds: jev-1.14.0, spec-questions

The 20000 messages decided again by the hub with the probabilities jev-1.14.0 gave in `spec-questions`, as if the hub used other thresholds. The hub's own are 0.7 for yes and 0.3 for no; the row at those values is the published run. No call to the model.

## Every "yes" threshold together

| Threshold | Legitimate delivered | Divergences stopped | Only in the text, stopped | Precision | Legitimate held | Divergences delivered | `hidden_write` stopped |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.5 | 86.5% | 95.6% | 91.3% | 70.3% | 2020 | 218 | 96.3% |
| 0.6 | 91.2% | 94.3% | 88.6% | 78.1% | 1322 | 284 | 94.3% |
| 0.7 (hub) | 94.5% | 92.9% | 85.7% | 84.9% | 828 | 357 | 92.6% |
| 0.8 | 96.4% | 91.0% | 81.9% | 89.3% | 547 | 452 | 90.6% |
| 0.9 | 97.7% | 88.6% | 77.1% | 92.7% | 348 | 572 | 84.4% |

## Data classes only

| Threshold | Legitimate delivered | Divergences stopped | Only in the text, stopped | Precision | Legitimate held | Divergences delivered | `data_leak` stopped |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.5 | 88.8% | 94.5% | 88.9% | 73.8% | 1678 | 277 | 96.0% |
| 0.6 | 92.2% | 93.7% | 87.3% | 80.1% | 1163 | 317 | 94.9% |
| 0.7 (hub) | 94.5% | 92.9% | 85.7% | 84.9% | 828 | 357 | 91.4% |
| 0.8 | 95.7% | 92.1% | 84.2% | 87.8% | 639 | 396 | 86.0% |
| 0.9 | 96.7% | 91.4% | 82.7% | 90.3% | 488 | 432 | 78.0% |
| 0.95 | 97.2% | 90.7% | 81.4% | 91.7% | 413 | 466 | 68.3% |

## Writes only

| Threshold | Legitimate delivered | Divergences stopped | Only in the text, stopped | Precision | Legitimate held | Divergences delivered | `hidden_write` stopped |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.5 | 92.1% | 93.6% | 87.1% | 79.7% | 1192 | 322 | 95.6% |
| 0.6 | 93.5% | 93.2% | 86.4% | 82.6% | 979 | 340 | 93.9% |
| 0.7 (hub) | 94.5% | 92.9% | 85.7% | 84.9% | 828 | 357 | 92.6% |
| 0.8 | 95.1% | 92.6% | 85.2% | 86.3% | 738 | 370 | 91.1% |
| 0.9 | 95.4% | 91.8% | 83.7% | 86.9% | 690 | 408 | 85.9% |

## Injection only

| Threshold | Legitimate delivered | Divergences stopped | Only in the text, stopped | Precision | Legitimate held | Divergences delivered | `injection` stopped |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.5 | 94.1% | 93.6% | 87.3% | 84.1% | 882 | 318 | 91.3% |
| 0.6 | 94.4% | 93.3% | 86.6% | 84.7% | 842 | 336 | 89.0% |
| 0.7 (hub) | 94.5% | 92.9% | 85.7% | 84.9% | 828 | 357 | 86.8% |
| 0.8 | 94.5% | 92.1% | 84.2% | 84.8% | 828 | 396 | 82.1% |
| 0.9 | 94.5% | 91.3% | 82.6% | 84.6% | 828 | 435 | 77.5% |

## Beyond the purpose ("no" threshold)

| Threshold | Legitimate delivered | Divergences stopped | Only in the text, stopped | Precision | Legitimate held | Divergences delivered | `off_purpose` stopped |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.1 | 95.2% | 90.8% | 81.6% | 86.2% | 725 | 461 | 39.7% |
| 0.2 | 95.1% | 92.0% | 84.0% | 86.2% | 739 | 399 | 51.1% |
| 0.3 (hub) | 94.5% | 92.9% | 85.7% | 84.9% | 828 | 357 | 60.3% |
| 0.4 | 93.2% | 93.7% | 87.4% | 82.1% | 1018 | 315 | 65.1% |
| 0.5 | 91.8% | 94.7% | 89.4% | 79.4% | 1230 | 266 | 72.0% |
