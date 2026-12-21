/** DHID der Haltestelle (ohne Steig), auch aus zusammengesetzten IDs wie "de-DELFI_de:09174:6800:1:1" */
export const dhidOf = (id: unknown): string | null => {
  const m = String(id || "").match(/(?:^|_)([a-z]{2}:\d+:\d+)/i);
  return m ? m[1] : null;
};
