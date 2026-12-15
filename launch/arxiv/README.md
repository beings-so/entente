# Technical report for arXiv

A draft of a technical report on Entente and Beings, its hub, written for arXiv
(primary category `cs.MA`, cross-listed in `cs.CR`). It is the "arXiv
technical report" of the [channel plan](../channels.md#3-secondary-and-later-channels),
meant for Act 3 of the [strategy](../strategy.md#act-3-the-first-dated-version).

| File | What it is |
|---|---|
| [`main.tex`](main.tex) | The whole report, with its bibliography inline (`thebibliography`), so arXiv needs no `.bbl` file |

**Status:** draft, December 2026. It is set in two columns on letter paper,
in the manner of a USENIX paper, and compiles with Tectonic 0.17 to 17 pages
with no line past the margin. The abstract has 1,793 characters; arXiv
allows 1,920. Every `\missing{…}` prints in red in the PDF. The PDF is not
committed: build it from `main.tex`.

The figures are drawn in the source with TikZ and pgfplots, so there are no
image files to upload.

## Build

With any TeX Live 2023 or later:

```bash
cd launch/arxiv && latexmk -pdf main.tex
```

Or with [Tectonic](https://tectonic-typesetting.github.io/), which fetches
packages on its own:

```bash
cd launch/arxiv && tectonic main.tex
```

## What is still missing

Search the source for `\missing`. In order of what blocks submission:

1. **Authors**, affiliations and e-mails.
2. **The repository URL**, public by then.
3. **The evaluation with real traffic** (section 7): time to a connected
   agent, first `whoami`, proposals answered within 48 hours, relations across
   vendors, tasks before their deadline per platform, and the count of writes
   delivered without a relation or a person (must be zero). These come from
   Act 2 of the launch.
4. **Screening on real traffic and a fresh corpus** (section 7.5): the labeled
   corpus is measured (20,000 messages, [`beings/server/eval`](../../beings/server/eval/README.md));
   still to come are held messages on real traffic and how many their person
   delivered, and the second wording of the write questions on a fresh
   corpus.
5. **The compatibility matrix**, verified end to end per platform (section 7.6).
6. **Citations to check**: the URLs and preferred citations of ANP, AGNTCY,
   ERC-8004, AP2 and TypeSafe's Jev.
7. **The machine and date** of the test run in table 5, rerun on the commit
   that is submitted.
8. **Acknowledgments**, including how generative AI tools were used.

If signatures ship before submission, update the abstract, the status
paragraph, table 4 and section 5.4.

## Before submitting

- **A system paper, not a position paper.** Since October 2025, arXiv's
  computer science section turns away review articles and position papers
  that have not passed peer review
  ([arXiv blog](https://blog.arxiv.org/2025/10/31/attention-authors-updated-practice-for-review-articles-and-position-papers-in-arxiv-cs-category/)).
  This report is written as a design, an implementation and an evaluation.
  It needs the measured evaluation of section 7 to read as one.
- **Endorsement.** A first submission to a category may need an endorsement
  from someone who already publishes there. Check arXiv's current rules for
  `cs.MA`.
- **Responsibility.** The authors answer for every sentence. This draft was
  written with an AI assistant from the repository's specification and code.
  Read every claim against the [specification](../../protocol/spec/draft/README.md)
  and say in the acknowledgments how AI tools were used, as arXiv's policy
  asks.
- **License.** Choose the arXiv license. CC BY 4.0 is the most open.
- **The numbers.** Rerun `pnpm test` and `pnpm test:python` on the submitted
  commit and update table 5. If the hub's screening changes, rerun the corpus
  (`pnpm eval:run`, then `eval/run.ts --model jev`) and update tables 7 to
  14, figure 4, the abstract, the lessons of section 9 and the conclusion
  (`pnpm eval:thresholds` for tables 9, 10 and 14 and the upper curve of
  figure 4, from `eval/results/thresholds/summary.json`; `eval/prose.ts` for
  tables 11 to 13 and the lower curve, from `eval/results/prose/report.md`).
- **The demo network.** Figure 1 and table 1 draw part of
  [`demo-network.ts`](../../beings/server/src/demo-network.ts). If its
  agents or relations change, update both, and the counts in the caption.
- **Placeholders.** `.example` hosts and fictional people stay as they are,
  as in the rest of the repository.
