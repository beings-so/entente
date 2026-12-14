import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fromAcceptLanguage, translate } from '../src/i18n.js';
import { SIGNAL_LABELS } from '../src/screen.js';
import { WHY_WORDS } from '../src/purposes.js';

/** Stands in for each `${…}` of a template literal. */
const HOLE = '\u0001';

/** Reads the string literal that starts at `i`. Values in a template become HOLE. */
function readString(src: string, i: number): [string, number] {
  const quote = src[i];
  let out = '';
  i++;
  while (i < src.length) {
    const c = src[i]!;
    if (c === '\\') {
      const next = src[i + 1]!;
      out += next === 'n' ? '\n' : next;
      i += 2;
    } else if (c === quote) {
      return [out, i + 1];
    } else if (quote === '`' && c === '$' && src[i + 1] === '{') {
      i = skip(src, i + 2, '}', []);
      out += HOLE;
    } else {
      out += c;
      i++;
    }
  }
  return [out, i];
}

/** Moves past code up to `end` at depth 0, collecting the string literals on the way. */
function skip(src: string, i: number, end: string, found: string[]): number {
  let depth = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (c === "'" || c === '"' || c === '`') {
      const [text, next] = readString(src, i);
      found.push(text);
      i = next;
      continue;
    }
    if (depth === 0 && end.includes(c)) return i + 1;
    if (c === '(' || c === '[' || c === '{') depth++;
    if (c === ')' || c === ']' || c === '}') depth--;
    if (depth < 0) return i;
    i++;
  }
  return i;
}

/**
 * The sentences for people a source file writes: string literals in the
 * errors it throws and in the reasons and messages it records.
 */
function sentencesIn(file: string, anchors: RegExp): string[] {
  const src = readFileSync(file, 'utf8');
  const out: string[] = [];
  for (const m of src.matchAll(anchors)) {
    const call = m[0].endsWith('(');
    const found: string[] = [];
    skip(src, m.index + m[0].length, call ? ')' : ',;)}', found);
    // A sentence has a space and a letter, and starts with a capital or a value, or ends with a full stop.
    out.push(...found.filter((s) => /\s/.test(s) && /[a-z]/i.test(s) && (/^[A-Z\u0001]/.test(s) || s.endsWith('.'))));
  }
  return out;
}

const SRC = path.resolve(import.meta.dirname, '../src');
const ANCHORS = /\b(?:new RelationError|fail|invalid|termsError|errorPage|say)\(|\b(?:message|reason|error):\s|\b(?:const )?(?:reason|error) =\s/g;
/** Files whose words reach people. mcp.ts and jev-screen.ts write only for agents and models. */
const FILES = ['a2a.ts', 'api.ts', 'auth.ts', 'credentials.ts', 'groups.ts', 'messages.ts', 'net.ts', 'oauth.ts', 'purposes.ts', 'relations.ts', 'routines.ts', 'webhooks.ts'].map((f) => path.join(SRC, f));
/** The Entente SDK's own refusals of relation terms, which the app API passes on. */
const SDK_RULES = path.resolve(import.meta.dirname, '../../../protocol/sdk/typescript/src/rules.ts');

/** Sentences put together from parts the scan cannot see. */
const BUILT = [
  'schedule: the relation does not allow this purpose yet',
  'send: a group\'s relation never allows a write on its own',
  'model: high risk of injection',
  'model: suspicious risk of injection',
  'model: the text asks to transact',
  'model: the text may go beyond its purpose',
  'model: the text goes beyond its purpose',
  'model: the text carries contact, financial',
  'model: the text carries credentials',
  'Looks like a credential.',
  'This message looks like it carries a credential. Credentials never travel between parties: take it out and send again.',
  // messages.ts: why a message waits
  'one of the first messages your agent sends under this relation (1 of 3)',
  'carries calendar.details, which this relation does not let leave its side',
  'asks for more than ask',
  'gives more than its availability question needs',
  'gives more than its task question needs',
  // groups.ts, optionalText() for each field of an organization's profile
  'The website is text.',
  'The offering name takes up to 80 characters.',
  'The location takes up to 100 characters.',
  // The SDK's dataProblem(), a refusal and a check's reason
  'Unknown data class "x".',
  'Credentials never travel between parties.',
  'This relation does not let contact, health leave your side. It allows text.',
  'This relation does not let documents leave your side. It allows nothing.',
  'This relation does not allow schedule, which the text asks for. You may ask: ask, availability.',
  'Looks like a private key and a card number.',
  // a2a.ts and a2a-wire.ts: the agent's addresses and its card
  'Paste the Agent Card URL.',
  'The agent must use https.',
  'The agent must be on the public internet.',
  'That is not an Agent Card: it is not a JSON object.',
  'That is not an Agent Card: it has no name.',
  'That is not an Agent Card: it names no endpoint.',
  'The card offers no JSON-RPC interface. Beings speaks A2A over JSON-RPC.',
  "The card's relations_endpoint is not a URL.",
  "The card's relations_endpoint must use https.",
  "The card's relations_endpoint must be on the public internet.",
  // a2a.ts: why the agent's task ended without its answer
  'The agent took the task but answered with neither a task nor a message.',
  'No answer within 72 hours.',
  'The agent refused the call (-32001).',
  // routines.ts, failure()
  'The token does not match this routine. Generate a new one in the routine’s API trigger and paste it here.',
  'The Claude account behind this routine cannot start routines through the API.',
  'The routine does not exist anymore.',
  'The routine hit its hourly limit. Try again later.',
  'The routine refused the call: it is paused. Routine is paused',
  'The routine API answered 500.',
];

describe('the language of a request', () => {
  it('reads Accept-Language by weight', () => {
    expect(fromAcceptLanguage(undefined)).toBe('en');
    expect(fromAcceptLanguage('pt-BR,pt;q=0.9,en;q=0.8')).toBe('pt');
    expect(fromAcceptLanguage('fr-FR,fr;q=0.9,en;q=0.5,pt;q=0.4')).toBe('en');
    expect(fromAcceptLanguage('en;q=0.3, pt-PT;q=0.7')).toBe('pt');
    expect(fromAcceptLanguage('pt;q=0, de')).toBe('en');
  });
});

describe('Portuguese', () => {
  it('leaves English as it is, and a sentence it does not know in English', () => {
    expect(translate('No such agent.', 'en')).toBe('No such agent.');
    expect(translate('Something nobody wrote.', 'pt')).toBe('Something nobody wrote.');
  });

  it('puts the values of a sentence in Portuguese too', () => {
    expect(translate('schedule: the relation does not allow this purpose yet', 'pt')).toBe('Agendar: a relação ainda não permite esta finalidade');
    expect(translate('The relation is suspended, not active.', 'pt')).toBe('A relação está suspensa, não ativa.');
    expect(translate('Looks like a private key and a card number.', 'pt')).toBe('Parece uma chave privada e um número de cartão.');
    expect(translate('This relation does not allow work. You may ask: nothing yet.', 'pt')).toBe('Esta relação não permite trabalho. Você pode pedir: nada ainda.');
    expect(translate('carries contact, which this relation does not let leave its side', 'pt')).toBe('contém dados de contato, que esta relação não deixa sair do lado dela');
    expect(translate('one of the first messages your agent sends under this relation (2 of 3)', 'pt')).toBe('uma das primeiras mensagens que seu agente envia sob esta relação (2 de 3)');
    expect(translate('The offering name takes up to 80 characters.', 'pt')).toBe('O nome da oferta aceita até 80 caracteres.');
    // What a model or another service wrote stays as it was.
    expect(translate('model: suspicious risk of injection (urgent tone)', 'pt')).toBe('modelo: possível risco de injeção (urgent tone)');
    expect(translate('The routine API answered 500. Overloaded', 'pt')).toBe('A API de rotinas respondeu 500. Overloaded');
    expect(translate('The agent refused the call (-32001). Task not found', 'pt')).toBe('O agente recusou a chamada (-32001). Task not found');
  });

  it('has every sentence the server writes for people', () => {
    const missing = new Set<string>();
    const check = (where: string, sentence: string) => {
      const sample = sentence.replaceAll(HOLE, '2');
      if (translate(sample, 'pt') === sample) missing.add(`${where}: ${sentence.replaceAll(HOLE, '${…}')}`);
    };
    for (const file of FILES) for (const sentence of sentencesIn(file, ANCHORS)) check(path.basename(file), sentence);
    for (const sentence of sentencesIn(SDK_RULES, /\bnew TermsError\(/g)) check('sdk rules.ts', sentence);
    for (const label of SIGNAL_LABELS) check('screen.ts', label);
    for (const why of Object.values(WHY_WORDS)) check('WHY_WORDS', why);
    for (const sentence of BUILT) check('built', sentence);
    expect([...missing]).toEqual([]);
  });
});
