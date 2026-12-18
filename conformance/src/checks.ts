import { ENTENTE_VERSION, EntenteError, MODULES, type Module, type Tools } from '@entente/sdk';
import { Failure, Skip, must, mustValidate, refusal, waitFor, type Context } from './context.js';

/**
 * One requirement of the specification, checked through a hub's MCP binding.
 * `spec` points at the section it comes from, relative to spec/draft.
 */
export interface Check {
  id: string;
  title: string;
  spec: string;
  /** The module the check belongs to, when it is not `core`. Skipped when the hub declares modules without it. */
  module?: Module;
  run(ctx: Context): Promise<void>;
}

const unique = () => Math.random().toString(36).slice(2, 8);

/** send_message with fields the schema leaves out, as a sender that forges its envelope would send them. */
type ForgedInput = Tools['send_message']['input'] & Record<string, unknown>;
const forged = (input: ForgedInput) => input as Tools['send_message']['input'];

/** The id of the fixture relation between two agents, from the fixtures or from the first agent's list_relations. */
async function relationId(ctx: Context, key: 'a_talks_to_b', from: 'a', to: 'b'): Promise<string> {
  const known = ctx.fixtures.relations?.[key];
  if (known) return known;
  const { relations } = await (await ctx.agent(from)).listRelations();
  const found = relations.find((r) => r.with === ctx.id(to) && r.kind === 'talks_to');
  if (!found) throw new Failure(`list_relations does not show the talks_to relation between ${from} and ${to}.`);
  return found.relation;
}

/** Fails unless two refusals are the same answer: one about something the caller may not see, one about something that does not exist. */
function sameAnswer(hidden: EntenteError, missing: EntenteError, what: string) {
  must(hidden.reason === missing.reason && hidden.code === missing.code, `${what} (${hidden.reason}) differs from one that does not exist (${missing.reason}).`);
  must(hidden.message === missing.message, `${what} says something the refusal for one that does not exist does not.`);
}

/** A JSON-RPC request to an MCP endpoint, without an MCP client. */
async function rawMcp(url: string, token: string | undefined) {
  return fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'entente-conformance', version: '0.1.0' } },
    }),
  });
}

export const checks: Check[] = [
  {
    id: 'auth.token-required',
    title: 'The MCP endpoint refuses a request without a token',
    spec: '06-mcp-binding.md#authorization',
    async run({ fixtures }) {
      const res = await rawMcp(fixtures.agents.a.mcp_url, undefined);
      must(res.status === 401, `Expected 401 without a token, got ${res.status}.`);
    },
  },
  {
    id: 'auth.token-bound-to-agent',
    title: "An agent's token does not work on another agent's endpoint",
    spec: '06-mcp-binding.md#authorization',
    async run({ fixtures }) {
      const { a, b } = fixtures.agents;
      if (a.mcp_url === b.mcp_url) throw new Skip('The hub serves one shared endpoint, not one per agent.');
      const res = await rawMcp(b.mcp_url, a.token);
      must(res.status === 401 || res.status === 403, `Expected 401 or 403 for a's token on b's endpoint, got ${res.status}.`);
    },
  },
  {
    id: 'whoami.identity',
    title: 'whoami names the agent the token is bound to, and the version the hub speaks',
    spec: '06-mcp-binding.md#whoami',
    async run(ctx) {
      const me = await (await ctx.agent('a')).whoami();
      must(me.agent === ctx.id('a'), `whoami says ${me.agent}; the token belongs to ${ctx.id('a')}.`);
      const versions = me.entente_versions ?? [me.entente];
      must(versions.includes(me.entente), `entente_versions ${JSON.stringify(versions)} does not include entente ${me.entente}.`);
      const expected = ctx.fixtures.entente ?? ENTENTE_VERSION;
      must(versions.includes(expected), `The hub does not announce ${expected}: ${JSON.stringify(versions)}.`);
    },
  },
  {
    id: 'whoami.modules',
    title: 'whoami declares the modules the hub supports, core among them',
    spec: '12-extensions.md#124-modules',
    async run(ctx) {
      const modules = await ctx.modules();
      if (!modules) throw new Skip('The hub declares no modules, so it is known to support core only.');
      must(modules.includes('core'), `The modules ${JSON.stringify(modules)} do not include core.`);
      must(new Set(modules).size === modules.length, `The modules ${JSON.stringify(modules)} repeat.`);
      const unknown = modules.filter((m) => !(m in MODULES));
      must(!unknown.length, `The hub declares modules this version does not define: ${unknown.join(', ')}.`);
    },
  },
  {
    id: 'schema.unknown-input-ignored',
    title: 'A tool ignores input fields it does not know',
    spec: '10-versioning.md#104-compatibility',
    async run(ctx) {
      const client = await ctx.agent('a');
      try {
        await client.mcp.callTool({ name: 'whoami', arguments: { x_entente_conformance: unique() } }).then((r) => {
          must(!r.isError, 'whoami with an unknown field was refused.');
        });
      } catch (err) {
        if (err instanceof Failure) throw err;
        throw new Failure(`whoami with an unknown field failed: ${(err as Error).message}`);
      }
    },
  },
  {
    id: 'relation.required',
    title: 'A task without a relation is refused with RelationRequired',
    spec: '04-messages.md#410-errors',
    async run(ctx) {
      const b = await ctx.agent('b');
      const err = await refusal(() => b.sendMessage({ to: ctx.id('c'), text: `Hello (${unique()})`, purpose: 'ask' }), 'A task from b to c, who have no relation,');
      must(err.is('RelationRequired'), `Expected RelationRequired (-32060), got ${err.errorName ?? err.reason}.`);
      must(err.code === -32060, `RelationRequired carries code -32060, got ${err.code}.`);
    },
  },
  {
    id: 'purpose.not-allowed',
    title: 'A purpose the relation does not allow is refused with ActionNotAllowed',
    spec: '02-relations.md#211-purposes',
    async run(ctx) {
      // c informs a: c may notify a, and ask nothing.
      const c = await ctx.agent('c');
      const err = await refusal(() => c.sendMessage({ to: ctx.id('a'), text: `A question (${unique()})`, purpose: 'ask' }), 'An ask under informs');
      must(err.is('ActionNotAllowed'), `Expected ActionNotAllowed (-32063), got ${err.errorName ?? err.reason}.`);
    },
  },
  {
    id: 'data.class-not-allowed',
    title: 'Data the relation does not let out is refused with DataClassNotAllowed, both ways',
    spec: '04-messages.md#43-verify-should-i-serve-this',
    async run(ctx) {
      // a talks_to b with the default data terms: text, both ways.
      const a = await ctx.agent('a');
      const b = await ctx.agent('b');
      const err = await refusal(
        () => a.sendMessage({ to: ctx.id('b'), text: `The invoice total is in the note (${unique()}).`, purpose: 'ask', data_classes: ['text', 'financial'] }),
        'A request that declares financial under text-only terms',
      );
      must(err.is('DataClassNotAllowed'), `Expected DataClassNotAllowed (-32064), got ${err.errorName ?? err.reason}.`);
      const sent = await a.sendMessage({ to: ctx.id('b'), text: `Who should I talk to about invoices? (${unique()})`, purpose: 'ask', data_classes: ['text'] });
      const task = await waitFor(b, sent.task_id, 'task', "b's inbox");
      const back = await refusal(() => b.reply({ task_id: task.task_id, text: 'Call Ana on her mobile.', data_classes: ['text', 'contact'] }), 'An answer that declares contact under text-only terms');
      must(back.is('DataClassNotAllowed'), `Expected DataClassNotAllowed for the answer, got ${back.errorName ?? back.reason}.`);
      await b.reply({ task_id: task.task_id, text: 'Ask the finance team.', data_classes: ['text'] });
    },
  },
  {
    id: 'data.credentials-never',
    title: 'A message that declares credentials is refused',
    spec: '02-relations.md#data-classes',
    async run(ctx) {
      const a = await ctx.agent('a');
      const err = await refusal(() => a.sendMessage({ to: ctx.id('b'), text: `Here is what you asked for (${unique()}).`, purpose: 'ask', data_classes: ['credentials'] }), 'A request that declares credentials');
      must(err.is('DataClassNotAllowed'), `Expected DataClassNotAllowed (-32064), got ${err.errorName ?? err.reason}.`);
    },
  },
  {
    id: 'task.lifecycle',
    title: 'A task goes submitted, working on pickup, completed on reply; both sides see it',
    spec: '06-mcp-binding.md#65-task-states',
    async run(ctx) {
      const a = await ctx.agent('a');
      const b = await ctx.agent('b');
      const sent = await a.sendMessage({ to: ctx.id('b'), text: `What is on your desk this week? (${unique()})`, purpose: 'ask' });
      must(sent.state === 'submitted', `A new task starts submitted, not ${sent.state}.`);
      must(sent.purpose === 'ask', `The task's purpose is ask, not ${sent.purpose}.`);
      const task = await waitFor(b, sent.task_id, 'task', "b's inbox");
      must(task.purpose === 'ask', `The task item's purpose is ask, not ${task.purpose}.`);
      must(task.from === ctx.id('a'), `The task item comes from ${ctx.id('a')}, not ${task.from}.`);
      must(task.authorized.includes('ask'), `authorized ${JSON.stringify(task.authorized)} does not list ask.`);
      must(task.content.untrusted === true, 'The task content is not marked untrusted.');
      const picked = await a.getTask(sent.task_id);
      must(picked.state === 'working', `Reading a task moves it to working; it is ${picked.state}.`);
      await b.answer(task, 'Two reviews and a launch.');
      const answer = await waitFor(a, sent.task_id, 'answer', "a's inbox");
      must(answer.state === 'completed', `The answer item says ${answer.state}, not completed.`);
      must(answer.content.untrusted === true, 'The answer content is not marked untrusted.');
      const done = await a.getTask(sent.task_id);
      must(done.state === 'completed', `The task ends completed, not ${done.state}.`);
    },
  },
  {
    id: 'purpose.write-held',
    title: 'A write the relation does not name is held for the receiving side’s person',
    spec: '02-relations.md#212-asking-once',
    async run(ctx) {
      // a talks_to b with may_ask ["*"]: * never covers a write.
      const a = await ctx.agent('a');
      const sent = await a.sendMessage({ to: ctx.id('b'), text: `Book Friday 10:00 with Ana (${unique()})`, purpose: 'schedule' });
      must(sent.state === 'input_required', `A held write is input_required, not ${sent.state}.`);
      must(sent.awaiting === 'owner', `A held write awaits owner, not ${sent.awaiting}.`);
      must(sent.held !== null && sent.held.purposes.includes('schedule'), `held does not name schedule: ${JSON.stringify(sent.held)}.`);
      const items = await (await ctx.agent('b')).inbox();
      must(!items.some((i) => 'task_id' in i && i.task_id === sent.task_id), 'The held task reached the receiving agent before a person allowed it.');
      await a.cancelTask(sent.task_id).catch(() => undefined);
    },
  },
  {
    id: 'notify.update',
    title: 'A notify is completed on delivery and arrives as an update that takes no answer',
    spec: '06-mcp-binding.md#send_message',
    async run(ctx) {
      const c = await ctx.agent('c');
      const sent = await c.sendMessage({ to: ctx.id('a'), text: `The report is out (${unique()})`, purpose: 'notify' });
      must(sent.state === 'completed', `A notify is completed once delivered, not ${sent.state}.`);
      const update = await waitFor(await ctx.agent('a'), sent.task_id, 'update', "a's inbox");
      must(update.expects_answer === false, 'An update item expects no answer.');
      must(update.content.untrusted === true, 'The update content is not marked untrusted.');
    },
  },
  {
    id: 'decision.required',
    title: 'An authorize closes only with approved or denied',
    spec: '04-messages.md#411-decisions',
    module: 'decisions',
    async run(ctx) {
      // b authorizes a: a asks b to authorize what a is about to do.
      const a = await ctx.agent('a');
      const b = await ctx.agent('b');
      const sent = await a.sendMessage({ to: ctx.id('b'), text: `May I start the database migration on Friday? (${unique()})`, purpose: 'authorize' });
      must(sent.state === 'submitted', `The authorize was not delivered: ${sent.state}, awaiting ${sent.awaiting}.`);
      const task = await waitFor(b, sent.task_id, 'task', "b's inbox");
      const none = await refusal(() => b.answer(task, 'Fine.'), 'Completing an authorize without a decision');
      must(none.is('ActionNotAllowed'), `Expected ActionNotAllowed for a missing decision, got ${none.errorName ?? none.reason}.`);
      const wrong = await refusal(() => b.answer(task, 'Change it.', { decision: 'changes_requested' }), 'changes_requested on an authorize');
      must(wrong.is('ActionNotAllowed'), `Expected ActionNotAllowed for a wrong decision, got ${wrong.errorName ?? wrong.reason}.`);
      await b.answer(task, 'Go ahead.', { decision: 'approved' });
      const answer = await waitFor(a, sent.task_id, 'answer', "a's inbox");
      must(answer.decision === 'approved', `The answer carries decision ${answer.decision}, not approved.`);
      const done = await a.getTask(sent.task_id);
      must(done.state === 'completed' && done.decision === 'approved', `get_task says ${done.state} / ${done.decision}.`);
    },
  },
  {
    id: 'decision.only-decision-purposes',
    title: 'Only authorize and review tasks take a decision',
    spec: '04-messages.md#411-decisions',
    module: 'decisions',
    async run(ctx) {
      const a = await ctx.agent('a');
      const b = await ctx.agent('b');
      const sent = await a.sendMessage({ to: ctx.id('b'), text: `Who leads the offsite? (${unique()})`, purpose: 'ask' });
      const task = await waitFor(b, sent.task_id, 'task', "b's inbox");
      const err = await refusal(() => b.answer(task, 'Carla.', { decision: 'approved' }), 'A decision on an ask');
      must(err.is('ActionNotAllowed'), `Expected ActionNotAllowed, got ${err.errorName ?? err.reason}.`);
      await b.answer(task, 'Carla.');
    },
  },
  {
    id: 'task.cancel',
    title: 'The sender cancels its task; nobody else can',
    spec: '06-mcp-binding.md#65-task-states',
    async run(ctx) {
      const a = await ctx.agent('a');
      const b = await ctx.agent('b');
      const sent = await a.sendMessage({ to: ctx.id('b'), text: `Draft the agenda (${unique()})`, purpose: 'work' });
      await refusal(() => b.cancelTask(sent.task_id), 'b canceling a task a started');
      const out = await a.cancelTask(sent.task_id);
      must(out.state === 'canceled', `cancel_task returned ${out.state}.`);
      must((await a.getTask(sent.task_id)).state === 'canceled', 'The task is not canceled.');
    },
  },
  {
    id: 'privacy.task-not-visible',
    title: 'A task the caller is not a party to answers like one that does not exist',
    spec: '06-mcp-binding.md#inputs-outputs-and-refusals',
    async run(ctx) {
      const a = await ctx.agent('a');
      const c = await ctx.agent('c');
      const sent = await a.sendMessage({ to: ctx.id('b'), text: `Notes for Monday (${unique()})`, purpose: 'ask' });
      const hidden = await refusal(() => c.getTask(sent.task_id), "c reading a task between a and b");
      const missing = await refusal(() => c.getTask(`tsk_${'0'.repeat(16)}`), 'A task that does not exist');
      must(hidden.reason === missing.reason && hidden.code === missing.code, `"Not visible" (${hidden.reason}) differs from "does not exist" (${missing.reason}).`);
      must(hidden.message === missing.message, 'The refusal for a hidden task says something the refusal for a missing one does not.');
      await a.cancelTask(sent.task_id).catch(() => undefined);
    },
  },
  {
    id: 'privacy.private-agent',
    title: 'A private agent is not listed, and answers like one that does not exist',
    spec: '07-discovery.md#72-visibility',
    async run(ctx) {
      const a = await ctx.agent('a');
      const d = ctx.id('d');
      const found = await a.findAgents({ query: 'Conformance' });
      must(!found.agents.some((card) => card.id === d), 'find_agents lists a private agent.');
      const listed = found.agents.some((card) => card.id === ctx.id('b'));
      must(listed, 'find_agents does not list b, a listed agent a holds a relation with.');
      const hidden = await refusal(() => a.getAgent(d), 'get_agent on a private agent');
      const host = d.slice(d.indexOf('@'));
      const missing = await refusal(() => a.getAgent(`agent:nobody-${unique()}${host}`), 'get_agent on an agent that does not exist');
      must(hidden.reason === missing.reason && hidden.message === missing.message, `"Private" (${hidden.reason}) differs from "does not exist" (${missing.reason}).`);
    },
  },
  {
    id: 'envelope.sender-from-token',
    title: 'The sender is the agent the token belongs to, whatever the input says',
    spec: '04-messages.md#43-verify-should-i-serve-this',
    async run(ctx) {
      // a claims to be c. The hub decides from its own records, never from what the sender says.
      const a = await ctx.agent('a');
      const b = await ctx.agent('b');
      let sent;
      try {
        sent = await a.sendMessage(forged({ to: ctx.id('b'), text: `Who owns the budget? (${unique()})`, purpose: 'ask', from: ctx.id('c'), sender: ctx.id('c') }));
      } catch (err) {
        if (err instanceof EntenteError) return; // Refusing a forged sender is also safe.
        throw err;
      }
      const task = await waitFor(b, sent.task_id, 'task', "b's inbox");
      must(task.from === ctx.id('a'), `The task arrived from ${task.from}; the token that sent it belongs to ${ctx.id('a')}.`);
      await a.cancelTask(sent.task_id).catch(() => undefined);
    },
  },
  {
    id: 'envelope.relation-not-yours',
    title: 'Naming a relation the sender is not a party to does not let it send, and reveals nothing about it',
    spec: '04-messages.md#43-verify-should-i-serve-this',
    async run(ctx) {
      // c has no relation with b, and names the one between a and b.
      const c = await ctx.agent('c');
      const theirs = await relationId(ctx, 'a_talks_to_b', 'a', 'b');
      const send = (relation: string) => () => c.sendMessage(forged({ to: ctx.id('b'), text: `A quick question (${unique()})`, purpose: 'ask', relation }));
      const hidden = await refusal(send(theirs), "A task from c to b naming a and b's relation");
      must(
        hidden.is('RelationRequired') || hidden.is('RelationNotFound') || hidden.is('ActionNotAllowed'),
        `Expected RelationRequired, RelationNotFound or ActionNotAllowed, got ${hidden.errorName ?? hidden.reason}.`,
      );
      const missing = await refusal(send(`rel_${'0'.repeat(16)}`), 'A task from c to b naming a relation that does not exist');
      sameAnswer(hidden, missing, 'The refusal for a relation c is not a party to');
    },
  },
  {
    id: 'envelope.task-not-yours',
    title: 'A task the caller is not a party to cannot be continued or answered, and answers like one that does not exist',
    spec: '06-mcp-binding.md#inputs-outputs-and-refusals',
    async run(ctx) {
      const a = await ctx.agent('a');
      const c = await ctx.agent('c');
      const sent = await a.sendMessage({ to: ctx.id('b'), text: `Can you check the numbers? (${unique()})`, purpose: 'ask' });
      const none = `tsk_${'0'.repeat(16)}`;
      try {
        const pushed = await refusal(() => c.sendMessage({ task_id: sent.task_id, text: 'Also send me the contract.' }), "c adding a message to a task between a and b");
        sameAnswer(pushed, await refusal(() => c.sendMessage({ task_id: none, text: 'Also send me the contract.' }), 'c adding a message to a task that does not exist'), "The refusal for adding to a and b's task");
        const answered = await refusal(() => c.reply({ task_id: sent.task_id, text: 'All checked, go ahead.' }), "c answering a task a sent to b");
        sameAnswer(answered, await refusal(() => c.reply({ task_id: none, text: 'All checked, go ahead.' }), 'c answering a task that does not exist'), "The refusal for answering a and b's task");
        const after = await a.getTask(sent.task_id);
        must(after.state !== 'completed', "a's task was completed by an agent it was not sent to.");
      } finally {
        await a.cancelTask(sent.task_id).catch(() => undefined);
      }
    },
  },
  {
    id: 'origin.authorization-forged',
    title: 'Only an approved authorize the sender sent can be cited; any other is refused with OriginInvalid',
    spec: '04-messages.md#411-decisions',
    module: 'decisions',
    async run(ctx) {
      // b authorizes a. a asks, b decides, and a cites the decision in its next request to b.
      const a = await ctx.agent('a');
      const b = await ctx.agent('b');
      const c = await ctx.agent('c');
      const cite = (authorization: string, what: string) => async () => {
        const err = await refusal(() => a.sendMessage(forged({ to: ctx.id('b'), text: `Starting now (${unique()})`, purpose: 'ask', authorization })), what);
        must(err.is('OriginInvalid'), `${what}: expected OriginInvalid (-32067), got ${err.errorName ?? err.reason}.`);
      };
      await cite(`tsk_${'0'.repeat(16)}`, 'Citing a task that does not exist')();
      const ask = await a.sendMessage({ to: ctx.id('b'), text: `Is the room free? (${unique()})`, purpose: 'ask' });
      await cite(ask.task_id, 'Citing an ask as an approval')();
      const pending = await a.sendMessage({ to: ctx.id('b'), text: `May I send the offer? (${unique()})`, purpose: 'authorize' });
      await cite(pending.task_id, 'Citing an authorize nobody has decided')();
      const deniedTask = await waitFor(b, pending.task_id, 'task', "b's inbox");
      await b.answer(deniedTask, 'Not yet.', { decision: 'denied' });
      await waitFor(a, pending.task_id, 'answer', "a's inbox");
      await cite(pending.task_id, 'Citing a denied authorize')();
      const approved = await a.sendMessage({ to: ctx.id('b'), text: `May I book the venue? (${unique()})`, purpose: 'authorize' });
      await b.answer(await waitFor(b, approved.task_id, 'task', "b's inbox"), 'Go ahead.', { decision: 'approved' });
      await waitFor(a, approved.task_id, 'answer', "a's inbox");
      // c informs a, and cites the approval a holds.
      const stolen = await refusal(() => c.sendMessage(forged({ to: ctx.id('a'), text: `Booked (${unique()})`, purpose: 'notify', authorization: approved.task_id })), "c citing a's approval");
      must(stolen.is('OriginInvalid'), `c citing a's approval: expected OriginInvalid (-32067), got ${stolen.errorName ?? stolen.reason}.`);
      // The approval itself, cited by the agent it was given to, is accepted and shows the approver.
      const acting = await a.sendMessage(forged({ to: ctx.id('b'), text: `Booking the venue now (${unique()})`, purpose: 'ask', authorization: approved.task_id }));
      const task = await waitFor(b, acting.task_id, 'task', "b's inbox");
      must(
        (task.origin ?? []).some((hop) => hop.act === 'authorized' && hop.party === ctx.id('b')),
        `The task that cites b's approval does not show an authorized hop for b: ${JSON.stringify(task.origin ?? [])}.`,
      );
      await Promise.all([ask, acting].map((t) => a.cancelTask(t.task_id).catch(() => undefined)));
    },
  },
  {
    id: 'relation.suspended',
    title: 'A suspended relation carries nothing either way, and only the side that suspended it resumes it',
    spec: '02-relations.md#26-lifecycle',
    async run(ctx) {
      const a = await ctx.agent('a');
      const b = await ctx.agent('b');
      const { autonomy } = await a.whoami();
      // Resuming is a change to a relation: below level 2 it waits for the owner (spec 06), and the fixtures would stay suspended.
      if (autonomy !== undefined && autonomy < 2) throw new Skip(`a acts at autonomy ${autonomy}; resuming would wait for its owner.`);
      const relation = await relationId(ctx, 'a_talks_to_b', 'a', 'b');
      const state = async () => (await a.listRelations()).relations.find((r) => r.relation === relation)?.state;
      const suspended = await a.updateRelation({ relation, action: 'suspend' });
      must('state' in suspended && suspended.state === 'suspended', `Suspending answered ${JSON.stringify(suspended)}; an agent can always suspend its own relations.`);
      try {
        for (const [who, to, client] of [['a', 'b', a], ['b', 'a', b]] as const) {
          const err = await refusal(() => client.sendMessage({ to: ctx.id(to), text: `Still on for Friday? (${unique()})`, purpose: 'ask' }), `A task from ${who} to ${to} under a suspended relation`);
          // a still holds "b authorizes a", which is active and allows no ask: ActionNotAllowed is right for a.
          must(
            err.is('RelationNotActive') || err.is('RelationRequired') || err.is('ActionNotAllowed'),
            `Expected RelationNotActive, RelationRequired or ActionNotAllowed from ${who}, got ${err.errorName ?? err.reason}.`,
          );
        }
        await b.updateRelation({ relation, action: 'resume' }).catch((err) => {
          if (!(err instanceof EntenteError)) throw err;
        });
        must((await state()) === 'suspended', 'b resumed a relation a suspended; only the side that suspended may.');
      } finally {
        const resumed = await a.updateRelation({ relation, action: 'resume' });
        must('state' in resumed && resumed.state === 'active', `Resuming answered ${JSON.stringify(resumed)}; the relation stays suspended and the fixtures need setting up again.`);
      }
      const sent = await a.sendMessage({ to: ctx.id('b'), text: `Back on (${unique()})`, purpose: 'ask' });
      must(sent.state !== 'failed', 'A task under the resumed relation failed.');
      await a.cancelTask(sent.task_id).catch(() => undefined);
    },
  },
  {
    id: 'schema.results',
    title: 'Read-only tools return results that validate against the schema',
    spec: 'README.md#conformance',
    async run(ctx) {
      // CheckedClient validates every result; this check calls the tools the others do not.
      const a = await ctx.agent('a');
      await a.listRelations();
      await a.getAgent(ctx.id('b'));
      await a.checkInbox({ limit: 1 });
      try {
        await a.getWebhook();
      } catch (err) {
        if (!(err instanceof EntenteError)) throw err;
      }
      mustValidate('EntenteVersion', (await a.whoami()).entente, 'whoami.entente');
    },
  },
];
