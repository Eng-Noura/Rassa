const MS_DAY = 86_400_000;

export const dateToIso = (d: Date): string => d.toISOString().slice(0, 10);

export const isoToDate = (iso: string): Date => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Math.round(Date.UTC(y, m - 1, d) / MS_DAY) * MS_DAY);
};
