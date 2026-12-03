const nf = new Intl.NumberFormat("id-ID");
export const num = (n: number | null | undefined) => (n == null ? "–" : nf.format(n));
export const dec = (n: number | null | undefined, d = 1) =>
  n == null ? "–" : n.toLocaleString("id-ID", { maximumFractionDigits: d });

export function rupiah(min: number | null, max: number | null) {
  if (min == null && max == null) return "–";
  if (min === max || max == null) return `Rp ${num(min)}`;
  if (min == null) return `Rp ${num(max)}`;
  return `Rp ${num(min)} – ${num(max)}`;
}

/** Rp 7,4 jt – 9,2 jt */
export function rupiahRingkas(min: number | null, max: number | null) {
  const jt = (n: number) => `${(n / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt`;
  if (min == null && max == null) return "–";
  if (min == null || max == null || min === max) return `Rp ${jt((min ?? max)!)}`;
  return `Rp ${jt(min)} – ${jt(max)}`;
}

/** Tingkat persaingan dari peserta SKD per kursi. */
export function tingkat(r: number | null): { label: string; cls: "low" | "mid" | "high" | "none" } {
  if (r == null) return { label: "Belum ada data", cls: "none" };
  if (r < 5) return { label: "Longgar", cls: "low" };
  if (r < 20) return { label: "Sedang", cls: "mid" };
  return { label: "Ketat", cls: "high" };
}

export const segmen = (lokasi: string) => lokasi.split(" | ").filter(Boolean);
