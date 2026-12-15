/** Words for the frame around the pages: navigation, the account menu, signing in and invitations. */

export const en = {
  nav: {
    label: 'Main',
    myAgents: 'My agents',
    directory: 'Directory',
    needsYou: 'Needs you',
    allCalls: 'All calls',
    /** The sidebar section for the people, agents and groups around you. */
    connections: 'Connections',
    /** What the Needs you count counts: "3 waiting". */
    waiting: 'waiting',
  },
  /** The kind of page a detail page is, in the top bar's trail. */
  crumbs: { agent: 'Agent', organization: 'Organization' },
  /** The i beside the trail that says what the page is for. */
  about: 'About this page',
  operator: 'Operator',
  login: {
    errors: {
      denied: 'Sign-in was canceled.',
      expired: 'That sign-in took too long or was already used. Try again.',
      provider_error: 'The provider did not let us finish signing you in. Try again.',
      unknown_provider: 'That way of signing in is not set up here.',
    } as Record<string, string>,
    couldNotSignIn: 'Could not sign in.',
    title: 'Sign in to the hub',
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
