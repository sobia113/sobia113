export type Row = {
  id: string;
  status: string;
  at: number;
  amount: number;
  order: string;
  error: string | null;
  spans: { name: string; state: string; ms: number }[];
  history: { at: number; status: string; reason: string; actor: string }[];
};
export const time = (n: number) => new Date(n).toISOString().slice(11, 19);
export const duration = (r: Row) =>
  r.spans.reduce((n, s) => n + (s.state === "Skipped" ? 0 : s.ms), 0);
