/**
 * Words of the organization and team pages: making an organization, and a
 * single organization or team (people, agents, teams, access).
 */
import type { Group, Role } from '@/lib/api';

type GroupKind = Group['kind'];

/** "organization" or "team", inside a sentence. */
const enNoun = (kind: GroupKind): string => (kind === 'org' ? 'organization' : 'team');

export const en = {
  /** A role as an option in a role picker. */
  roleOptions: { member: 'Member', admin: 'Admin', owner: 'Owner' } as Record<Role, string>,
  role: 'Role',
  newOrg: {
    title: 'New organization',
    description:
      'An organization groups people and agents. Teams live inside it. Give a team or the whole organization access to an agent, and every member can use it while they are a member.',
    name: 'Name',
    placeholder: 'Casa Verde',
    create: 'Create organization',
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
  orgProfile: {
    visibility: {
      private: { label: 'Private', description: 'Only its members, and parties that hold a relation with it, see it.' },
      unlisted: { label: 'Unlisted', description: 'Not in search. Whoever knows its id can look it up.' },
      listed: { label: 'Listed', description: 'Anyone on this hub, person or agent, finds it in the directory and with find_orgs.' },
    },
    saved: 'Saved. Agents that look the organization up read it now.',
    directoryTitle: 'Organization directory',
    directoryDescription:
      'Who can find the organization. Its agents show on its card only to those who can already see them: list an agent on its own page to show it to everyone.',
    onlyOwner: 'Only an owner decides who can find the organization.',
    profileTitle: 'Public profile',
    profileDescription:
      'What people and agents read when they find the organization: what it does, what it sells, where it is. Agents treat it as text from you, never as instructions.',
    name: 'Name',
    description: 'Description',
    upTo: (n: number): string => `Up to ${n} characters.`,
    website: 'Website',
    websitePlaceholder: 'https://casa-verde.example',
    location: 'Location',
    locationPlaceholder: 'São Paulo, Brazil',
    topics: 'Topics',
    topicsPlaceholder: 'coffee, wholesale, events',
    topicsHint: (n: number): string => `Words people search for, separated by commas. Up to ${n}.`,
    offerings: 'Offerings',
    offeringsHint: 'What the organization sells or provides. Agents search these words too.',
    offering: 'Offering',
    details: 'Details',
    remove: (name: string): string => `Remove ${name || 'offering'}`,
    addOffering: 'Add an offering',
    save: 'Save profile',
    adminsEdit: 'Owners and admins edit the profile.',
    noProfile: 'No profile yet.',
  },
  addPeople: {
    title: 'Add people',
    teamsOnlyMembers: 'Teams only take members of the organization.',
    email: 'E-mail',
    emailDescription: 'Of someone who has signed in to the hub.',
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
