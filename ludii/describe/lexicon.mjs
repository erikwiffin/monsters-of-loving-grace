// The only hand-written vocabulary in the translator: how a few identifiers in
// monsters-of-loving-grace.lud read in English. Everything else is derived
// from the .lud, by splitting names ("OrdinaryArm" is "Ordinary Arm") and from
// the structure of the rules.
//
// Entries here name things; they never state a rule. A rule written here would
// be the rulebook copied into the translator, which is what the experiment is
// trying to avoid. describe.mjs reports how many entries were used.

export const LEXICON = {
  // Places whose define name doesn't read well when split.
  places: {
    ScienceSite: 'science',
    PublishedSite: 'published science',
    Bench: 'science just gained',
    HandRow: 'hand',
  },
  // Pieces that are tokens rather than cards or workers.
  pieces: {
    Franc: { one: 'fr.', many: 'fr.', amount: true },
    Unrest: { one: 'suspicion', many: 'suspicion', amount: true },
  },
};

export function used() {
  return Object.values(LEXICON).reduce((n, o) => n + Object.keys(o).length, 0);
}
