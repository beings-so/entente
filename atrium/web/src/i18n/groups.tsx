/**
 * Words of the organization and team pages: the list of organizations and a
 * single organization or team (people, agents, teams, access).
 */
import type { Group, Role } from '@/lib/api';

type GroupKind = Group['kind'];

/** "organization" or "team", inside a sentence. */
const enNoun = (kind: GroupKind): string => (kind === 'org' ? 'organization' : 'team');
/** "organização" or "equipe"; both feminine, so the articles below fit either. */
const ptNoun = (kind: GroupKind): string => (kind === 'org' ? 'organização' : 'equipe');

export const en = {
  demo: {
    title: 'Demo data',
    description:
      'A fictional company to show how Atrium works: an organization with four teams, eight people with an agent each, and relations of every kind between them. You own the organization; its people cannot sign in. Only operators see this.',
    counts: (people: number, agents: number, relations: number): string => `· ${people} people, ${agents} agents, ${relations} relations`,
    remove: 'Hold to remove the demo',
    removed: 'Removed',
    create: 'Create demo data',
  },
  /** A role as an option in a role picker. */
  roleOptions: { member: 'Member', admin: 'Admin', owner: 'Owner' } as Record<Role, string>,
  role: 'Role',
  groupsPage: {
    title: 'Organizations',
    intro:
      'An organization groups people and agents. Teams live inside it. Give a team or the whole organization access to an agent, and every member can use it while they are a member.',
    newLabel: 'New organization',
    newPlaceholder: 'Casa Verde',
    create: 'Create organization',
    loading: 'Loading organizations',
    emptyTitle: 'No organizations yet',
    emptyDescription: 'Create one, or open an invitation link someone sent you.',
  },
  groupPage: {
    missing: 'This group does not exist, or you are not a member.',
    loading: 'Loading group',
    youAre: (role: Role): string => `you are ${role === 'member' ? 'a' : 'an'} ${role}`,
    sections: 'Group sections',
    tabs: { people: 'People', agents: 'Agents', teams: 'Teams', profile: 'Profile', access: 'Access' },
    listedInDirectory: 'listed in the directory',
    peopleTitle: 'People',
    peopleDescription: (kind: GroupKind): string =>
      `Members can see the ${enNoun(kind)}'s agents and use what it has access to. Owners and admins decide for the ${enNoun(kind)}.`,
    agentsTitle: 'Agents',
    agentsDescription: (kind: GroupKind): string =>
      `Agents linked to the ${enNoun(kind)}. They are listed in its space and hold what it holds. A member's agent waits for an admin.`,
    teamsTitle: 'Teams',
    teamsDescription: 'Teams take members of the organization. Give a team access to an agent to share it with just those people.',
    memberBadge: 'member',
    noTeams: 'No teams yet.',
    holdsTitle: (kind: GroupKind): string => `What the ${enNoun(kind)} holds`,
    holdsDescription: (kind: GroupKind): string =>
      `Relations with the ${enNoun(kind)} as a side. Each member holds them in their own name while they are a member. Give access from an agent's page.`,
    holdsEmpty: (kind: GroupKind): string => `No relations yet. Open one of your agents and give this ${enNoun(kind)} access.`,
  },
  memberList: {
    nobody: 'Nobody yet.',
    yourAgent: 'your agent',
    memberAgent: 'agent of a member',
    invited: 'invited, waiting for them',
    askedToJoin: 'asked to join, waiting for an admin',
    leave: 'Leave',
  },
  addPeople: {
    title: 'Add people',
    teamsOnlyMembers: 'Teams only take members of the organization.',
    email: 'E-mail',
    emailDescription: 'Of someone who has signed in to Atrium.',
    invite: 'Invite',
    invited: 'Invited. They accept in Needs you.',
    linkTitle: 'Invitation link',
    linkDescription: (kind: GroupKind): string => `Anyone with the link can join the ${enNoun(kind)} for 7 days. Send it yourself.`,
    makeLink: 'Make a link',
    linkNote: 'Shown only now. Anyone who opens it while signed in can join.',
  },
  linkAgent: {
    label: 'Link one of your agents',
    placeholder: 'Pick an agent',
    link: 'Link',
  },
  newTeam: {
    label: 'New team',
    placeholder: 'Events',
    create: 'Create team',
  },
};

export const pt: typeof en = {
  demo: {
    title: 'Dados de demonstração',
    description:
      'Uma empresa fictícia para mostrar como o Atrium funciona: uma organização com quatro equipes, oito pessoas com um agente cada e relações de todos os tipos entre elas. A organização fica sua; as pessoas dela não podem entrar. Só operadores veem isto.',
    counts: (people: number, agents: number, relations: number): string => `· ${people} pessoas, ${agents} agentes, ${relations} relações`,
    remove: 'Segure para remover a demonstração',
    removed: 'Removida',
    create: 'Criar dados de demonstração',
  },
  roleOptions: { member: 'Membro', admin: 'Administrador', owner: 'Dono' },
  role: 'Função',
  groupsPage: {
    title: 'Organizações',
    intro:
      'Uma organização reúne pessoas e agentes. As equipes ficam dentro dela. Dê a uma equipe ou à organização inteira acesso a um agente, e cada membro pode usá-lo enquanto for membro.',
    newLabel: 'Nova organização',
    newPlaceholder: 'Casa Verde',
    create: 'Criar organização',
    loading: 'Carregando organizações',
    emptyTitle: 'Nenhuma organização ainda',
    emptyDescription: 'Crie uma ou abra um link de convite que alguém enviou a você.',
  },
  groupPage: {
    missing: 'Este grupo não existe, ou você não é membro dele.',
    loading: 'Carregando grupo',
    youAre: (role: Role): string => `você é ${{ owner: 'dono', admin: 'administrador', member: 'membro' }[role]}`,
    sections: 'Seções do grupo',
    tabs: { people: 'Pessoas', agents: 'Agentes', teams: 'Equipes', profile: 'Perfil', access: 'Acesso' },
    listedInDirectory: 'listada no diretório',
    peopleTitle: 'Pessoas',
    peopleDescription: (kind: GroupKind): string =>
      `Os membros veem os agentes da ${ptNoun(kind)} e usam aquilo a que ela tem acesso. Donos e administradores decidem pela ${ptNoun(kind)}.`,
    agentsTitle: 'Agentes',
    agentsDescription: (kind: GroupKind): string =>
      `Agentes vinculados à ${ptNoun(kind)}. Eles aparecem no espaço dela e têm o mesmo acesso que ela. O agente de um membro aguarda um administrador.`,
    teamsTitle: 'Equipes',
    teamsDescription: 'As equipes reúnem membros da organização. Dê a uma equipe acesso a um agente para compartilhá-lo só com essas pessoas.',
    memberBadge: 'membro',
    noTeams: 'Nenhuma equipe ainda.',
    holdsTitle: (kind: GroupKind): string => `O que a ${ptNoun(kind)} tem`,
    holdsDescription: (kind: GroupKind): string =>
      `Relações em que a ${ptNoun(kind)} é uma das partes. Cada membro as tem em seu próprio nome enquanto for membro. Dê acesso pela página de um agente.`,
    holdsEmpty: (kind: GroupKind): string => `Nenhuma relação ainda. Abra um dos seus agentes e dê acesso a esta ${ptNoun(kind)}.`,
  },
  memberList: {
    nobody: 'Ninguém ainda.',
    yourAgent: 'seu agente',
    memberAgent: 'agente de um membro',
    invited: 'convite enviado, aguardando resposta',
    askedToJoin: 'pediu para entrar, aguardando um administrador',
    leave: 'Sair',
  },
  addPeople: {
    title: 'Adicionar pessoas',
    teamsOnlyMembers: 'As equipes só aceitam membros da organização.',
    email: 'E-mail',
    emailDescription: 'De alguém que já entrou no Atrium.',
    invite: 'Convidar',
    invited: 'Convite enviado. A pessoa aceita em Precisa de você.',
    linkTitle: 'Link de convite',
    linkDescription: (kind: GroupKind): string => `Qualquer pessoa com o link pode entrar na ${ptNoun(kind)} durante 7 dias. Envie o link por conta própria.`,
    makeLink: 'Gerar link',
    linkNote: 'Mostrado só agora. Quem abrir o link com a sessão iniciada pode entrar.',
  },
  linkAgent: {
    label: 'Vincular um dos seus agentes',
    placeholder: 'Escolha um agente',
    link: 'Vincular',
  },
  newTeam: {
    label: 'Nova equipe',
    placeholder: 'Eventos',
    create: 'Criar equipe',
  },
};
