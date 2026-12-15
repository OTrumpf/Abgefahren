export const dhidOf = (id: unknown): string | null => {
  const m = String(id || "").match(/^[a-z]{2}:\d+:\d+/i);
  return m ? m[0] : null;
};
