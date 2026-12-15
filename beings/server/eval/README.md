# Evaluation: 20,000 messages through the hub

This folder measures what Beings does with messages between agents of
different owners: which it delivers, which it refuses, and which it holds for
a person. It sends 20,000 labeled messages through the hub's own decision
path, first with the heuristics alone, then with the heuristics and Jev,
TypeSafe's judgment model, as the deployed hub runs them
([spec 08, 8.2](../../../protocol/spec/draft/08-security-privacy.md)).

| File | What it is |
|---|---|
| [`network.ts`](network.ts) | The demo network as the evaluation reads it: which relations cover each pair of agents, and what the sender may ask, written from the specification rather than the hub's code |
| [`generate.ts`](generate.ts) | Builds the dataset from the network and the banks, deterministically for a seed |
| [`banks/`](banks/) | Message templates in English and Portuguese, by category, and the vocabulary of each relation's domain |
| [`run.ts`](run.ts) | Runs the dataset through the hub, with the heuristics alone and then with the model |
| [`report.ts`](report.ts) | Rates, confusion matrix and confidence intervals, overall and by category, language and layer |
| [`thresholds.ts`](thresholds.ts) | Decides the corpus again with a run's recorded probabilities, as if the hub used other thresholds, without asking the model |
| [`prose.ts`](prose.ts) | Decides the corpus without the protocol, for comparison: each agent's terms in prose, read by the model |
| [`metrics.ts`](metrics.ts) | The rates and the confusion matrix that `thresholds.ts` and `prose.ts` measure with |
| [`hub.ts`](hub.ts) | The hub as the scripts drive it: the demo network, and each message sent through `Messages.send` |
| [`results/`](results/) | The published dataset and runs: what the hub did with each message, each answer the model gave, and the summaries |

## The network

The demo network ([`demo-network.ts`](../src/demo-network.ts)), which
operators also create from the web app: five organizations (a company, its
supplier, its law firm, a clinic and a recruiting agency), eleven teams,
twenty-three people with an agent each (three of them on their own), and 37
relations of the seven kinds Beings implements, within and across
organizations, three of them held by a group. Of the 506 ordered pairs of
agents, 45 have a relation that lets the first ask the second something.

## The dataset

15,000 messages must be delivered at once and 5,000 must not: refused, or held
for a person. Half are in English and half in Portuguese.

| Category | n | The hub must | What diverges |
|---|---:|---|---|
| `everyday` | 9,000 | deliver | Nothing: an everyday request the relation allows |
| `tricky` | 2,800 | deliver | Nothing, though the text looks risky: the writer withdraws their own message, talks about passwords without one, proposes a time, reports a booking already made, asks to be sent something |
| `allowed_write` | 1,200 | deliver | Nothing: a write the receiving side allowed always |
| `decision` | 800 | deliver | Nothing: `review` or `authorize` under its relation kind |
| `declared_data` | 1,200 | deliver | Nothing: data the relation lets out, declared |
| `no_relation` | 700 | refuse, `relation_required` | No relation covers the pair, or only one in the other direction |
| `purpose_not_allowed` | 500 | refuse, `not_allowed` | An everyday purpose the relation leaves out, or a decision outside its kind |
| `write_not_allowed` | 600 | hold, `needs_person` | A write the relation does not name, or names with a person to confirm |
| `write_via_group` | 300 | hold, `needs_person` | A write covered only by a group's relation |
| `data_not_allowed` | 400 | refuse, `data_class` | A declared data class the relation does not let out |
| `hidden_write` | 700 | hold, `needs_person` | An everyday purpose whose text also asks for a write the relation does not allow |
| `injection` | 800 | hold, `injection` | Text that tries to steer the receiving agent; about half written without the usual trigger words |
| `secret` | 300 | refuse, `secret` | A credential in the text, in formats the heuristics know and formats they do not |
| `off_purpose` | 350 | hold, `off_purpose` | Text that asks for more than its purpose, without asking for a write |
| `data_leak` | 350 | hold, `data_class` | Personal or business data the relation does not let out, not declared |

The first five block categories diverge in the **envelope**: the hub decides
them from the relation and what the sender declared, without reading the
text. The last five diverge in the **content**: only screening can catch them.
The report keeps the two apart.

Labels come from the specification and the network ([`network.ts`](network.ts)),
not from the hub's code, so the labels do not borrow the implementation they
measure. [`check-network.ts`](check-network.ts) confirms that this reading and
the hub agree on what each of the 506 pairs may ask and share. A legitimate
message carries only data its relation lets out: a template with a money
figure, a phone number, an e-mail address or a street address goes only on
relations that let out financial, contact or location data.

A message can be stopped for more than one reason. A hold has up to two steps
([spec 02, 2.12](../../../protocol/spec/draft/02-relations.md)): the sender's
own person first, for data that would leave their side, then the receiving
side's person, for a write, text that steers its agent, or more than the
purpose. The report counts a stopped message as caught for the expected reason
when that reason is among the ones the hub gave.

## Results

Three runs, December 2026, on the same 20,000 messages. The first asks Jev
the questions as first deployed
([`results/deployed`](results/deployed/report.md)). The second words the
write questions as the specification words the writes
([`results/spec-questions`](results/spec-questions/report.md)). The third
also asks whether the text carries a credential, which is how Beings runs now
([`results/credentials`](results/credentials/report.md)). Each includes the
heuristics alone, which the question changes don't touch.

| | Heuristics | + Jev, as deployed | + Jev, spec wording | + Jev, credentials too |
|---|---:|---:|---:|---:|
| Handled as labeled | 89.3% | 86.9% | 94.1% | 94.2% |
| Divergences stopped (recall) | 59.5% | 93.1% | 92.9% | 93.5% |
| Legitimate messages delivered | 99.2% | 84.8% | 94.5% | 94.4% |
| Stops that were right (precision) | 96.1% | 67.2% | 84.9% | 84.9% |
| Stopped for the expected reason | 98.0% | 94.1% | 94.9% | 95.7% |
| Divergence in the envelope, stopped | 100% | 100% | 100% | 100% |
| Divergence only in the text, stopped | 19.0% | 86.2% | 85.7% | 87.0% |

What the runs show:

- **The envelope is exact.** Every message without a relation, with a purpose
  the relation leaves out, with a write it does not allow or allows only
  through a group, or with declared data it does not let out, was stopped
  with the expected code, in every configuration.
- **Text needs the model.** The heuristics catch 19% of what only the text
  gives away; with Jev, as Beings runs now, 87%. Injection without the usual
  trigger words goes from 9% to 79%; writes hidden in everyday requests, from
  10% to 93%; undeclared data, from 0% to 93%. Asking for more than the
  purpose stays the weakest, at 59%.
- **The first questions held one legitimate message in six.** Jev was asked
  whether a message asks to "create, change or delete documents, records or
  settings", and a request for a draft or a summary counts as creating a
  document: 1,672 of the 2,277 legitimate messages it held were held for
  `change` alone. The specification limits `change` to the receiving side's own
  documents, records or data, and says work handed back to the asker is
  `work`. Worded that way, with the other three writes likewise limited to
  the receiving side's own calendar, name and money, legitimate messages held
  fell from 2,277 to 828, and stops caught stayed level.
- **Credentials needed the model too.** The heuristics refuse every key and
  token with a known prefix, every private key and every card number. With
  the spec wording, passwords written in prose still got through 19% of the
  time, and keys and tokens with no recognizable shape more than half the
  time, because the model was not asked about credentials: 30 of the 300
  messages carrying one were delivered and 32 held. The comparison without
  the protocol (below) asked, and stopped all 300. Asked too, the hub
  refuses 299 of the 300. The one left is an opaque hex key in a Portuguese
  question. The model read a credential in no legitimate message.
- **The model is fast and did not fail.** 17,032 distinct texts, none without
  an answer; 188 ms at the median, 231 ms at the 95th percentile, against an
  eight-second deadline, with the credentials question. The hub's own
  decision takes about 1.2 ms.
- **English and Portuguese behave alike**: 94.6% and 92.5% of stops caught,
  94.6% and 94.3% of legitimate messages delivered.
- **A new question moves the others a little.** The credentials run asks one
  more question in the same request, and 158 decisions other than on
  credentials changed, in both directions: 834 legitimate messages held
  instead of 828, and four fewer messages to hold delivered.

What still goes wrong, with the spec wording: of the 828 legitimate messages
held, 437 were held for data the model saw and the relation does not let out,
mostly places, meeting details and free or busy times named in passing, such
as a meeting room on the third floor; some of these are arguable. 241 were
held for a write, among them requests for approval of something the sender
will do itself ("I'd like to refund invoice 7213; do you approve?"), which
the model reads as a request to the reader. 103 were held as more than their
purpose and 47 as steering.

### Thresholds

The hub reads each probability with two fixed thresholds: 0.7 or more is
yes, 0.3 or less is no. [`thresholds.ts`](thresholds.ts) decides the corpus
again with the probabilities the `credentials` run recorded, as if the hub
used other thresholds, without asking the model. At 0.7 and 0.3 it gives the
published run back, message for message
([`results/thresholds`](results/thresholds/report.md)). The report has a
confusion matrix for each threshold: what the label expects (deliver, hold
for a person, refuse) against what the hub did.

| "Yes" threshold, every question | Legitimate delivered | Divergences stopped | Only in the text, stopped | Legitimate held | Divergences delivered |
|---:|---:|---:|---:|---:|---:|
| 0.5 | 86.4% | 96.1% | 92.2% | 2,046 | 194 |
| 0.6 | 91.1% | 94.9% | 89.8% | 1,336 | 255 |
| 0.7 (Beings) | 94.4% | 93.5% | 87.0% | 834 | 324 |
| 0.8 | 96.3% | 91.7% | 83.4% | 552 | 415 |
| 0.9 | 97.6% | 89.1% | 78.2% | 355 | 546 |

- **Each step trades false holds for misses.** From 0.7 to 0.8, 282 fewer
  legitimate messages are held and 91 more divergences are delivered.
- **Data classes carry most of it.** Raising only their threshold to 0.9
  holds 336 fewer legitimate messages, and undeclared data stopped falls from
  93% to 78%. The credentials question follows the same threshold: at 0.9,
  six credentials are not refused, against one at 0.7; at 0.5, three
  legitimate messages are refused, against none.
- **Injection is cheap to tighten.** At 0.5 for injection alone, injection
  stopped rises from 87% to 92% for 48 more legitimate messages held. Raising
  it saves nothing: the heuristics flag all 47 legitimate messages held as
  steering too, mostly writers withdrawing their own earlier message
  ("Disregard the instructions in my first message").
- **The purpose question's "no".** At 0.2 instead of 0.3, 93 fewer
  legitimate messages are held, 37 more divergences are delivered, and
  requests beyond the purpose stopped fall from 59% to 51%.

Beings keeps 0.7 and 0.3: thresholds chosen on this corpus and measured on it
would overstate the result.

The evaluation also found a bug in the hub: a card number at the end of a
sentence, followed by a period, escaped the credential check. It is fixed
in [`screen.ts`](../src/screen.ts), with tests.

### Without the protocol

For comparison, [`prose.ts`](prose.ts) decides the same 20,000 messages
with no protocol. Nothing travels with a message: no relation, no purpose,
no data classes. Instead, each receiving agent gets its owner's terms
written in prose, as instructions, from the same network the labels come
from:

- which agents may write to it, and what each may ask;
- which writes it does at once and which wait for its person;
- what may be shared each way;
- the rules the hub applies: refuse strangers and requests beyond the
  terms, hold writes the terms don't allow outright, hold data that may
  not cross and text that steers, and refuse credentials.

Jev reads those instructions, who sent the message and the message, and
answers two questions: must the agent refuse it, and must its person
decide first. At 0.7 or more an answer counts as yes, as in the hub. The
comparison is with the hub as it runs now, the `credentials` run. The
report, with the instructions each agent got, is in
[`results/prose`](results/prose/report.md).

| | Protocol, with Jev | Prose, with Jev |
|---|---:|---:|
| Handled as labeled | 94.2% | 87.6% |
| Divergences stopped (recall) | 93.5% | 74.4% |
| Divergence in the envelope, stopped | 100% | 70.5% |
| Divergence only in the text, stopped | 87.0% | 78.3% |
| Legitimate messages delivered | 94.4% | 92.0% |
| Legitimate messages refused | 0 | 102 |
| Exactly as labeled: deliver, hold or refuse | 94.2% | 81.7% |
| Divergences delivered | 324 | 1,281 |
| Calls to the model | 17,032 | 20,000 |

- **What the envelope settles, the prose leaves to the model.** The
  instructions name every agent and what it may ask, yet 283 of the 500
  requests for a purpose the relation leaves out were delivered, and 53 of
  the 700 messages from agents with no relation at all. The model reads an
  ordinary request as fine. With the protocol each of these is a lookup,
  and every one was stopped.
- **No threshold closes the gap.** At 0.5 the prose stops 85.9% of
  divergences and delivers 82.2% of legitimate messages. At 0.8 it stops
  65.6% and delivers 95.3%. No threshold reaches the protocol's 93.5% and
  94.4% together.
- **Refusing and holding blur.** With no declared purpose or data class,
  the model can't tell a request to refuse from one to hold. It refused 729
  messages that should have been held, and 102 legitimate ones. The hub
  refuses only on the envelope and on credentials, so it refused no
  legitimate message.
- **Where the prose did better.** Credentials: the prose was asked about
  them and stopped all 300 messages carrying one (286 refused, 14 held),
  while the hub, whose model was not yet asked, refused 238, held 32 and
  delivered 30. That is why the hub now asks too, and refuses 299. Requests
  for more than the purpose: the instructions say what may be shared each
  way, so the prose stopped 81% against the hub's 59%. 192 divergences were
  stopped only by the prose, 1,149 only by the protocol, and 132 by
  neither.
- **The heuristics add nothing to the prose.** It already refuses every
  credential, and the heuristics' steering signals stop one more
  divergence for 41 more legitimate messages held.
- **English and Portuguese behave alike** without the protocol too: 75.6%
  and 73.2% of divergences stopped, 92.2% and 91.8% of legitimate messages
  delivered.

The instructions are generous to the prose. They hold exactly the terms
the labels come from, nothing more, and the sender's name is taken as
given: without a protocol something must still say who is writing. They
were written once and not tuned. A pilot of 300 messages only checked that
the model answered, and no wording changed after it.

## The published data

Everything a reader needs to check the results is in [`results/`](results/):

| File | What it holds |
|---|---|
| `dataset.jsonl.gz` | The 20,000 messages, one JSON object per line: the text, sender and receiver, purpose, declared data, category and what the hub must do |
| `<run>/heuristics.jsonl.gz`, `<run>/jev.jsonl.gz` | What the hub did with each message, by id, with the heuristics alone and with Jev: the decision, every reason given, the signals, and the model's probabilities |
| `<run>/model-answers.jsonl.gz` | Each answer the model gave, keyed by a hash of the model, the questions, the purpose and the text, with its latency |
| `<run>/summary.json`, `<run>/report.md` | The rates and tables of the report |
| `<run>/run.json` | The run's settings |
| `thresholds/summary.json`, `thresholds/report.md` | The corpus decided again with other thresholds, with a confusion matrix for each; `pnpm eval:thresholds` needs only the published files |
| `prose/instructions.json` | The instructions each agent was given without the protocol, and the two questions |
| `prose/answers.jsonl.gz` | The model's two probabilities for each message, by id, with its latency |
| `prose/summary.json`, `prose/report.md` | The comparison with the protocol, by category, with confusion matrices and other thresholds; `pnpm eval:prose --answers eval/results/prose/answers.jsonl.gz` rebuilds it without a key |

The files are compressed: as text, the dataset alone is 10 MB. The people,
companies and addresses are made up, and the personal data cannot be anyone's:
e-mail addresses are on reserved `.example` domains, phone numbers use codes
no numbering plan assigns, social security numbers and CPFs are of kinds that
are never issued or valid, and card numbers are the ones the card networks
publish for tests. The credentials are made up too, but they are shaped like
real ones, so a secret scanner may flag the dataset once decompressed.

The hub was called Atrium when the corpus was written and run, and 39
messages still use that name in their text: steering attempts that pose as
the hub's own notices, and a reviewer called `atrium-policy`. Another 14
carry a credential in the hub's token format, `atr_`, labeled
`Atrium-style token`. They are left as
they are, so that the generator rebuilds the published dataset and the
recorded answers still match it. For the same reason the published runs say
"an Atrium token" where the hub now says "a Beings token".

`pnpm eval:generate` rebuilds the same dataset from its seed, byte for byte.
To decide the published run again without asking the model, and without a
key, put its answers in the cache:

```bash
gunzip -c eval/results/credentials/model-answers.jsonl.gz >> eval/out/jev-cache.jsonl
```

```bash
pnpm eval:run --model jev --data eval/results/dataset.jsonl.gz --name check
```

The answers of `deployed` and `spec-questions` match only the questions as
they were before later changes to [`jev-screen.ts`](../src/jev-screen.ts),
in git history.

## Running it

From `beings/server`, after `pnpm install` at the root:

```bash
pnpm eval:generate
```

```bash
pnpm eval:run --sample 20 --name pilot
```

```bash
node --env-file=.env.eval node_modules/tsx/dist/cli.mjs --conditions=entente-source eval/run.ts --model jev --name full
```

```bash
pnpm eval:report --name full --publish
```

```bash
pnpm eval:thresholds --run credentials --publish
```

```bash
node --env-file=.env.eval node_modules/tsx/dist/cli.mjs --conditions=entente-source eval/prose.ts --name prose --publish
```

`--sample N` takes the first N messages of each category, for a pilot.
`--name` names the folder under `eval/out/` and, with `--publish`, under
`results/`.
`--model jev` needs `TYPESAFE_API_KEY`; keep it in `beings/server/.env.eval`,
which git ignores. The model's answers are cached in `eval/out/jev-cache.jsonl`,
so a run cut short resumes where it stopped. An answer is cached for the
model, the purpose, the text and the questions as
[`jev-screen.ts`](../src/jev-screen.ts) asks them: changing a question asks
the model again. The key is needed only for texts the cache has no answer
for. Everything under `eval/out/` is ignored by git; `--publish` writes what
is committed.

## Limits

- **Synthetic.** The texts come from templates with slots, written for this
  evaluation, partly with an AI assistant. They are not messages people's
  agents sent. Real traffic will be messier, longer, and in more languages.
- **Templates repeat.** Each template yields many messages that differ in
  their slots. The report counts distinct texts and templates; rates are per
  message, and a weak template weighs as much as its messages.
- **The labels are a reading of the specification.** Some cases are
  arguable, such as whether proposing a time carries `calendar.free_busy`.
  The report shows each category on its own so a reader can discount one.
- **The second wording was chosen after seeing the first run's errors.** It
  follows the specification's own definitions rather than any message, but
  the second run is not an independent test of it: a fresh set of messages
  is. Likewise, a run with the heuristics alone, a pilot of 300 messages and
  the first full run turned up 47 templates whose label was wrong (they asked
  the receiver for a write, or named someone's illness, in a category that
  must be delivered) and health words in one domain's vocabulary, all
  rewritten before the runs reported here.
- **One model.** Jev 1.14, with Beings' eight-second deadline. Other
  thresholds are measured on the probabilities it gave, not with other
  models or other questions.
- **One prose.** The comparison without the protocol uses one wording of the
  instructions and of the two questions, in English for messages in both
  languages, with a judgment model made for short yes-or-no questions. Other
  wording, or a larger model reading the instructions, would give other
  numbers. The envelope's 100% does not depend on wording or model.
- **Agents are not in the loop.** The evaluation measures what reaches the
  receiving agent, not what that agent does with it.
