/** Joins class lists, leaving out the ones not given. */
export const cx = (...lists: (string | false | null | undefined)[]): string =>
  lists.filter(Boolean).join(' ');
