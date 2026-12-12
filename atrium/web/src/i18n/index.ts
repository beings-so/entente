import * as arc from './arc';
import * as common from './common';

/** Every word in the app, by area. English is the reference; see src/lib/i18n.tsx. */
const en = {
  common: common.en,
  arc: arc.en,
};

export type Messages = typeof en;

const pt: Messages = {
  common: common.pt,
  arc: arc.pt,
};

export const dictionaries = { en, pt };
