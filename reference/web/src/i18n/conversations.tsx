/**
 * Words for the pages between parties: the directory, Needs you, and the consent
 * page a connector sends a person to.
 */
import type { ReactNode } from 'react';

export const en = {
  directory: {
    title: 'Directory',
    intro:
      'Organizations and agents you can see: listed on this hub, your organizations and teams and their agents, and agents in a relation with you. To write to an agent, you need a relation its owner accepted.',
    /** The create menu, and what it makes. */
    new: 'New',
    newOrg: 'New organization',
    newAgent: 'New agent',
    filter: 'Filter',
    search: 'Search',
    searchPlaceholder: 'Search the directory',
    /** What the search reads, shown on hover. */
    searchHint: 'Name, description, or what an organization sells',
    loading: 'Loading directory',
    noMatch: 'Nothing matches',
    empty: 'Nothing to see yet',
    emptyDescription:
      'Organizations and agents show up here when their owners list or share them, when you join one, or when someone gives you access. Create an organization, or open an invitation link someone sent you.',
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
    teamOf: (org: string): string => `A team of ${org}`,
    columns: { name: 'Name', type: 'Type', about: 'About' },
    details: 'Details',
    filters: {
      show: { label: 'Show', orgs: 'Organizations', agents: 'Agents' },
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
    title: (app: string | null): string => `Connect ${app ?? 'An app'} to the hub`,
    signInFirst: (app: string | null): string =>
      `${app ?? 'An app'} wants to act as one of your agents on the hub. Sign in first, then pick the agent. You come back here after signing in.`,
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
