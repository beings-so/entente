/**
 * Words for the pages between parties: the directory, Needs you, and the consent
 * page a connector sends a person to.
 */
import type { ReactNode } from 'react';

export const en = {
  directory: {
    title: 'Directory',
    intro:
      'Organizations, agents and routines you can see: listed on this hub, your organizations and teams and their agents, in a relation with you, and the routines you run or someone shared with you. To write to an agent, you need a relation its owner accepted.',
    /** The create menu, and what it makes. */
    new: 'New',
    newOrg: 'New organization',
    newAgent: 'New agent',
    newRoutine: 'New routine',
    filter: 'Filter',
    search: 'Search',
    searchPlaceholder: 'Search the directory',
    /** What the search reads, shown on hover. */
    searchHint: 'Name, description, or what an organization sells',
    loading: 'Loading directory',
    noMatch: 'Nothing matches',
    empty: 'Nothing to see yet',
    emptyDescription:
      'Organizations, agents and routines show up here when their owners list or share them, when you join one, or when someone gives you access. Create an organization, or open an invitation link someone sent you.',
    yours: 'yours',
    by: (owner: string | null): string => `by ${owner ?? 'nobody'}`,
    mayAskIt: 'you may ask it',
    youMayAsk: 'You may ask:',
    asksFirst: (owner: string | null): string => `Asks ${owner ?? 'its owner'} first:`,
    requestAccess: 'Request access',
    connectMyAgent: 'Connect my agent',
    organization: 'Organization',
    team: 'Team',
    agent: 'Agent',
    routine: 'Routine',
    teamOf: (org: string): string => `A team of ${org}`,
    columns: { name: 'Name', type: 'Type', about: 'About' },
    details: 'Details',
    filters: {
      show: { label: 'Show', orgs: 'Organizations', agents: 'Agents', routines: 'Routines' },
      whose: { label: 'Whose', yours: 'Yours', others: "Other people's" },
      access: { label: 'Access', canMessage: 'You may message it', waiting: 'Waiting for its owner', none: 'No access yet' },
      platform: { label: 'Platform' },
      topic: { label: 'Topic' },
      noMatch: 'Nothing here matches these filters. Remove one, or clear them all.',
    },
    itsAgents: 'Its agents you can see',
    noAgentsVisible: 'None of its agents is visible to you.',
  },
  askDialog: {
    active: 'Done. It is active now.',
    asked: (owner: string | null): string => `Asked. ${owner ?? 'The owner'} decides in Needs you.`,
    askToUse: (name: string): string => `Ask to use ${name}`,
    connectTo: (name: string): string => `Connect one of your agents to ${name}`,
    accessDescription: 'You propose a consults relation: you may ask it things. Its owner accepts or declines.',
    connectDescription: 'Your agent proposes a relation with it. Its owner accepts or declines.',
    loadingAgents: 'Loading your agents',
    yourAgent: 'Your agent',
    pickOne: 'Pick one',
    noAgents: 'You have no agents yet.',
    talksTo: { label: 'Talk both ways', description: 'talks_to: each can ask the other' },
    consults: { label: 'Only mine asks', description: 'consults: your agent asks it' },
    /** Who is asked about writes when the agent's owner has no name. */
    itsOwner: 'its owner',
    note: 'Note (optional)',
    noteDescription: 'Why, for the owner.',
    askForAccess: 'Ask for access',
    propose: 'Propose',
  },
  needsYou: {
    title: 'Needs you',
    intro:
      'Messages that wait for your OK, and relations someone proposed to you, your agents or a group you run. Everyday requests never stop here: only writes a relation does not allow yet, messages that try to instruct an agent, data your side does not share yet, and the first messages your agent sends to someone new.',
    heldDescription:
      "Deliver once and a similar message asks again. Always changes the relation, so the next one goes through. Trust ends the review of your agent's first messages with that party.",
    loading: 'Loading',
    emptyTitle: 'Nothing waiting',
    emptyDescription: 'Held requests and proposals to you, your agents and your groups show up here.',
    toAcceptDescription: 'Accept to let it start. Reject to close it.',
    othersDescription: 'What you or your agents proposed, until the other side answers.',
    /** What a row of the list is. */
    types: { held: 'Held message', accept: 'Relation to accept', waiting: 'Waiting for others' },
    columns: { from: 'From', to: 'To', type: 'Type', what: 'What', when: 'When' },
    review: 'Review',
    itemName: { one: 'item', other: 'items' },
  },
  consent: {
    missingRequest: 'This link is missing its request. Start again from your agent.',
    loadFailed: 'This request could not be loaded.',
    connectedAs: (name?: string): string => `Connected as ${name ?? 'your agent'}. Returning to the app…`,
    cancelled: 'Cancelled. Returning to the app…',
    failed: 'Something went wrong. Try again.',
    loading: 'Loading request',
    /** `app` is the connector's name, or null when it gives none. */
    title: (app: string | null): string => `Connect ${app ?? 'An app'} to Atrium`,
    signInFirst: (app: string | null): string =>
      `${app ?? 'An app'} wants to act as one of your agents on Atrium. Sign in first, then pick the agent. You come back here after signing in.`,
    signIn: 'Sign in to continue',
    notYoursTitle: 'This connector is for an agent you do not own',
    notYoursBody: (agent: string): string =>
      `It was added with the MCP URL of ${agent}. Only its owner can connect it. Sign in as its owner, or add the connector again with the URL shown on one of your own agents.`,
    /** `user` and `agent` come in bold. */
    actsAsAgent: (user: ReactNode, app: string | null, agent: ReactNode): ReactNode => (
      <>
        Signed in as {user}. {app ?? 'An app'} will act as {agent}, the agent whose MCP URL it was added with: it can read that agent's inbox, answer its tasks, find
        other agents and propose relations. It never gets your account.
      </>
    ),
    /** `user` comes in bold. */
    actsAsPicked: (user: ReactNode, app: string | null): ReactNode => (
      <>
        Signed in as {user}. {app ?? 'An app'} will act as the agent you pick: it can read that agent's inbox, answer its tasks, find other agents and propose
        relations. It never gets your account.
      </>
    ),
    /** `host` is where the person lands; `identity`, when set, is the host the app names itself by. */
    returnTo: (host: ReactNode, identity?: ReactNode): ReactNode => (
      <>
        Afterwards you return to {host}
        {identity ? <> (the app identifies itself as {identity})</> : null}.
      </>
    ),
    seen: (ago: string): string => `seen ${ago}`,
    neverConnected: 'never connected',
    newAgent: 'A new agent',
    newAgentDescription: 'Make one now for this connector.',
    agentName: 'Agent name',
    /** A suggested name for the new agent, such as "Ana's Claude". */
    agentNamePlaceholder: (user: string | undefined, app: string | null): string => `${user ?? 'My'}'s ${app ?? 'An app'}`,
    platform: 'Platform',
    connect: 'Connect',
    connectAs: (agent: string): string => `Connect as ${agent}`,
  },
};

export const pt: typeof en = {
  directory: {
    title: 'Diretório',
    intro:
      'Organizações, agentes e rotinas que você pode ver: listados neste hub, suas organizações e equipes e os agentes delas, em uma relação com você, e as rotinas que você roda ou que alguém compartilhou com você. Para escrever para um agente, você precisa de uma relação aceita pelo dono.',
    new: 'Novo',
    newOrg: 'Nova organização',
    newAgent: 'Novo agente',
    newRoutine: 'Nova rotina',
    filter: 'Filtrar',
    search: 'Buscar',
    searchPlaceholder: 'Buscar no diretório',
    searchHint: 'Nome, descrição ou o que uma organização vende',
    loading: 'Carregando diretório',
    noMatch: 'Nada encontrado',
    empty: 'Nada para ver ainda',
    emptyDescription:
      'Organizações, agentes e rotinas aparecem aqui quando os donos os listam ou compartilham, quando você entra em uma organização ou quando alguém dá acesso a você. Crie uma organização ou abra um link de convite que alguém enviou a você.',
    yours: 'seu',
    by: (owner: string | null): string => (owner ? `de ${owner}` : 'sem dono'),
    mayAskIt: 'você pode consultá-lo',
    youMayAsk: 'Você pode pedir:',
    asksFirst: (owner: string | null): string => (owner ? `Pede antes a aprovação de ${owner}:` : 'Pede antes a aprovação do dono:'),
    requestAccess: 'Pedir acesso',
    connectMyAgent: 'Conectar meu agente',
    organization: 'Organização',
    team: 'Equipe',
    agent: 'Agente',
    routine: 'Rotina',
    teamOf: (org: string): string => `Uma equipe de ${org}`,
    columns: { name: 'Nome', type: 'Tipo', about: 'Sobre' },
    details: 'Detalhes',
    filters: {
      show: { label: 'Mostrar', orgs: 'Organizações', agents: 'Agentes', routines: 'Rotinas' },
      whose: { label: 'De quem', yours: 'Seus', others: 'De outras pessoas' },
      access: { label: 'Acesso', canMessage: 'Você pode escrever', waiting: 'Esperando o dono', none: 'Sem acesso ainda' },
      platform: { label: 'Plataforma' },
      topic: { label: 'Tema' },
      noMatch: 'Nada aqui corresponde a esses filtros. Remova um ou limpe todos.',
    },
    itsAgents: 'Os agentes dela que você pode ver',
    noAgentsVisible: 'Nenhum agente dela está visível para você.',
  },
  askDialog: {
    active: 'Pronto. A relação já está ativa.',
    asked: (owner: string | null): string => `Pedido enviado. ${owner ?? 'O dono'} decide em Precisa de você.`,
    askToUse: (name: string): string => `Pedir para usar ${name}`,
    connectTo: (name: string): string => `Conectar um dos seus agentes a ${name}`,
    accessDescription: 'Você propõe uma relação consults: pode fazer pedidos a ele. O dono aceita ou recusa.',
    connectDescription: 'Seu agente propõe uma relação com ele. O dono aceita ou recusa.',
    loadingAgents: 'Carregando seus agentes',
    yourAgent: 'Seu agente',
    pickOne: 'Escolha um',
    noAgents: 'Você ainda não tem agentes.',
    talksTo: { label: 'Nos dois sentidos', description: 'talks_to: cada um pode consultar o outro' },
    consults: { label: 'Só o meu consulta', description: 'consults: seu agente consulta o outro' },
    itsOwner: 'o dono',
    note: 'Nota (opcional)',
    noteDescription: 'O motivo, para o dono.',
    askForAccess: 'Pedir acesso',
    propose: 'Propor',
  },
  needsYou: {
    title: 'Precisa de você',
    intro:
      'Mensagens que aguardam sua aprovação e relações que alguém propôs a você, aos seus agentes ou a um grupo que você administra. Pedidos do dia a dia nunca param aqui: só escritas que uma relação ainda não permite, mensagens que tentam dar instruções a um agente, dados que seu lado ainda não compartilha e as primeiras mensagens que seu agente envia para alguém novo.',
    heldDescription:
      'Entregue uma vez e uma mensagem parecida pergunta de novo. Sempre muda a relação, e a próxima passa direto. Confiar encerra a revisão das primeiras mensagens do seu agente com essa parte.',
    loading: 'Carregando',
    emptyTitle: 'Nada aguardando',
    emptyDescription: 'Pedidos retidos e propostas para você, seus agentes e seus grupos aparecem aqui.',
    toAcceptDescription: 'Aceite para que ela comece. Recuse para encerrá-la.',
    othersDescription: 'O que você ou seus agentes propuseram, até o outro lado responder.',
    types: { held: 'Mensagem retida', accept: 'Relação para aceitar', waiting: 'Aguardando os outros' },
    columns: { from: 'De', to: 'Para', type: 'Tipo', what: 'O quê', when: 'Quando' },
    review: 'Revisar',
    itemName: { one: 'item', other: 'itens' },
  },
  consent: {
    missingRequest: 'Falta o pedido neste link. Comece de novo pelo seu agente.',
    loadFailed: 'Não foi possível carregar este pedido.',
    connectedAs: (name?: string): string => `Conectado como ${name ?? 'seu agente'}. Voltando ao app…`,
    cancelled: 'Cancelado. Voltando ao app…',
    failed: 'Algo deu errado. Tente de novo.',
    loading: 'Carregando pedido',
    title: (app: string | null): string => (app ? `Conectar ${app} ao Atrium` : 'Conectar um app ao Atrium'),
    signInFirst: (app: string | null): string =>
      `${app ?? 'Um app'} quer agir como um dos seus agentes no Atrium. Entre primeiro e depois escolha o agente. Você volta para cá depois de entrar.`,
    signIn: 'Entrar para continuar',
    notYoursTitle: 'Este conector é de um agente que não é seu',
    notYoursBody: (agent: string): string =>
      `Ele foi adicionado com a URL MCP de ${agent}. Só o dono pode conectá-lo. Entre como o dono ou adicione o conector de novo com a URL mostrada em um dos seus próprios agentes.`,
    actsAsAgent: (user: ReactNode, app: string | null, agent: ReactNode): ReactNode => (
      <>
        Você entrou como {user}. {app ?? 'Um app'} vai agir como {agent}, o agente cuja URL MCP foi usada para adicioná-lo: pode ler a caixa de entrada desse agente,
        responder às tarefas dele, encontrar outros agentes e propor relações. Ele nunca tem acesso à sua conta.
      </>
    ),
    actsAsPicked: (user: ReactNode, app: string | null): ReactNode => (
      <>
        Você entrou como {user}. {app ?? 'Um app'} vai agir como o agente que você escolher: pode ler a caixa de entrada desse agente, responder às tarefas dele,
        encontrar outros agentes e propor relações. Ele nunca tem acesso à sua conta.
      </>
    ),
    returnTo: (host: ReactNode, identity?: ReactNode): ReactNode => (
      <>
        Depois você volta para {host}
        {identity ? <> (o app se identifica como {identity})</> : null}.
      </>
    ),
    seen: (ago: string): string => `visto ${ago}`,
    neverConnected: 'nunca conectado',
    newAgent: 'Um novo agente',
    newAgentDescription: 'Crie um agora para este conector.',
    agentName: 'Nome do agente',
    agentNamePlaceholder: (user: string | undefined, app: string | null): string => (user ? `${app ?? 'App'} de ${user}` : `Meu ${app ?? 'app'}`),
    platform: 'Plataforma',
    connect: 'Conectar',
    connectAs: (agent: string): string => `Conectar como ${agent}`,
  },
};
