import * as arc from './arc';
import * as common from './common';
import * as shell from './shell';

/** Every word in the app, by area. English is the reference; see src/lib/i18n.tsx. */
const en = {
  common: common.en,
  shell: shell.en,
  arc: arc.en,
};

export type Messages = typeof en;

const pt: Messages = {
  common: common.pt,
  shell: shell.pt,
  arc: arc.pt,
};

export const dictionaries = { en, pt };
