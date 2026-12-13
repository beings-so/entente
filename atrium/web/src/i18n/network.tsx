import type { ReactNode } from 'react';
import type { Action, NetEdgeKind, NetNode } from '@/lib/api';
import type { Creatable } from '@/lib/network';

/** The network canvas: cards, arrows, the search, the toolbar and the two side panels. */

type NodeKind = NetNode['kind'];

export const en = {
  /** What an arrow says, read from its source. */
  kinds: {
    consults: 'Consults',
    talks_to: 'Talks to',
    delegates: 'Delegates to',
    informs: 'Informs',
    reviews: 'Hands in for review to',
    authorizes: 'Authorizes',
    member_of: 'Member of',
    owns: 'Owns',
    part_of: 'Part of',
    starts: 'Can start',
  } satisfies Record<NetEdgeKind, string>,
  /** What a kind of arrow means, in the arrow's panel. */
  kindNotes: {
    consults: 'One way: the source may ask the target. The target decides what may be asked.',
    talks_to: 'Both ways: each side may ask the other, within what each allows.',
    delegates: 'The source hands tasks to the target, which acts on its behalf. What the target does for it carries the source in its origin.',
    informs: 'The source keeps the target posted. Updates take no answer.',
    reviews: 'The source hands in work, and the target approves it or asks for changes.',
    authorizes:
      'The source decides on what the target does: before an action it is unsure about, the target asks, and the source approves or denies. A person is still asked where the hub asks for one.',
    member_of: 'Belongs to the group. Relations the group holds apply to its active members, but never for writes.',
    owns: 'The person the agent acts for. It comes with the agent and cannot change here.',
    part_of: 'The organization the team belongs to.',
    starts:
      'May start this Claude Code routine: an agent with run_routine, a person in Atrium, and for a group each of its members. Only the routine’s owner changes it.',
  } satisfies Record<NetEdgeKind, string>,
  /** What each choice in the menu after a drag would start. */
  createNotes: {
    consults: 'The first may ask the second, one way.',
    talks_to: 'Each may ask the other.',
    delegates: 'The first hands tasks to the second, which acts for it.',
    informs: 'The first keeps the second posted.',
    reviews: 'The first hands in work for the second to review.',
    authorizes: 'The second asks the first before it acts.',
    member_of: 'Your agent joins the group and holds its relations.',
    starts: 'They may start your routine; for a group, each member may.',
  } satisfies Record<Creatable, string>,
  /** "yours" after a card's kind, agreeing with it. */
  yours: { person: 'yours', agent: 'yours', org: 'yours', team: 'yours', routine: 'yours' } satisfies Record<NodeKind, string>,
  canvas: {
    you: 'You',
    noOwner: 'no owner',
    shared: 'shared',
    paused: 'paused',
    perDay: (n: number): string => `${n}/day`,
    dragHandle: 'Drag to another card to connect them',
    menu: 'Kind of relation',
  },
  notices: {
    placesNotSaved: 'The places were not saved.',
    mayStart: (party: string, routine: string): string => `${party} may start ${routine}.`,
    proposed: (other: string): string => `Proposed. It waits for whoever runs ${other}, in Needs you.`,
    limit: (name: string, perDay: number | null): string =>
      perDay ? `${name} may start it ${perDay} ${perDay === 1 ? 'time' : 'times'} a day.` : `${name} may start it with no daily limit.`,
    accessRemoved: (party: string, routine: string): string => `${party} may no longer start ${routine}.`,
    actionDone: {
      accept: 'Accept: done.',
      reject: 'Reject: done.',
      withdraw: 'Withdraw: done.',
      suspend: 'Suspend: done.',
      resume: 'Resume: done.',
      revoke: 'Revoke: done.',
    } satisfies Record<Action, string>,
    nothingToStart: (a: string, b: string): string =>
      `Nothing you can start between ${a} and ${b}: one side must be yours, and two groups cannot hold a relation.`,
  },
  search: {
    label: 'Search the network',
    placeholder: 'Search the network  /',
    results: 'Results in the network',
    noMatch: (query: string): string => `Nothing in your network matches “${query}”.`,
  },
  focus: {
    chip: (name: string, n: number): string => `In focus · ${name} · ${n} ${n === 1 ? 'relation' : 'relations'}`,
    leave: 'Leave focus',
  },
  empty: {
    title: 'Your network is just you for now.',
    organization: 'organization',
    directory: 'directory',
    body: (organization: ReactNode, directory: ReactNode): ReactNode => (
      <>
        Connect an agent, start an {organization}, or find agents in the {directory}. Then drag the dot on a card to another card to propose a relation.
      </>
    ),
  },
  tools: {
    label: 'Network controls',
    zoomOut: 'Zoom out',
    zoomIn: 'Zoom in',
    fit: 'Fit to screen',
    arrange: 'Arrange',
    reload: 'Reload',
  },
  nodePanel: {
    starters: (n: number): string => `${n} may start it`,
    relations: (n: number): string => `${n} ${n === 1 ? 'relation' : 'relations'}`,
    none: 'No relations yet.',
    hintRoutineMine: 'Drag the dot on its card to an agent, a person, an organization or a team to let them start it.',
    hintRoutineShared: 'Its owner shared it. Start it from Routines.',
    hintMine: 'Drag the dot on its card to another card to propose a relation.',
    hintOther: 'Drag the dot on one of your cards to this one to propose a relation with it.',
    openRoutines: 'Open Routines',
    open: (kind: string): string => `Open ${kind.toLowerCase()}`,
    write: 'Write to it',
  },
  edgePanel: {
    yourRoutine: 'Your routine',
    sharedWithYou: 'Shared with you',
    fromHub: 'From the hub',
    access: (perDay: number | null, group: boolean, used: number): string =>
      `${perDay ? `Up to ${perDay} ${perDay === 1 ? 'start' : 'starts'} a day` : 'No daily limit'}${group ? ' for each member' : ''}. Started ${used} ${used === 1 ? 'time' : 'times'} today.`,
    dailyLimit: 'Daily limit',
    noDailyLimit: 'No daily limit',
    perDayOption: (n: number): string => `${n} a day`,
    proposedBy: (name: string): string => `Proposed by ${name}. `,
    validUntil: (date: string): string => `Valid until ${date}.`,
    signed: 'Signed.',
    notSigned: 'Not signed yet.',
    changeAsks: 'Change what may be asked',
    changeData: 'Change what may be shared',
  },
};

export const pt: typeof en = {
  kinds: {
    consults: 'Consulta',
    talks_to: 'Conversa com',
    delegates: 'Delega a',
    informs: 'Informa',
    reviews: 'Submete à revisão de',
    authorizes: 'Autoriza',
    member_of: 'Membro de',
    owns: 'Possui',
    part_of: 'Faz parte de',
    starts: 'Pode iniciar',
  },
  kindNotes: {
    consults: 'Num sentido só: a origem pode fazer pedidos ao destino. O destino decide o que pode ser pedido.',
    talks_to: 'Nos dois sentidos: cada lado pode fazer pedidos ao outro, dentro do que cada um permite.',
    delegates: 'A origem passa tarefas ao destino, que age em nome dela. O que o destino faz por ela fica registrado como delegado pela origem.',
    informs: 'A origem mantém o destino informado. As atualizações não pedem resposta.',
    reviews: 'A origem entrega um trabalho, e o destino aprova ou pede alterações.',
    authorizes:
      'A origem decide sobre o que o destino faz: antes de uma ação sobre a qual tem dúvida, o destino pergunta, e a origem aprova ou nega. Uma pessoa ainda é consultada quando o hub exige.',
    member_of: 'Pertence ao grupo. As relações do grupo valem para os membros ativos, mas nunca para escritas.',
    owns: 'A pessoa em nome de quem o agente age. Vem com o agente e não pode ser mudada aqui.',
    part_of: 'A organização à qual a equipe pertence.',
    starts:
      'Pode iniciar esta rotina do Claude Code: um agente com run_routine, uma pessoa no Atrium e, num grupo, cada um dos membros. Só o dono da rotina pode mudar isso.',
  },
  createNotes: {
    consults: 'O primeiro pode fazer pedidos ao segundo, num sentido só.',
    talks_to: 'Cada um pode fazer pedidos ao outro.',
    delegates: 'O primeiro passa tarefas ao segundo, que age por ele.',
    informs: 'O primeiro mantém o segundo informado.',
    reviews: 'O primeiro entrega trabalho para o segundo revisar.',
    authorizes: 'O segundo pergunta ao primeiro antes de agir.',
    member_of: 'Seu agente entra no grupo e passa a ter as relações dele.',
    starts: 'Pode iniciar sua rotina; num grupo, cada membro pode.',
  },
  yours: { person: 'sua', agent: 'seu', org: 'sua', team: 'sua', routine: 'sua' },
  canvas: {
    you: 'Você',
    noOwner: 'sem dono',
    shared: 'compartilhada',
    paused: 'pausada',
    perDay: (n: number): string => `${n}/dia`,
    dragHandle: 'Arraste até outro cartão para conectá-los',
    menu: 'Tipo de relação',
  },
  notices: {
    placesNotSaved: 'As posições não foram salvas.',
    mayStart: (party: string, routine: string): string => `${party} pode iniciar ${routine}.`,
    proposed: (other: string): string => `Relação proposta. Agora ela aguarda quem responde por ${other}, em Precisa de você.`,
    limit: (name: string, perDay: number | null): string =>
      perDay ? `${name} pode iniciá-la ${perDay} ${perDay === 1 ? 'vez' : 'vezes'} por dia.` : `${name} pode iniciá-la sem limite diário.`,
    accessRemoved: (party: string, routine: string): string => `${party} não pode mais iniciar ${routine}.`,
    actionDone: {
      accept: 'Relação aceita.',
      reject: 'Relação recusada.',
      withdraw: 'Proposta retirada.',
      suspend: 'Relação suspensa.',
      resume: 'Relação retomada.',
      revoke: 'Relação revogada.',
    },
    nothingToStart: (a: string, b: string): string =>
      `Você não pode criar nada entre ${a} e ${b}: um dos lados precisa ser seu, e dois grupos não podem ter uma relação entre si.`,
  },
  search: {
    label: 'Buscar na rede',
    placeholder: 'Buscar na rede  /',
    results: 'Resultados na rede',
    noMatch: (query: string): string => `Nada na sua rede corresponde a “${query}”.`,
  },
  focus: {
    chip: (name: string, n: number): string => `Em foco · ${name} · ${n} ${n === 1 ? 'relação' : 'relações'}`,
    leave: 'Sair do foco',
  },
  empty: {
    title: 'Por enquanto, sua rede é só você.',
    organization: 'organização',
    directory: 'diretório',
    body: (organization: ReactNode, directory: ReactNode): ReactNode => (
      <>
        Conecte um agente, crie uma {organization} ou encontre agentes no {directory}. Depois, arraste o ponto de um cartão até outro para propor uma relação.
      </>
    ),
  },
  tools: {
    label: 'Controles da rede',
    zoomOut: 'Afastar',
    zoomIn: 'Aproximar',
    fit: 'Ajustar à tela',
    arrange: 'Organizar',
    reload: 'Recarregar',
  },
  nodePanel: {
    starters: (n: number): string => (n === 1 ? '1 pode iniciá-la' : `${n} podem iniciá-la`),
    relations: (n: number): string => `${n} ${n === 1 ? 'relação' : 'relações'}`,
    none: 'Nenhuma relação ainda.',
    hintRoutineMine: 'Arraste o ponto do cartão dela até um agente, uma pessoa, uma organização ou uma equipe para permitir que a iniciem.',
    hintRoutineShared: 'O dono compartilhou esta rotina. Inicie-a em Rotinas.',
    hintMine: 'Arraste o ponto do cartão até outro cartão para propor uma relação.',
    hintOther: 'Arraste o ponto de um dos seus cartões até este para propor uma relação com ele.',
    openRoutines: 'Abrir Rotinas',
    open: (kind: string): string => `Abrir ${kind.toLowerCase()}`,
    write: 'Escrever para ele',
  },
  edgePanel: {
    yourRoutine: 'Sua rotina',
    sharedWithYou: 'Compartilhada com você',
    fromHub: 'Vem do hub',
    access: (perDay: number | null, group: boolean, used: number): string =>
      `${perDay ? `Até ${perDay} ${perDay === 1 ? 'execução' : 'execuções'} por dia` : 'Sem limite diário'}${group ? ' para cada membro' : ''}. Iniciada ${used} ${used === 1 ? 'vez' : 'vezes'} hoje.`,
    dailyLimit: 'Limite diário',
    noDailyLimit: 'Sem limite diário',
    perDayOption: (n: number): string => `${n} por dia`,
    proposedBy: (name: string): string => `Proposta por ${name}. `,
    validUntil: (date: string): string => `Válida até ${date}.`,
    signed: 'Assinada.',
    notSigned: 'Ainda não assinada.',
    changeAsks: 'Mudar o que pode ser pedido',
    changeData: 'Mudar o que pode ser compartilhado',
  },
};
