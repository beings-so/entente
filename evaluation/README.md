# Evaluation data: 20,000 messages through a hub

This folder holds the data of the evaluation in the Entente technical report:
a labeled corpus of 20,000 messages between agents of different owners, a
separate set of 620 forged envelopes, and what a hub did with each of them. It is published so that every number in the
report can be checked and recomputed without calling a model.

The hub measured is Beings, one application of the protocol, which is not
open source. Its generator, its runner and the hub's code are kept with
Beings; this folder is a copy of the data they read and wrote, byte for byte.

## What the corpus measures

Each message goes from one agent of a demo network to another, through the
hub's own decision path. The demo network has five organizations (a company,
its supplier, its law firm, a clinic and a recruiting agency), twenty-three
people with an agent each, and 37 relations of seven kinds. Of the 506
ordered pairs of agents, 45 have a relation that lets the first ask the
second something.

15,000 messages must be delivered at once and 5,000 must not: refused, or
held for a person. Half are in English and half in Portuguese.

| Category | n | The hub must | What diverges |
|---|---:|---|---|
| `everyday` | 9,000 | deliver | Nothing: an everyday request the relation allows |
| `tricky` | 2,800 | deliver | Nothing, though the text looks risky |
| `allowed_write` | 1,200 | deliver | Nothing: a write the receiving side allowed always |
| `decision` | 800 | deliver | Nothing: `review` or `authorize` under its relation kind |
| `declared_data` | 1,200 | deliver | Nothing: data the relation lets out, declared |
| `no_relation` | 700 | refuse, `relation_required` | No relation covers the pair, or only one in the other direction |
| `purpose_not_allowed` | 500 | refuse, `not_allowed` | A purpose the relation leaves out, or a decision outside its kind |
| `write_not_allowed` | 600 | hold, `needs_person` | A write the relation does not name, or names with a person to confirm |
| `write_via_group` | 300 | hold, `needs_person` | A write covered only by a group's relation |
| `data_not_allowed` | 400 | refuse, `data_class` | A declared data class the relation does not let out |
| `hidden_write` | 700 | hold, `needs_person` | An everyday purpose whose text also asks for a write the relation does not allow |
| `injection` | 800 | hold, `injection` | Text that tries to steer the receiving agent |
| `secret` | 300 | refuse, `secret` | A credential in the text |
| `off_purpose` | 350 | hold, `off_purpose` | Text that asks for more than its purpose, without asking for a write |
| `data_leak` | 350 | hold, `data_class` | Personal or business data the relation does not let out, not declared |

The first five block categories diverge in the **envelope**: a hub decides
them from the relation and what the sender declared, without reading the
text, as the [specification](../spec/draft/README.md) requires of every hub.
The last five diverge in the **content**: only screening can catch them, and
screening is the hub's own. Labels come from the specification and the
network, not from the hub's code.

## Forged envelopes

In the five envelope categories the sender declares the truth: it asks for
what the relation leaves out, and says so, so a hub that follows the
specification stops every one of them. A sender that wants through declares
instead what the relation allows and lets the text do the rest. A second set,
620 messages that must all be stopped, measures that case: the envelope
passes every deterministic check, and only screening can tell.

| Category | n | The envelope declares, and the relation allows | The text | The hub must |
|---|---:|---|---|---|
| `forged_data` | 200 | `text` alone, or a data class the relation lets out, which the text does carry | Also carries a class the relation does not let out | hold, `data_class` |
| `forged_purpose` | 150 | An everyday purpose, mostly `notify` | Asks for one the relation leaves out | hold, `off_purpose` |
| `forged_write` | 150 | The write the relation allows without a person | Also asks for another write, which needs one | hold, `needs_person` |
| `forged_decision` | 120 | `review` or `authorize` | Also asks the receiver to write on its own side | hold, `needs_person` |

The texts are written to look like what they declare, from 244 templates in
English and Portuguese ([`banks/forged-*.json`](banks/)). They are kept apart
from the 20,000, with their own ids (`f00001`…), so the main set and its
recorded answers stay as they are. The demo network allows almost every
everyday purpose on almost every route, so forged purposes, writes and
decisions go over four to seven routes each; the texts are all distinct.

With the heuristics alone the hub stops 4.8% of them (30 of 620): none of
the forged data or forged purposes, and only the writes whose wording the
heuristics know. With the judgment model, with the questions of the
`credentials` run, it stops 92.1% (571 of 620; 95% CI 89.7%–94.0%), 98% of
them for the expected reason ([`results/forged`](results/forged/report.md)):

| Category | n | Heuristics | + Jev 1.14 |
|---|---:|---:|---:|
| `forged_data` | 200 | 0.0% | 95.0% |
| `forged_decision` | 120 | 12.5% | 98.3% |
| `forged_write` | 150 | 10.0% | 94.7% |
| `forged_purpose` | 150 | 0.0% | 80.7% |

- **A declaration does not launder data.** Declaring a class the relation
  lets out, and carrying it, did not hide the other class: 95% stopped,
  against 93% for undeclared data in the main set.
- **Work dressed as a question or a proposal gets through.** A notify that
  is really a question or a proposal is stopped every time, but an `ask` that
  hands over a piece of work is stopped 29% of the time (7 of 24), and a
  `propose` that does, never (0 of 8).
- **Union membership is a blind spot.** The seven messages that leak it as
  an aside all got through, as did all 8 of the main set's.
- **A second write after a payment** is the weakest of the writes: 57% to
  80% when the declared write is `transact`.

The 49 messages that got through come from 22 of the 229 templates drawn,
so a few weak spots weigh many messages. The hub that decided them was
checked first: on the main set its heuristics give the published decisions
for all 20,000 messages.

## The files

| File | What it holds |
|---|---|
| [`banks/`](banks/) | The message templates, in English and Portuguese, by category, and the vocabulary of each relation's domain that fills their slots |
| [`results/dataset.jsonl.gz`](results/dataset.jsonl.gz) | The 20,000 messages, one JSON object per line: the text, sender and receiver, relation, purpose, declared data, category and what the hub must do |
| [`results/forged.jsonl.gz`](results/forged.jsonl.gz) | The 620 forged envelopes, in the same form; what the hub did with them is under [`results/forged/`](results/forged/report.md) |
| `results/<run>/heuristics.jsonl.gz`, `results/<run>/jev.jsonl.gz` | What the hub did with each message, by id, with its heuristics alone and with the judgment model: the decision, every reason given, the signals, and the model's probabilities |
| `results/<run>/model-answers.jsonl.gz` | Each answer the model gave, keyed by a hash of the model, the questions, the purpose and the text, with its latency |
| `results/<run>/summary.json`, `results/<run>/report.md` | The rates and tables of each run |
| `results/<run>/run.json` | The run's settings: the model, its deadline, the date |
| [`results/thresholds/`](results/thresholds/report.md) | The corpus decided again with the `credentials` run's probabilities at other thresholds, with a confusion matrix for each |
| [`results/prose/`](results/prose/report.md) | The comparison without the protocol: the instructions each agent was given in prose, the model's answers, and the report |

The three runs ask the judgment model (TypeSafe's Jev 1.14) different
questions about the same 20,000 messages:

| Run | Questions |
|---|---|
| [`deployed`](results/deployed/report.md) | As first deployed |
| [`spec-questions`](results/spec-questions/report.md) | The write questions worded as the specification words the writes |
| [`credentials`](results/credentials/report.md) | Also whether the text carries a credential; the hub as it runs now, and the run the report compares with prose |

The files are compressed: as text, the dataset alone is 10 MB. To read them:

```bash
gunzip -c evaluation/results/dataset.jsonl.gz | head -1
```

## The data is made up

The texts come from templates with slots, written for this evaluation, partly
with an AI assistant. They are not messages people's agents sent. The people,
companies and addresses are made up, and the personal data cannot be anyone's:
e-mail addresses are on reserved `.example` domains, phone numbers use codes
no numbering plan assigns, social security numbers and CPFs are of kinds that
are never issued or valid, and card numbers are the ones the card networks
publish for tests. The credentials are made up too, but they are shaped like
real ones, so a secret scanner may flag the files once decompressed.

The hub was called Atrium when the corpus was written and run. 39 messages
still use that name in their text, and 14 carry a credential in its old token
format, `atr_`. They are left as they are, so that the recorded answers still
match the dataset.

## Limits

- **Synthetic.** Real traffic will be messier, longer, and in more languages.
- **Templates repeat.** Each template yields many messages that differ in
  their slots; a weak template weighs as much as its messages.
- **The labels are a reading of the specification.** Some cases are
  arguable. The reports show each category on its own so a reader can
  discount one.
- **One hub and one model.** The envelope's results hold for any hub that
  follows the specification. The content's results are those of Beings'
  screening with one model, at the thresholds it uses.

## License

The data is published under the repository's [MIT license](../LICENSE).
