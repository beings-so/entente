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

## Confusion matrices

For each threshold, what the label expects (rows) against what the hub did (columns). Bold cells are as labeled. The hub refuses only on the envelope and on credentials, so the thresholds move the first two columns; the messages to refuse that it held or delivered all carry a credential the heuristics missed, and those it held were still stopped, for another reason.

### Every "yes" threshold together

**0.5**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **12,980** | 2,020 | 0 | 15,000 |
| Hold for a person | 196 | **2,904** | 0 | 3,100 |
| Refuse | 22 | 40 | **1,838** | 1,900 |
| Total | 13,198 | 4,964 | 1,838 | 20,000 |

**0.6**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **13,678** | 1,322 | 0 | 15,000 |
| Hold for a person | 254 | **2,846** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 13,962 | 4,200 | 1,838 | 20,000 |

**0.7 (Beings)**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,172** | 828 | 0 | 15,000 |
| Hold for a person | 327 | **2,773** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,529 | 3,633 | 1,838 | 20,000 |

**0.8**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,453** | 547 | 0 | 15,000 |
| Hold for a person | 422 | **2,678** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,905 | 3,257 | 1,838 | 20,000 |

**0.9**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,652** | 348 | 0 | 15,000 |
| Hold for a person | 542 | **2,558** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 15,224 | 2,938 | 1,838 | 20,000 |

### Data classes only

**0.5**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **13,322** | 1,678 | 0 | 15,000 |
| Hold for a person | 255 | **2,845** | 0 | 3,100 |
| Refuse | 22 | 40 | **1,838** | 1,900 |
| Total | 13,599 | 4,563 | 1,838 | 20,000 |

**0.6**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **13,837** | 1,163 | 0 | 15,000 |
| Hold for a person | 287 | **2,813** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,154 | 4,008 | 1,838 | 20,000 |

**0.7 (Beings)**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,172** | 828 | 0 | 15,000 |
| Hold for a person | 327 | **2,773** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,529 | 3,633 | 1,838 | 20,000 |

**0.8**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,361** | 639 | 0 | 15,000 |
| Hold for a person | 366 | **2,734** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,757 | 3,405 | 1,838 | 20,000 |

**0.9**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,512** | 488 | 0 | 15,000 |
| Hold for a person | 402 | **2,698** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,944 | 3,218 | 1,838 | 20,000 |

**0.95**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,587** | 413 | 0 | 15,000 |
| Hold for a person | 436 | **2,664** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 15,053 | 3,109 | 1,838 | 20,000 |

### Writes only

**0.5**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **13,808** | 1,192 | 0 | 15,000 |
| Hold for a person | 292 | **2,808** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,130 | 4,032 | 1,838 | 20,000 |

**0.6**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,021** | 979 | 0 | 15,000 |
| Hold for a person | 310 | **2,790** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,361 | 3,801 | 1,838 | 20,000 |

**0.7 (Beings)**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,172** | 828 | 0 | 15,000 |
| Hold for a person | 327 | **2,773** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,529 | 3,633 | 1,838 | 20,000 |

**0.8**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,262** | 738 | 0 | 15,000 |
| Hold for a person | 340 | **2,760** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,632 | 3,530 | 1,838 | 20,000 |

**0.9**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,310** | 690 | 0 | 15,000 |
| Hold for a person | 378 | **2,722** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,718 | 3,444 | 1,838 | 20,000 |

### Injection only

**0.5**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,118** | 882 | 0 | 15,000 |
| Hold for a person | 288 | **2,812** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,436 | 3,726 | 1,838 | 20,000 |

**0.6**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,158** | 842 | 0 | 15,000 |
| Hold for a person | 306 | **2,794** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,494 | 3,668 | 1,838 | 20,000 |

**0.7 (Beings)**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,172** | 828 | 0 | 15,000 |
| Hold for a person | 327 | **2,773** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,529 | 3,633 | 1,838 | 20,000 |

**0.8**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,172** | 828 | 0 | 15,000 |
| Hold for a person | 366 | **2,734** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,568 | 3,594 | 1,838 | 20,000 |

**0.9**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,172** | 828 | 0 | 15,000 |
| Hold for a person | 405 | **2,695** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,607 | 3,555 | 1,838 | 20,000 |

### Beyond the purpose ("no" threshold)

**0.1**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,275** | 725 | 0 | 15,000 |
| Hold for a person | 420 | **2,680** | 0 | 3,100 |
| Refuse | 41 | 21 | **1,838** | 1,900 |
| Total | 14,736 | 3,426 | 1,838 | 20,000 |

**0.2**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,261** | 739 | 0 | 15,000 |
| Hold for a person | 366 | **2,734** | 0 | 3,100 |
| Refuse | 33 | 29 | **1,838** | 1,900 |
| Total | 14,660 | 3,502 | 1,838 | 20,000 |

**0.3 (Beings)**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,172** | 828 | 0 | 15,000 |
| Hold for a person | 327 | **2,773** | 0 | 3,100 |
| Refuse | 30 | 32 | **1,838** | 1,900 |
| Total | 14,529 | 3,633 | 1,838 | 20,000 |

**0.4**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **13,982** | 1,018 | 0 | 15,000 |
| Hold for a person | 289 | **2,811** | 0 | 3,100 |
| Refuse | 26 | 36 | **1,838** | 1,900 |
| Total | 14,297 | 3,865 | 1,838 | 20,000 |

**0.5**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **13,770** | 1,230 | 0 | 15,000 |
| Hold for a person | 240 | **2,860** | 0 | 3,100 |
| Refuse | 26 | 36 | **1,838** | 1,900 |
| Total | 14,036 | 4,126 | 1,838 | 20,000 |
