import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { fetchHistory } from "../api";
import { dec, num, rupiah, segmen, tingkat } from "../format";
import { ApiFailure, type Bin, type Formasi, type Stats } from "../types";

type Skd =
  | { state: "loading" }
  | { state: "ok"; stats: Stats; dist: Bin[] }
  | { state: "none" }
  | { state: "auth"; configured: boolean }
  | { state: "error"; message: string };

interface Cell {
  key: string; // untuk menentukan apakah semua kolom sama
  node: ReactNode;
  n?: number | null; // untuk menandai nilai terbaik
}
type Row = { kind: "section"; label: string } | { kind: "row"; label: string; cells: Cell[]; best?: "max" | "min" };

interface Props {
  items: Formasi[];
  onRemove: (id: string) => void;
  onOpen: (f: Formasi) => void;
  onClose: () => void;
}

export default function ComparePanel({ items, onRemove, onOpen, onClose }: Props) {
  const [skd, setSkd] = useState<Record<string, Skd>>({});
  const [onlyDiff, setOnlyDiff] = useState(false);
  const requested = useRef(new Set<string>());

  // Data persaingan SKD 2024 tiap formasi, diambil paralel (server menyimpan cache 10 menit).
  useEffect(() => {
    for (const f of items) {
      if (!f.ada2024 || requested.current.has(f.id)) continue;
      requested.current.add(f.id);
      setSkd((s) => ({ ...s, [f.id]: { state: "loading" } }));
      fetchHistory(f.id)
        .then((h): Skd => {
          const d = h.comparison.detail;
          return d ? { state: "ok", stats: d.stats, dist: d.score_distribution } : { state: "none" };
        })
        .catch((e): Skd => {
          if (e instanceof ApiFailure && e.code === "AUTH_REQUIRED") return { state: "auth", configured: e.configured !== false };
          if (e instanceof ApiFailure && e.code === "NOT_FOUND") return { state: "none" };
          return { state: "error", message: (e as Error).message };
        })
        .then((v) => setSkd((s) => ({ ...s, [f.id]: v })));
    }
  }, [items]);

  const rows = useMemo(() => buildRows(items, skd), [items, skd]);

  const visible = useMemo(() => {
    if (!onlyDiff || items.length < 2) return rows;
    const kept = rows.filter((r) => r.kind === "section" || new Set(r.cells.map((c) => c.key)).size > 1);
    // buang judul bagian yang kosong
    return kept.filter((r, i) => r.kind !== "section" || kept[i + 1]?.kind === "row");
  }, [rows, onlyDiff, items.length]);

  return (
    <div className="cmp-overlay" role="dialog" aria-modal="true" aria-label="Perbandingan formasi">
      <header className="cmp-head">
        <div>
          <h2>Bandingkan {items.length} formasi</h2>
          <p className="muted small">Sel hijau menandai nilai terbaik di antara formasi yang dibandingkan.</p>
        </div>
        <label className="toggle">
          <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />
          <span>Hanya perbedaan</span>
        </label>
        <button className="ghost" onClick={onClose}>Tutup ✕</button>
      </header>

      <div className="cmp-scroll">
        <table className="cmp-table" style={{ ["--cols" as string]: items.length }}>
          <thead>
            <tr>
              <th className="corner" />
              {items.map((f) => (
                <th key={f.id}>
                  <div className="col-head">
                    <span className="eyebrow-s">{f.instansi}</span>
                    <strong>{f.jabatan}</strong>
                    <div className="col-actions">
                      <button className="link" onClick={() => onOpen(f)}>Lihat detail</button>
                      <button className="icon sm" onClick={() => onRemove(f.id)} aria-label={`Hapus ${f.jabatan} dari perbandingan`}>✕</button>
                    </div>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((r, i) =>
              r.kind === "section" ? (
                <tr className="section" key={`s${i}`}>
                  <th colSpan={items.length + 1}>{r.label}</th>
                </tr>
              ) : (
                <tr key={r.label}>
                  <th scope="row">{r.label}</th>
                  {r.cells.map((c, j) => (
                    <td key={items[j].id} className={bestSet(r)?.has(j) ? "best" : ""}>
                      {c.node}
                    </td>
                  ))}
                </tr>
              ),
            )}
            {onlyDiff && visible.every((r) => r.kind === "section") && (
              <tr>
                <td colSpan={items.length + 1} className="muted center">Tidak ada perbedaan.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Indeks kolom dengan nilai terbaik; kosong bila kurang dari dua nilai atau semuanya sama. */
function bestSet(r: Extract<Row, { kind: "row" }>): Set<number> | null {
  if (!r.best) return null;
  const vals = r.cells.map((c) => c.n).filter((n): n is number => n != null);
  if (vals.length < 2 || new Set(vals).size === 1) return null;
  const target = r.best === "max" ? Math.max(...vals) : Math.min(...vals);
  return new Set(r.cells.flatMap((c, i) => (c.n === target ? [i] : [])));
}

const text = (s: string): Cell => ({ key: s, node: s || "–" });
const numeric = (n: number | null | undefined, fmt: (n: number | null | undefined) => string = num): Cell => ({
  key: String(n ?? ""),
  node: fmt(n),
  n: n ?? null,
});

function buildRows(items: Formasi[], skd: Record<string, Skd>): Row[] {
  const sec = (label: string): Row => ({ kind: "section", label });
  const row = (label: string, cells: Cell[], best?: "max" | "min"): Row => ({ kind: "row", label, cells, best });

  const shared = items.reduce<string[]>((acc, f, i) => (i === 0 ? f.pendidikan : acc.filter((p) => f.pendidikan.includes(p))), []);
  const sharedSet = new Set(shared);

  // Sel dari data SKD satu formasi; tampilkan status bila datanya belum/tidak tersedia.
  const skdCell = (f: Formasi, render: (v: Extract<Skd, { state: "ok" }>) => Cell): Cell => {
    const v = skd[f.id];
    if (!f.ada2024) return { key: "-", node: <span className="muted">tidak ada pembanding</span> };
    if (!v || v.state === "loading") return { key: "…", node: <span className="muted">Memuat…</span> };
    if (v.state === "none") return { key: "-", node: <span className="muted">–</span> };
    if (v.state === "auth") return { key: "!", node: <span className="muted">{v.configured ? "Sesi login habis" : "Butuh login"}</span> };
    if (v.state === "error") return { key: "!", node: <span className="muted">Gagal memuat</span> };
    return render(v);
  };
  const stat = (get: (s: Stats) => number | null | undefined, fmt: (n: number | null | undefined) => string = num) =>
    items.map((f) => skdCell(f, (v) => numeric(get(v.stats), fmt)));

  return [
    sec("Ringkasan"),
    row("Instansi", items.map((f) => text(f.instansi))),
    row("Penempatan", items.map((f) => text(segmen(f.lokasi).slice(1).join(" › ") || f.lokasi))),
    row("Kode jabatan", items.map((f) => text(f.kode))),
    row("Kursi", items.map((f) => numeric(f.jumlah)), "max"),
    row(
      "Penghasilan",
      items.map((f) => ({ key: `${f.gaji_min}-${f.gaji_max}`, node: rupiah(f.gaji_min, f.gaji_max), n: f.gaji_max })),
      "max",
    ),
    row(
      "Persaingan 2024",
      items.map((f) => {
        const t = tingkat(f.keketatan);
        return {
          key: String(f.keketatan ?? ""),
          n: f.keketatan,
          node: (
            <span className={`heat inline ${t.cls}`}>
              <b>{t.label}</b>
              {f.keketatan != null && <span>{dec(f.keketatan)} peserta/kursi</span>}
            </span>
          ),
        };
      }),
      "min",
    ),
    row(
      "Jalur",
      items.map((f) => ({
        key: f.jalur.map((j) => `${j.nama}${j.kuota}`).join(),
        node: (
          <div className="chips">
            {f.jalur.map((j) => <span className="chip" key={j.nama}>{j.nama}: {num(j.kuota)}</span>)}
          </div>
        ),
      })),
    ),
    sec("Pendidikan"),
    row(
      "Kualifikasi",
      items.map((f) => ({
        key: [...f.pendidikan].sort().join("|"),
        node: (
          <div className="chips">
            {f.pendidikan.slice(0, 6).map((p) => (
              <span className={`chip${sharedSet.has(p) && items.length > 1 ? " soft" : ""}`} key={p}>{p}</span>
            ))}
            {f.pendidikan.length > 6 && (
              <span className="chip" title={f.pendidikan.slice(6).join(", ")}>+{f.pendidikan.length - 6} lainnya</span>
            )}
          </div>
        ),
      })),
    ),
    row("Jumlah kualifikasi", items.map((f) => numeric(f.pendidikan.length)), "max"),
    sec("Persaingan SKD 2024 (formasi pembanding paling mirip)"),
    row("Peserta per kursi", stat((s) => s.competition_ratio, (n) => dec(n)), "min"),
    row("Kursi 2024", stat((s) => s.quota)),
    row("Peserta hadir", stat((s) => s.attended_count)),
    row("Nilai batas", stat((s) => s.cutoff_total), "min"),
    row("Median", stat((s) => s.median_total, (n) => dec(n)), "min"),
    row("P75", stat((s) => s.p75_total, (n) => dec(n)), "min"),
    row("Terendah", stat((s) => s.minimum_total)),
    row("Tertinggi", stat((s) => s.maximum_total)),
    row(
      "Batas TWK / TIU / TKP",
      items.map((f) =>
        skdCell(f, ({ stats: s }) => ({
          key: `${s.cutoff_twk}/${s.cutoff_tiu}/${s.cutoff_tkp}`,
          node: `${num(s.cutoff_twk)} / ${num(s.cutoff_tiu)} / ${num(s.cutoff_tkp)}`,
        })),
      ),
    ),
    row(
      "Sebaran nilai",
      items.map((f) => skdCell(f, (v) => ({ key: JSON.stringify(v.dist), node: <Spark bins={v.dist} cutoff={v.stats.cutoff_total} /> }))),
    ),
  ];
}

function Spark({ bins, cutoff }: { bins: Bin[]; cutoff: number | null }) {
  const max = Math.max(1, ...bins.map((b) => b.count));
  return (
    <div className="spark" title="Jumlah peserta per rentang nilai; oranye = memuat nilai batas">
      <div className="bars">
        {bins.map((b) => (
          <div key={b.from} className="well" title={`${b.from}–${b.to}: ${num(b.count)} peserta`}>
            <div className={cutoff != null && cutoff >= b.from && cutoff <= b.to ? "fill cut" : "fill"} style={{ height: `${(b.count / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="axis">
        <span>{bins[0]?.from}</span>
        <span>{bins[bins.length - 1]?.to}</span>
      </div>
    </div>
  );
}
