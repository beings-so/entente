import * as agents from './agents';
import * as arc from './arc';
import * as common from './common';
import * as conversations from './conversations';
import * as groups from './groups';
import * as shared from './shared';
import * as shell from './shell';

/**
 * Every word in the app, by area, in English. A translation is one more object
 * of this type; see src/lib/i18n.tsx.
 */
export const en = {
  common: common.en,
  shell: shell.en,
  shared: shared.en,
  agents: agents.en,
  conversations: conversations.en,
  groups: groups.en,
  arc: arc.en,
};

export type Messages = typeof en;
