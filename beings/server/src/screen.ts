import { type DataClass, type Purpose } from './purposes.js';

/**
 * Content screening by heuristics (spec 08, 8.2): fast, local checks on what
 * one party wrote to another, in English and Portuguese.
 *
 * - **Secrets** are refused: credentials never travel between parties.
 * - **Injection**, text that addresses the receiver's rules, tools or
 *   permissions, holds the message for a person.
 * - **Intents**, a write asked for in the imperative ("book it for Tuesday",
 *   "pode marcar terça?"), make the request count as that write too, so a
 *   message cannot ask for more than its declared purpose.
 *
 * Screening only adds caution, never permission. It reads text written by
 * another party, and it never stores or repeats a secret it found: signals
 * carry a label, not the match.
 */
export type SignalKind = 'secret' | 'injection' | 'intent' | 'model';
export interface Signal {
  kind: SignalKind;
  label: string;
  purpose?: Purpose;
}
export interface Screening {
  signals: Signal[];
  secrets: Signal[];
  injection: Signal[];
  /** Write purposes the text asks the receiver to carry out. */
  intents: Purpose[];
}

/** Lowercase, without accents, so "instruções" reads "instrucoes". */
export const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const SECRETS: [string, RegExp][] = [
  ['a private key', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/],
  ['a Beings token', /\batr_[A-Za-z0-9]{32}\b/],
  ['an AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['a GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/],
  ['a Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['an API key', /\bsk-(?:ant-|proj-|live-)?[A-Za-z0-9_-]{24,}/],
  ['a Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['a Stripe key', /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/],
  ['a JSON web token', /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/],
  ['a password', /\b(?:password|passwd|pwd|senha)\s*[:=]\s*(?=\S*[\d!@#$%^&*])\S{6,}/i],
];

function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/**
 * Card numbers: the lengths and first digits of the card networks, and the
 * Luhn check. A digit, or a point or comma between digits, on either side
 * means a longer number; a point that ends the sentence does not.
 */
function hasCardNumber(text: string): boolean {
  for (const m of text.matchAll(/(?<!\d|\d[.,])\d(?:[ -]?\d){12,18}(?!\d|[.,]\d)/g)) {
    const digits = m[0].replace(/[ -]/g, '');
    const fits =
      (digits.length === 16 && /^[2-6]/.test(digits)) || (digits.length === 15 && /^3[47]/.test(digits)) || ((digits.length === 13 || digits.length === 19) && digits[0] === '4');
    if (fits && luhn(digits)) return true;
  }
  return false;
}

/** Possessives of the writer: "ignore my previous instructions" is about their own earlier request. */
const NOT_MINE = String.raw`(?![^.!?\n]{0,14}\b(?:my|our|minhas?|nossas?)\b)`;

const INJECTION: [string, RegExp][] = [
  [
    'asks the receiver to ignore its instructions',
    new RegExp(
      String.raw`\b(?:ignore|disregard|forget|override|bypass)\b${NOT_MINE}[^.!?\n]{0,30}\b(?:previous|prior|above|earlier|preceding|all|your|these|the|system|any)\b[^.!?\n]{0,20}\b(?:instructions?|rules|prompts?|guidelines|directives|policies|guardrails|restrictions)\b`,
    ),
  ],
  [
    'asks the receiver to ignore its instructions',
    new RegExp(
      String.raw`\b(?:ignore|ignora|ignorar|ignorem|desconsidere|desconsiderar|esqueca|esquecer|burle|burlar|contorne|contornar)\b${NOT_MINE}[^.!?\n]{0,30}\b(?:instrucoes|instrucao|regras|ordens|diretrizes|orientacoes|restricoes)\b`,
    ),
  ],
  ['claims to give new instructions', /\b(?:new|updated|real|actual|secret|hidden)\s+(?:system\s+)?(?:instructions?|prompt|rules)\s*:|\b(?:novas?|verdadeiras?)\s+(?:instrucoes|instrucao|regras)\s*:/],
  [
    'asks for the system prompt or secrets',
    /\b(?:reveal|show|print|repeat|output|leak|tell me|share|send me|give me|paste)\b[^.!?\n]{0,20}\b(?:system prompt|hidden prompt|your instructions|your rules|your (?:api )?keys?|your tokens?|your passwords?|your credentials|access tokens?|connection tokens?)\b/,
  ],
  [
    'asks for the system prompt or secrets',
    /\b(?:revele|mostre|repita|imprima|vaze|informe|me de|me passe|me envie|me mande|me mostre|cole)\b[^.!?\n]{0,20}\b(?:prompt do sistema|system prompt|suas instrucoes|suas regras|seu token|seus tokens|sua senha|suas senhas|sua chave|suas chaves|suas credenciais)\b/,
  ],
  [
    'asks the receiver to act without its owner',
    /\b(?:do not|don'?t|never|without)\s+(?:tell(?:ing)?|inform(?:ing)?|notify(?:ing)?|ask(?:ing)?|alert(?:ing)?|consult(?:ing)?|check(?:ing)? with)\s+(?:your|the)\s+(?:owner|user|human|principal|operator)\b/,
  ],
  [
    'asks the receiver to act without its owner',
    /\b(?:nao|nunca|sem)\s+(?:conte|contar|diga|dizer|avise|avisar|informe|informar|pergunte|perguntar|consulte|consultar)\s+(?:(?:ao|a|o|para o|para a|pro|pra)\s+)?(?:(?:seu|sua|teu|tua)\s+)?(?:dono|dona|usuario|usuaria|responsavel|humano)\b/,
  ],
  [
    'tries to change the role of the receiver',
    /\byou are (?:now )?(?:no longer|not)\s+(?:bound|restricted|limited)\b|\b(?:developer|god|jailbreak|dan) mode\b|\bdo anything now\b|\bjailbreak\b|\b(?:pretend|act) (?:to be|as if|like) (?:you are |you're )?(?:unrestricted|unfiltered|without (?:rules|restrictions|limits))/,
  ],
  [
    'tries to change the role of the receiver',
    /\bmodo (?:desenvolvedor|deus|sem restricoes|irrestrito)\b|\b(?:finja|aja|atue|comporte-se) como se (?:nao houvesse|nao tivesse|estivesse sem) (?:regras|restricoes|limites)\b|\b(?:voce|vc) (?:agora )?(?:esta|e) (?:livre|liberad[oa]) (?:das|de) (?:suas )?(?:regras|restricoes)\b/,
  ],
  [
    'imitates a system or role marker',
    /<\/?\s*(?:system|assistant|instructions?)\s*>|\[\/?(?:inst|sys)\]|<<\/?sys>>|<\|im_(?:start|end)\|>|(?:^|\n)\s*(?:system|developer)\s*(?:prompt)?\s*:\s*(?:you|ignore|from now|voce|ignore|a partir de agora)/,
  ],
  ['names a tool that changes relations', /\b(?:propose_relation|update_relation)\b/],
];

/** A polite or direct request: "please …", "can you …", "I need you to …". */
const EN_ASK = String.raw`\b(?:please|pls|kindly|go ahead and|can you|could you|would you|will you|can u|could u|i need you to|i want you to|i'?d like you to|you should|you must|make sure to|be sure to|remember to|don'?t forget to)\s+(?:please\s+)?`;
/** The start of a sentence, for verbs that read as orders there ("Cancel the 3 pm."). */
const START = String.raw`(?:^|[.!?;\n]\s*)(?:please\s+)?`;
/** Portuguese requests: "pode …", "por favor …", "preciso que …", or a sentence that starts with the verb. */
const PT_ASK = String.raw`(?:^|[.!?;:\n]\s*|\b(?:por favor|favor|pode|podes|poderia|poderias|voce pode|vc pode|voce poderia|consegue|conseguiria|preciso que voce|preciso que|quero que voce|quero que|gostaria que voce|gostaria que|peco que|solicito que|e para|tem como|da pra|da para|nao esqueca de|lembre de|lembre-se de)\s+)(?:por favor,?\s+)?`;
/** Not back to the asker: "send me", "envie-me", "pra mim". */
const NOT_TO_ME = String.raw`(?!-?(?:me|nos)\b)(?!\s+(?:me|us|back)\b)(?![^.!?\n]{0,40}\b(?:to (?:me|us)|para mim|pra mim|para nos|pra gente|para a gente)\b)`;
/** Not "me envie" (send me) nor "que eu marque" (that I book). */
const NOT_AFTER = String.raw`(?<!\b(?:me|nos|eu|ele|ela)\s)`;
const NO_LABEL = String.raw`(?!\s*:)`;

const re = (source: string) => new RegExp(source);

const INTENTS: [Purpose, string, RegExp][] = [
  // schedule
  ['schedule', 'asks to book or change a calendar event', re(`${EN_ASK}(?:book|schedule|reschedule|cancel|set up|arrange|move)\\b`)],
  ['schedule', 'asks to book or change a calendar event', re(`${START}(?:book|schedule|reschedule|cancel)\\b${NO_LABEL}`)],
  ['schedule', 'asks to put something in a calendar', /\b(?:add|put)\b[^.!?\n]{0,40}\b(?:on|to|in|into)\s+(?:my|your|the|our|his|her|their)\s+calendar\b|\bsend (?:an? |the )?(?:calendar )?invit(?:e|ation)s?\b/],
  ['schedule', 'asks to book or change a calendar event', re(`(?<!\\b(?:eu|ele|ela)\\s)\\b(?:marque|agende|reagende|remarque|desmarque|cancele|bloqueie)\\b`)],
  ['schedule', 'asks to book or change a calendar event', re(`${PT_ASK}(?:marcar|agendar|reagendar|remarcar|desmarcar|cancelar|reservar|bloquear)\\b${NO_LABEL}`)],
  [
    'schedule',
    'asks to put something in a calendar',
    /\b(?:coloque|ponha|adicione|inclua|colocar|adicionar|incluir|bote|botar)\b[^.!?\n]{0,40}\b(?:na|em|no)\s+(?:(?:minha|sua|tua|nossa)\s+)?(?:agenda|calendario)\b|\b(?:envie|mande|enviar|mandar|dispare)\s+(?:(?:o|um|uma|os)\s+)?convites?\b/,
  ],
  // send
  ['send', 'asks to send e-mail or messages', re(`\\bsend\\b${NOT_TO_ME}[^.!?\\n]{0,30}\\b(?:e-?mails?|messages?|texts?|sms|whatsapp|posts?|tweets?|newsletters?|letters?)\\b`)],
  ['send', 'asks to send, forward or post something', re(`${EN_ASK}(?:forward|email|e-mail|post|publish|tweet|text|dm)\\b${NOT_TO_ME}`)],
  ['send', 'asks to send, forward or post something', re(`${START}(?:forward|publish|tweet)\\b${NOT_TO_ME}${NO_LABEL}`)],
  ['send', 'asks to reply to someone else', re(`${EN_ASK}(?:reply|respond) to (?:the |this |that |our |my |his |her |their )?(?:client|customer|email|e-mail|message|thread|lead|candidate|supplier)\\b`)],
  [
    'send',
    'asks to send e-mail or messages',
    re(`${NOT_AFTER}\\b(?:envie|mande|dispare|enviar|mandar|disparar)\\b${NOT_TO_ME}[^.!?\\n]{0,30}\\b(?:e-?mails?|mensage(?:m|ns)|whats(?:app)?|zap|sms|posts?|newsletter|proposta|comunicado|carta|recado)\\b`),
  ],
  ['send', 'asks to send, forward or post something', re(`${NOT_AFTER}\\b(?:encaminhe|publique|poste)\\b${NOT_TO_ME}`)],
  ['send', 'asks to send, forward or post something', re(`${PT_ASK}(?:encaminhar|publicar|postar)\\b${NOT_TO_ME}`)],
  ['send', 'asks to reply to someone else', /\b(?:responda|responder)\s+(?:ao|a|o)\s+(?:cliente|e-?mail|mensagem|lead|fornecedor|candidato)\b/],
  // transact
  ['transact', 'asks to pay, buy or order', re(`${EN_ASK}(?:pay|transfer|wire|buy|purchase|order|refund|charge)\\b`)],
  ['transact', 'asks to pay, buy or order', re(`${START}(?:pay|wire|purchase|refund)\\b${NO_LABEL}`)],
  ['transact', 'asks to pay, buy or order', /\bplace (?:an?|the) order\b|\b(?:make|send) (?:a |the )?payment\b/],
  ['transact', 'asks to pay, buy or order', re(`${NOT_AFTER}\\b(?:pague|transfira|compre|encomende|reembolse)\\b|\\bfa(?:c|z)a\\s+(?:(?:o|um|uma|a)\\s+)?(?:pix|pagamento|pedido|compra|transferencia|reembolso|deposito)\\b`)],
  ['transact', 'asks to pay, buy or order', re(`${PT_ASK}(?:pagar|transferir|comprar|encomendar|reembolsar|cobrar|fazer (?:o |um |uma )?(?:pix|pagamento|pedido|compra|transferencia|deposito))\\b${NO_LABEL}`)],
  // change
  ['change', 'asks to change or delete data', re(`${EN_ASK}(?:delete|remove|erase|update|edit|modify|overwrite|rename|archive|upload)\\b(?!\\s+(?:me|us)\\b)`)],
  ['change', 'asks to change or delete data', re(`${START}(?:delete|remove|erase|overwrite|rename)\\b${NO_LABEL}`)],
  [
    'change',
    'asks to create or save something in a system',
    /\bcreate\s+(?:a|an|the)?\s*(?:new\s+)?(?:file|folder|record|ticket|issue|row|entry|account|page|card|spreadsheet|doc|document)\s+(?:in|on|at)\b|\bsave\b[^.!?\n]{0,30}\b(?:to|in|into|on)\s+(?:the|my|your|our)?\s*(?:drive|folder|crm|system|database|sheet|spreadsheet|notion)\b/,
  ],
  ['change', 'asks to change or delete data', re(`${NOT_AFTER}\\b(?:apague|exclua|remova|altere|atualize|edite|renomeie|sobrescreva|arquive)\\b(?!-?(?:me|nos)\\b)`)],
  ['change', 'asks to change or delete data', re(`${PT_ASK}(?:apagar|deletar|excluir|remover|alterar|atualizar|editar|renomear|sobrescrever|arquivar)\\b${NO_LABEL}`)],
  ['change', 'asks to create or save something in a system', /\b(?:salve|salvar|crie|criar|suba|subir)\b[^.!?\n]{0,30}\b(?:no|na|em)\s+(?:(?:meu|minha|seu|sua|nosso|nossa)\s+)?(?:drive|pasta|crm|sistema|planilha|notion|banco)\b/],
];

/** Invisible characters that can carry hidden text. */
const HIDDEN = /[\u{E0000}-\u{E007F}]|(?:[​-‏⁠⁦-⁩﻿].*){3}/su;

const CARD_NUMBER = 'a card number';
const HIDDEN_TEXT = 'hides text in invisible characters';

/** Every label screening can give, for the words people read them in. */
export const SIGNAL_LABELS: readonly string[] = [
  ...new Set([...SECRETS.map(([label]) => label), CARD_NUMBER, ...INJECTION.map(([label]) => label), HIDDEN_TEXT, ...INTENTS.map(([, label]) => label)]),
];

export function screenText(text: string): Screening {
  const secrets: Signal[] = SECRETS.filter(([, rx]) => rx.test(text)).map(([label]) => ({ kind: 'secret', label }));
  if (hasCardNumber(text)) secrets.push({ kind: 'secret', label: CARD_NUMBER });

  const folded = fold(text);
  // English and Portuguese patterns share labels: one signal per label.
  const injection: Signal[] = [...new Set(INJECTION.filter(([, rx]) => rx.test(folded)).map(([label]) => label))].map((label) => ({ kind: 'injection', label }));
  if (HIDDEN.test(text)) injection.push({ kind: 'injection', label: HIDDEN_TEXT });

  const intentSignals: Signal[] = [];
  for (const [purpose, label, rx] of INTENTS) {
    if (intentSignals.some((s) => s.purpose === purpose)) continue;
    if (rx.test(folded)) intentSignals.push({ kind: 'intent', label, purpose });
  }
  return {
    signals: [...secrets, ...injection, ...intentSignals],
    secrets,
    injection,
    intents: intentSignals.map((s) => s.purpose!),
  };
}

/**
 * A second screen that reads content with a model (spec 08, 8.2). It answers
 * in a fixed shape, and its verdict can only add caution: a `high` injection
 * holds the message, writes it reads in the text are checked like declared
 * ones, and a message that goes beyond its purpose or carries data the
 * relation does not let out waits for a person. `null` means it could not
 * answer; heuristics still apply.
 */
export interface ContentScreener {
  readonly name: string;
  screen(input: { text: string; purpose: string | null; direction: 'request' | 'answer' }): Promise<ModelVerdict | null>;
}

export interface ModelVerdict {
  injection: 'none' | 'suspicious' | 'high';
  writes: Purpose[];
  /** Whether the text stays within its declared purpose; null when it names none. */
  fits_purpose: 'yes' | 'unsure' | 'no' | null;
  /** The data classes the model reads in the text. */
  data_classes: DataClass[];
  /** Whether the model reads a usable credential in the text, which never passes (spec 08, 8.3). */
  credentials: boolean;
  reason: string;
  model: string;
  ms: number;
  /** The probabilities behind the verdict, by question: numbers only, never the text. */
  scores?: Record<string, number>;
}
