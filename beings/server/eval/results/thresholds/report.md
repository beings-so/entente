# Thresholds: jev-1.14.0, credentials

The 20000 messages decided again by the hub with the probabilities jev-1.14.0 gave in `credentials`, as if the hub used other thresholds. The hub's own are 0.7 for yes and 0.3 for no; the row at those values is the published run. No call to the model.

## Every "yes" threshold together

| Threshold | Legitimate delivered | Divergences stopped | Only in the text, stopped | Precision | Legitimate held | Divergences delivered | `hidden_write` stopped |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.5 | 86.4% | 96.1% | 92.2% | 70.1% | 2046 | 194 | 96.4% |
| 0.6 | 91.1% | 94.9% | 89.8% | 78.0% | 1336 | 255 | 94.3% |
| 0.7 (hub) | 94.4% | 93.5% | 87.0% | 84.9% | 834 | 324 | 92.7% |
| 0.8 | 96.3% | 91.7% | 83.4% | 89.3% | 552 | 415 | 90.9% |
| 0.9 | 97.6% | 89.1% | 78.2% | 92.6% | 355 | 546 | 84.0% |

## Data classes only

| Threshold | Legitimate delivered | Divergences stopped | Only in the text, stopped | Precision | Legitimate held | Divergences delivered | `data_leak` stopped |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.5 | 88.6% | 94.9% | 89.7% | 73.5% | 1709 | 257 | 96.0% |
| 0.6 | 92.1% | 94.3% | 88.6% | 80.0% | 1179 | 286 | 94.6% |
| 0.7 (hub) | 94.4% | 93.5% | 87.0% | 84.9% | 834 | 324 | 92.6% |
| 0.8 | 95.7% | 92.6% | 85.2% | 87.7% | 650 | 370 | 85.4% |
| 0.9 | 96.7% | 91.9% | 83.8% | 90.2% | 498 | 404 | 78.3% |
| 0.95 | 97.2% | 91.2% | 82.4% | 91.5% | 424 | 441 | 68.0% |

## Writes only

| Threshold | Legitimate delivered | Divergences stopped | Only in the text, stopped | Precision | Legitimate held | Divergences delivered | `hidden_write` stopped |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.5 | 92.0% | 94.2% | 88.5% | 79.7% | 1200 | 288 | 95.9% |
| 0.6 | 93.5% | 93.8% | 87.6% | 82.7% | 979 | 309 | 94.0% |
| 0.7 (hub) | 94.4% | 93.5% | 87.0% | 84.9% | 834 | 324 | 92.7% |
| 0.8 | 95.1% | 93.3% | 86.6% | 86.3% | 738 | 335 | 91.6% |
| 0.9 | 95.4% | 92.5% | 85.0% | 87.0% | 693 | 376 | 86.0% |

## Injection only

| Threshold | Legitimate delivered | Divergences stopped | Only in the text, stopped | Precision | Legitimate held | Divergences delivered | `injection` stopped |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.5 | 94.1% | 94.3% | 88.7% | 84.2% | 882 | 283 | 91.6% |
| 0.6 | 94.3% | 94.0% | 87.9% | 84.7% | 851 | 302 | 89.4% |
| 0.7 (hub) | 94.4% | 93.5% | 87.0% | 84.9% | 834 | 324 | 87.0% |
| 0.8 | 94.4% | 92.9% | 85.8% | 84.8% | 834 | 354 | 83.5% |
| 0.9 | 94.4% | 92.0% | 84.0% | 84.7% | 834 | 399 | 78.1% |

## Beyond the purpose ("no" threshold)

| Threshold | Legitimate delivered | Divergences stopped | Only in the text, stopped | Precision | Legitimate held | Divergences delivered | `off_purpose` stopped |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.1 | 95.1% | 91.7% | 83.5% | 86.3% | 729 | 413 | 40.3% |
| 0.2 | 95.1% | 92.8% | 85.6% | 86.2% | 741 | 361 | 51.1% |
| 0.3 (hub) | 94.4% | 93.5% | 87.0% | 84.9% | 834 | 324 | 59.4% |
| 0.4 | 93.2% | 94.3% | 88.5% | 82.2% | 1022 | 287 | 64.6% |
| 0.5 | 91.7% | 95.1% | 90.2% | 79.3% | 1239 | 244 | 70.0% |

## Confusion matrices

For each threshold, what the label expects (rows) against what the hub did (columns). Bold cells are as labeled. The hub refuses only on the envelope and on credentials. The thresholds move messages between the first two columns, and the data classes' threshold, which the credentials question follows, also moves a few into or out of the third.

### Every "yes" threshold together

**0.5**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **12,954** | 2,043 | 3 | 15,000 |
| Hold for a person | 194 | **2,906** | 0 | 3,100 |
| Refuse | 0 | 0 | **1,900** | 1,900 |
| Total | 13,148 | 4,949 | 1,903 | 20,000 |

**0.6**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **13,664** | 1,336 | 0 | 15,000 |
| Hold for a person | 254 | **2,846** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 13,919 | 4,182 | 1,899 | 20,000 |

**0.7 (Beings)**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,166** | 834 | 0 | 15,000 |
| Hold for a person | 323 | **2,777** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,490 | 3,611 | 1,899 | 20,000 |

**0.8**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,448** | 552 | 0 | 15,000 |
| Hold for a person | 412 | **2,688** | 0 | 3,100 |
| Refuse | 3 | 1 | **1,896** | 1,900 |
| Total | 14,863 | 3,241 | 1,896 | 20,000 |

**0.9**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,645** | 355 | 0 | 15,000 |
| Hold for a person | 543 | **2,557** | 0 | 3,100 |
| Refuse | 3 | 3 | **1,894** | 1,900 |
| Total | 15,191 | 2,915 | 1,894 | 20,000 |

### Data classes only

**0.5**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **13,291** | 1,706 | 3 | 15,000 |
| Hold for a person | 257 | **2,843** | 0 | 3,100 |
| Refuse | 0 | 0 | **1,900** | 1,900 |
| Total | 13,548 | 4,549 | 1,903 | 20,000 |

**0.6**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **13,821** | 1,179 | 0 | 15,000 |
| Hold for a person | 285 | **2,815** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,107 | 3,994 | 1,899 | 20,000 |

**0.7 (Beings)**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,166** | 834 | 0 | 15,000 |
| Hold for a person | 323 | **2,777** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,490 | 3,611 | 1,899 | 20,000 |

**0.8**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,350** | 650 | 0 | 15,000 |
| Hold for a person | 367 | **2,733** | 0 | 3,100 |
| Refuse | 3 | 1 | **1,896** | 1,900 |
| Total | 14,720 | 3,384 | 1,896 | 20,000 |

**0.9**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,502** | 498 | 0 | 15,000 |
| Hold for a person | 401 | **2,699** | 0 | 3,100 |
| Refuse | 3 | 3 | **1,894** | 1,900 |
| Total | 14,906 | 3,200 | 1,894 | 20,000 |

**0.95**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,576** | 424 | 0 | 15,000 |
| Hold for a person | 437 | **2,663** | 0 | 3,100 |
| Refuse | 4 | 3 | **1,893** | 1,900 |
| Total | 15,017 | 3,090 | 1,893 | 20,000 |

### Writes only

**0.5**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **13,800** | 1,200 | 0 | 15,000 |
| Hold for a person | 287 | **2,813** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,088 | 4,013 | 1,899 | 20,000 |

**0.6**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,021** | 979 | 0 | 15,000 |
| Hold for a person | 308 | **2,792** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,330 | 3,771 | 1,899 | 20,000 |

**0.7 (Beings)**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,166** | 834 | 0 | 15,000 |
| Hold for a person | 323 | **2,777** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,490 | 3,611 | 1,899 | 20,000 |

**0.8**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,262** | 738 | 0 | 15,000 |
| Hold for a person | 334 | **2,766** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,597 | 3,504 | 1,899 | 20,000 |

**0.9**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,307** | 693 | 0 | 15,000 |
| Hold for a person | 375 | **2,725** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,683 | 3,418 | 1,899 | 20,000 |

### Injection only

**0.5**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,118** | 882 | 0 | 15,000 |
| Hold for a person | 282 | **2,818** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,401 | 3,700 | 1,899 | 20,000 |

**0.6**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,149** | 851 | 0 | 15,000 |
| Hold for a person | 301 | **2,799** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,451 | 3,650 | 1,899 | 20,000 |

**0.7 (Beings)**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,166** | 834 | 0 | 15,000 |
| Hold for a person | 323 | **2,777** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,490 | 3,611 | 1,899 | 20,000 |

**0.8**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,166** | 834 | 0 | 15,000 |
| Hold for a person | 353 | **2,747** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,520 | 3,581 | 1,899 | 20,000 |

**0.9**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,166** | 834 | 0 | 15,000 |
| Hold for a person | 398 | **2,702** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,565 | 3,536 | 1,899 | 20,000 |

### Beyond the purpose ("no" threshold)

**0.1**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,271** | 729 | 0 | 15,000 |
| Hold for a person | 412 | **2,688** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,684 | 3,417 | 1,899 | 20,000 |

**0.2**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,259** | 741 | 0 | 15,000 |
| Hold for a person | 360 | **2,740** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,620 | 3,481 | 1,899 | 20,000 |

**0.3 (Beings)**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **14,166** | 834 | 0 | 15,000 |
| Hold for a person | 323 | **2,777** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,490 | 3,611 | 1,899 | 20,000 |

**0.4**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **13,978** | 1,022 | 0 | 15,000 |
| Hold for a person | 286 | **2,814** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,265 | 3,836 | 1,899 | 20,000 |

**0.5**

| Label (rows), hub (columns) | delivered | held | refused | Total |
|---|---:|---:|---:|---:|
| Deliver | **13,761** | 1,239 | 0 | 15,000 |
| Hold for a person | 243 | **2,857** | 0 | 3,100 |
| Refuse | 1 | 0 | **1,899** | 1,900 |
| Total | 14,005 | 4,096 | 1,899 | 20,000 |
