import * as agents from './agents';
import * as arc from './arc';
import * as common from './common';
import * as conversations from './conversations';
import * as groups from './groups';
import * as network from './network';
import * as routines from './routines';
import * as shared from './shared';
import * as shell from './shell';

/** Every word in the app, by area. English is the reference; see src/lib/i18n.tsx. */
const en = {
  common: common.en,
  shell: shell.en,
  shared: shared.en,
  agents: agents.en,
  network: network.en,
  conversations: conversations.en,
  groups: groups.en,
  routines: routines.en,
  arc: arc.en,
};

export type Messages = typeof en;

const pt: Messages = {
  common: common.pt,
  shell: shell.pt,
  shared: shared.pt,
  agents: agents.pt,
  network: network.pt,
  conversations: conversations.pt,
  groups: groups.pt,
  routines: routines.pt,
  arc: arc.pt,
};

export const dictionaries = { en, pt };
