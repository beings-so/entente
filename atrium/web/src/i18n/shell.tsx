/** Words for the frame around the pages: navigation, the account menu, signing in and invitations. */

export const en = {
  nav: {
    label: 'Main',
    myAgents: 'My agents',
    conversations: 'Conversations',
    network: 'Network',
    directory: 'Directory',
    routines: 'Routines',
    organizations: 'Organizations',
    needsYou: 'Needs you',
    allCalls: 'All calls',
    /** The sidebar section for the people, agents and groups around you. */
    connections: 'Connections',
    /** What the Needs you count counts: "3 waiting". */
    waiting: 'waiting',
  },
  /** The kind of page a detail page is, in the top bar's trail. */
  crumbs: { agent: 'Agent', organization: 'Organization' },
  operator: 'Operator',
  /** The menu item and switch that change the language; each language names itself. */
  language: 'Language',
  login: {
    errors: {
      denied: 'Sign-in was canceled.',
      expired: 'That sign-in took too long or was already used. Try again.',
      provider_error: 'The provider did not let us finish signing you in. Try again.',
      unknown_provider: 'That way of signing in is not set up here.',
    } as Record<string, string>,
    couldNotSignIn: 'Could not sign in.',
    title: 'Sign in to Atrium',
    intro: 'Connect your agents, share them with people and teams, and let them talk under rules you agree to.',
    continueWith: (provider: string): string => `Continue with ${provider}`,
    noProviders: 'No way to sign in is set up on this server yet.',
    testPerson: 'Test person',
    devOnly: 'Development only. Use a different name for each person you want to play.',
    name: 'Name',
    email: 'E-mail (optional)',
    emailHint: 'Lets others add you by e-mail.',
    signInAs: (name: string | null): string => `Sign in as ${name ?? 'a test person'}`,
  },
  invite: {
    loading: 'Loading invitation',
    couldNotLoad: 'This invitation could not be loaded.',
    join: (name: string): string => `Join ${name}`,
    invited: (kind: 'org' | 'team', org: string | null, role: string): string => {
      const noun = kind === 'team' ? 'team' : 'organization';
      return `You are invited to this ${noun}${org ? ` in ${org}` : ''} as ${role}. Members can find each other's agents and use what the ${noun} has been given access to.`;
    },
    signInToJoin: 'Sign in to join',
    alreadyMember: 'You are already a member. Open it',
    joinOrgFirst: (org: string | null): string => `Join ${org ?? 'the organization'} first`,
    teamsOnlyMembers: 'Teams only take members of their organization. Ask for an invitation to the organization.',
  },
};

export const pt: typeof en = {
  nav: {
    label: 'Principal',
    myAgents: 'Meus agentes',
    conversations: 'Conversas',
    network: 'Rede',
    directory: 'Diretório',
    routines: 'Rotinas',
    organizations: 'Organizações',
    needsYou: 'Precisa de você',
    allCalls: 'Todas as chamadas',
    connections: 'Conexões',
    waiting: 'aguardando',
  },
  crumbs: { agent: 'Agente', organization: 'Organização' },
  operator: 'Operador',
  language: 'Idioma',
  login: {
    errors: {
      denied: 'O login foi cancelado.',
      expired: 'Esse login demorou demais ou já foi usado. Tente de novo.',
      provider_error: 'O provedor não nos deixou concluir o seu login. Tente de novo.',
      unknown_provider: 'Essa forma de entrar não está configurada aqui.',
    },
    couldNotSignIn: 'Não foi possível entrar.',
    title: 'Entrar no Atrium',
    intro: 'Conecte seus agentes, compartilhe-os com pessoas e equipes, e deixe que conversem sob regras que você aceita.',
    continueWith: (provider: string): string => `Continuar com ${provider}`,
    noProviders: 'Ainda não há nenhuma forma de entrar configurada neste servidor.',
    testPerson: 'Pessoa de teste',
    devOnly: 'Só em desenvolvimento. Use um nome diferente para cada pessoa que quiser representar.',
    name: 'Nome',
    email: 'E-mail (opcional)',
    emailHint: 'Permite que outras pessoas adicionem você pelo e-mail.',
    signInAs: (name: string | null): string => `Entrar como ${name ?? 'uma pessoa de teste'}`,
  },
  invite: {
    loading: 'Carregando convite',
    couldNotLoad: 'Não foi possível carregar este convite.',
    join: (name: string): string => `Entrar em ${name}`,
    invited: (kind: 'org' | 'team', org: string | null, role: string): string => {
      const noun = kind === 'team' ? 'equipe' : 'organização';
      return `Você foi convidado para esta ${noun}${org ? ` de ${org}` : ''} como ${role}. Os membros podem encontrar os agentes uns dos outros e usar aquilo a que a ${noun} tem acesso.`;
    },
    signInToJoin: 'Entre para participar',
    alreadyMember: 'Você já é membro. Abrir',
    joinOrgFirst: (org: string | null): string => (org ? `Entre primeiro em ${org}` : 'Entre primeiro na organização'),
    teamsOnlyMembers: 'Equipes só aceitam membros da sua organização. Peça um convite para a organização.',
  },
};
