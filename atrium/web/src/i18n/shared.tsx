import type { ReactNode } from 'react';

/** Words for the parts pages share: badges, the call log, relations, purposes and held messages. */

export const en = {
  seen: {
    revoked: 'Revoked',
    neverConnected: 'Never connected',
    seen: (ago: string): string => `Seen ${ago}`,
  },
  calls: {
    when: 'When',
    request: 'Request',
    status: 'Status',
    auth: 'Auth',
    protocol: 'MCP version',
    protocolHint: 'The MCP revision the client announced. MCP names its revisions by date.',
    client: 'Client',
    agent: 'Agent',
    noneYet: 'none yet',
    caption: 'Calls',
    empty: 'No calls yet. Connect the agent and run it once.',
    itemName: { one: 'call', other: 'calls' },
    rootName: (id: string): string => `call ${id}`,
    detail: 'Call detail',
  },
  relations: {
    /** What each kind of relation means, in a sentence about its two sides. */
    sentence: {
      consults: (a: ReactNode, b: ReactNode): ReactNode => (
        <>
          {a} can ask {b}
        </>
      ),
      talks_to: (a: ReactNode, b: ReactNode): ReactNode => (
        <>
          {a} and {b} can ask each other
        </>
      ),
      delegates: (a: ReactNode, b: ReactNode): ReactNode => (
        <>
          {a} hands tasks to {b}, which acts on its behalf
        </>
      ),
      informs: (a: ReactNode, b: ReactNode): ReactNode => (
        <>
          {a} keeps {b} posted
        </>
      ),
      reviews: (a: ReactNode, b: ReactNode): ReactNode => (
        <>
          {a} hands in work for {b} to review
        </>
      ),
      authorizes: (a: ReactNode, b: ReactNode): ReactNode => (
        <>
          {b} asks {a} before it acts, and {a} approves or denies
        </>
      ),
      member_of: (a: ReactNode, b: ReactNode, role: string | null): ReactNode => (
        <>
          {a} is {role ?? 'a member'} of {b}
        </>
      ),
    },
    notSignedYet: 'not signed yet',
    proposedBy: (name: string): string => `Proposed by ${name}`,
    validUntil: (date: string): string => `Valid until ${date}`,
    since: (date: string): string => `Since ${date}`,
    whatTheyMayAsk: 'What they may ask',
    whatMayBeShared: 'What may be shared',
  },
  asks: {
    upToADay: (n: number): string => `up to ${n} a day`,
    until: (date: string): string => `until ${date}`,
    whoMayAsk: (who: string): string => `${who} may ask:`,
    mayAsk: 'May ask:',
    writesAskFirst: '· writes ask first',
  },
  asksDialog: {
    allowOne: 'Allow at least one purpose, or suspend the relation instead.',
    title: (name: string): string => `What ${name} may ask`,
    description: (name: string): string =>
      `Everyday purposes go through without you. A write ${name} may not do yet waits for your OK the first time, and you can allow it from then on.`,
    whichSide: 'Which side',
    sideAsks: (name: string): string => `${name} asks`,
    write: 'write',
    purposeFor: (purpose: string, name: string): string => `${purpose} for ${name}`,
    askMeFirst: 'Ask me first',
    allowed: 'Allowed',
    notAllowed: 'Not allowed',
    limitOn: (purpose: string): string => `Limit on ${purpose}`,
    keep: (limit: string | null): string => `Keep: ${limit ?? 'as it is'}`,
    footnote: (asker: string, receiver: string): string =>
      `This changes the relation for ${asker} asking ${receiver}. The other side is told; it may narrow its own list, never widen it.`,
  },
  held: {
    theSender: 'the sender',
    declined: (sender: string): string => `Declined. ${sender} was told.`,
    deliveredAlways: (sender: string, purposes: string, limit: string | null): string =>
      `Delivered. ${sender} may ${purposes} from now on${limit ? ` (${limit})` : ''}.`,
    deliveredOnce: 'Delivered this once.',
    label: (kind: 'request' | 'answer', sender: string): string => `Held ${kind} from ${sender}`,
    through: (name: string): string => `through ${name}`,
    answerToTask: 'An answer to a task your agent sent',
    declared: 'Declared',
    alsoAsks: '· the text also asks to',
    whyItWaits: 'Why it waits',
    alsoNoticed: (signals: string): string => `Also noticed: ${signals}.`,
    deliverIt: 'Deliver it',
    allowOnce: 'Allow once',
    deliverAnyway: 'Deliver anyway',
    alwaysAllow: (purposes: string, sender: string): string => `Always allow ${purposes} from ${sender}`,
    limit: 'Limit',
    blockIt: 'Block it',
    decline: 'Decline',
    theOtherSide: 'the other side',
    blocked: (sender: string): string => `Blocked. ${sender} was told, and may answer again.`,
    released: (receiver: string): string => `Released on your side. ${receiver}'s person sees it next.`,
    deliveredTrusted: (sender: string, receiver: string): string => `Delivered. ${sender} talks to ${receiver} without your review from now on.`,
    deliveredShared: (classes: string, receiver: string): string => `Delivered. ${classes} may go to ${receiver} from now on.`,
    yourAnswerTo: (receiver: string): string => `Your agent's answer to ${receiver}`,
    wantsToSend: (receiver: string): string => `What your agent wants to send to ${receiver}`,
    carries: (classes: string): string => ` · carries ${classes}`,
    alwaysShare: (classes: string, receiver: string): string => `Always let ${classes} go to ${receiver}`,
    trust: (sender: string, receiver: string): string => `Deliver, and trust ${sender} with ${receiver}`,
  },
  data: {
    mayShare: (who: string): string => `${who} may share:`,
    title: (own: string, other: string): string => `What ${own} may share with ${other}`,
    description:
      'Plain text always goes. Anything else your side does not share here waits for you first, where you can let it go once or from then on. Passwords and keys never go.',
    whichSide: 'Which side',
    shares: (name: string): string => `${name} shares`,
    fromWhom: (data: string, name: string): string => `${data} from ${name}`,
    askFirst: 'Ask me first',
    shared: 'Shared',
  },
  purposeOptions: {
    asksFirst: (owner: string | undefined): string => ` · asks ${owner ?? 'its owner'} first`,
    notAllowed: ' · not allowed',
  },
  askPreset: {
    title: 'What may be asked',
    note: (receiver: string): string =>
      `Writes (schedule, send, change, transact) are asked of ${receiver} the first time. ${receiver} can allow them once, or always from then on.`,
  },
};

export const pt: typeof en = {
  seen: {
    revoked: 'Revogado',
    neverConnected: 'Nunca conectado',
    seen: (ago: string): string => `Visto ${ago}`,
  },
  calls: {
    when: 'Quando',
    request: 'Requisição',
    status: 'Status',
    auth: 'Autenticação',
    protocol: 'Versão do MCP',
    protocolHint: 'A revisão do MCP que o cliente anunciou. O MCP nomeia suas revisões por data.',
    client: 'Cliente',
    agent: 'Agente',
    noneYet: 'nenhum ainda',
    caption: 'Chamadas',
    empty: 'Nenhuma chamada ainda. Conecte o agente e rode-o uma vez.',
    itemName: { one: 'chamada', other: 'chamadas' },
    rootName: (id: string): string => `chamada ${id}`,
    detail: 'Detalhes da chamada',
  },
  relations: {
    sentence: {
      consults: (a: ReactNode, b: ReactNode): ReactNode => (
        <>
          {a} pode perguntar a {b}
        </>
      ),
      talks_to: (a: ReactNode, b: ReactNode): ReactNode => (
        <>
          {a} e {b} podem perguntar um ao outro
        </>
      ),
      delegates: (a: ReactNode, b: ReactNode): ReactNode => (
        <>
          {a} passa tarefas a {b}, que age em seu nome
        </>
      ),
      informs: (a: ReactNode, b: ReactNode): ReactNode => (
        <>
          {a} mantém {b} informado
        </>
      ),
      reviews: (a: ReactNode, b: ReactNode): ReactNode => (
        <>
          {a} entrega trabalho para {b} revisar
        </>
      ),
      authorizes: (a: ReactNode, b: ReactNode): ReactNode => (
        <>
          {b} consulta {a} antes de agir, e {a} aprova ou nega
        </>
      ),
      member_of: (a: ReactNode, b: ReactNode, role: string | null): ReactNode => (
        <>
          {a} é {role ?? 'membro'} de {b}
        </>
      ),
    },
    notSignedYet: 'ainda não assinada',
    proposedBy: (name: string): string => `Proposta por ${name}`,
    validUntil: (date: string): string => `Válida até ${date}`,
    since: (date: string): string => `Desde ${date}`,
    whatTheyMayAsk: 'O que podem pedir',
    whatMayBeShared: 'O que pode ser compartilhado',
  },
  asks: {
    upToADay: (n: number): string => `até ${n} por dia`,
    until: (date: string): string => `até ${date}`,
    whoMayAsk: (who: string): string => `${who} pode pedir:`,
    mayAsk: 'Pode pedir:',
    writesAskFirst: '· escritas pedem antes',
  },
  asksDialog: {
    allowOne: 'Permita pelo menos uma finalidade, ou suspenda a relação.',
    title: (name: string): string => `O que ${name} pode pedir`,
    description: (name: string): string =>
      `Finalidades do dia a dia passam sem você. Uma escrita que ${name} ainda não pode fazer espera o seu OK na primeira vez, e você pode permiti-la dali em diante.`,
    whichSide: 'Qual lado',
    sideAsks: (name: string): string => `${name} pede`,
    write: 'escrita',
    purposeFor: (purpose: string, name: string): string => `${purpose} para ${name}`,
    askMeFirst: 'Pedir a mim antes',
    allowed: 'Permitido',
    notAllowed: 'Não permitido',
    limitOn: (purpose: string): string => `Limite para ${purpose}`,
    keep: (limit: string | null): string => `Manter: ${limit ?? 'como está'}`,
    footnote: (asker: string, receiver: string): string =>
      `Isto muda a relação quando ${asker} pede a ${receiver}. O outro lado é avisado; ele pode reduzir a própria lista, nunca ampliá-la.`,
  },
  held: {
    theSender: 'o remetente',
    declined: (sender: string): string => `Recusada. ${sender} foi avisado.`,
    deliveredAlways: (sender: string, purposes: string, limit: string | null): string =>
      `Entregue. A partir de agora, ${sender} pode ${purposes}${limit ? ` (${limit})` : ''}.`,
    deliveredOnce: 'Entregue só desta vez.',
    label: (kind: 'request' | 'answer', sender: string): string => `${kind === 'answer' ? 'Resposta retida' : 'Pedido retido'} de ${sender}`,
    through: (name: string): string => `por meio de ${name}`,
    answerToTask: 'Uma resposta a uma tarefa que seu agente enviou',
    declared: 'Declarado',
    alsoAsks: '· o texto também pede para',
    whyItWaits: 'Por que está esperando',
    alsoNoticed: (signals: string): string => `Também notado: ${signals}.`,
    deliverIt: 'Entregar',
    allowOnce: 'Permitir uma vez',
    deliverAnyway: 'Entregar mesmo assim',
    alwaysAllow: (purposes: string, sender: string): string => `Sempre permitir ${purposes} de ${sender}`,
    limit: 'Limite',
    blockIt: 'Bloquear',
    decline: 'Recusar',
    theOtherSide: 'o outro lado',
    blocked: (sender: string): string => `Bloqueada. ${sender} foi avisado e pode responder de novo.`,
    released: (receiver: string): string => `Liberada do seu lado. Agora a pessoa responsável por ${receiver} decide.`,
    deliveredTrusted: (sender: string, receiver: string): string => `Entregue. A partir de agora, ${sender} fala com ${receiver} sem sua revisão.`,
    deliveredShared: (classes: string, receiver: string): string => `Entregue. A partir de agora, ${classes} pode ir para ${receiver}.`,
    yourAnswerTo: (receiver: string): string => `A resposta do seu agente para ${receiver}`,
    wantsToSend: (receiver: string): string => `O que seu agente quer enviar para ${receiver}`,
    carries: (classes: string): string => ` · contém ${classes}`,
    alwaysShare: (classes: string, receiver: string): string => `Sempre deixar ${classes} ir para ${receiver}`,
    trust: (sender: string, receiver: string): string => `Entregar e confiar em ${sender} com ${receiver}`,
  },
  data: {
    mayShare: (who: string): string => `${who} pode compartilhar:`,
    title: (own: string, other: string): string => `O que ${own} pode compartilhar com ${other}`,
    description:
      'Texto simples sempre passa. O resto que seu lado não compartilha aqui espera por você antes, e você pode liberar uma vez ou dali em diante. Senhas e chaves nunca passam.',
    whichSide: 'Qual lado',
    shares: (name: string): string => `${name} compartilha`,
    fromWhom: (data: string, name: string): string => `${data} de ${name}`,
    askFirst: 'Perguntar antes',
    shared: 'Compartilhado',
  },
  purposeOptions: {
    asksFirst: (owner: string | undefined): string => ` · pede antes a ${owner ?? 'seu dono'}`,
    notAllowed: ' · não permitido',
  },
  askPreset: {
    title: 'O que pode ser pedido',
    // The receiver may be a name, "você" or "o dono", so it opens the sentence: no preposition has to agree with it.
    note: (receiver: string): string =>
      `${receiver.charAt(0).toUpperCase()}${receiver.slice(1)} decide sobre as escritas (agendar, enviar, alterar, transacionar) na primeira vez: pode permiti-las uma vez, ou sempre dali em diante.`,
  },
};
