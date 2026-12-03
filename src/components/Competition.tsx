import { useEffect, useState } from "react";
import { fetchFormation2024, fetchHistory } from "../api";
import { dec, num } from "../format";
import { ApiFailure, type Bin, type Formasi, type History, type Stats } from "../types";
import ScoreChart from "./ScoreChart";

type Async<T> = { state: "loading" } | { state: "ok"; value: T } | { state: "error"; error: Error };

interface Comparison {
  stats: Stats;
  dist: Bin[];
  statusCounts?: Record<string, number>;
  confidence?: unknown;
}

const STATUS_LABEL: Record<string, string> = {
  P: "Lulus",
  "P/L": "Lanjut SKB",
  TL: "Tidak lolos ambang batas",
  TH: "Tidak hadir",
};

/** Diberi `key={formasi.id}` oleh pemanggil, jadi state selalu milik satu formasi. */
export default function Competition({ formasi }: { formasi: Formasi }) {
  const [history, setHistory] = useState<Async<History>>({ state: "loading" });
  const [pick, setPick] = useState<string | null>(null);
  const [other, setOther] = useState<Async<Comparison> | null>(null);

  useEffect(() => {
    if (!formasi.ada2024) return;
    const ac = new AbortController();
    fetchHistory(formasi.id, ac.signal)
      .then((value) => setHistory({ state: "ok", value }))
      .catch((error) => !ac.signal.aborted && setHistory({ state: "error", error }));
    return () => ac.abort();
  }, [formasi.id, formasi.ada2024]);

  const matches = history.state === "ok" ? history.value.comparison.matches : [];
  const firstId = matches[0]?.id;

  useEffect(() => {
    if (!pick || pick === firstId) {
      setOther(null);
      return;
    }
    setOther({ state: "loading" });
    const ac = new AbortController();
    fetchFormation2024(pick, ac.signal)
      .then((r) =>
        setOther({
          state: "ok",
          value: {
            stats: r.formation.stats,
            dist: r.formation.score_distribution,
            statusCounts: r.formation.status_counts,
            confidence: r.formation.data_confidence,
          },
        }),
      )
      .catch((error) => !ac.signal.aborted && setOther({ state: "error", error }));
    return () => ac.abort();
  }, [pick, firstId]);

  if (!formasi.ada2024) {
    return <p className="note">Formasi ini tidak punya pasangan formasi 2024, jadi belum ada data pembanding.</p>;
  }
  if (history.state === "loading") return <div className="skeleton block-skel" />;
  if (history.state === "error") return <ErrorNote error={history.error} />;

  let shown: Async<Comparison> | null = null;
  const d = history.value.comparison.detail;
  if (other) shown = other;
  else if (d) shown = { state: "ok", value: { stats: d.stats, dist: d.score_distribution } };

  return (
    <>
      <label className="field">
        <span>Pembanding 2024 · {matches.length} kandidat, paling mirip di atas</span>
        <select value={pick ?? firstId} onChange={(e) => setPick(e.target.value)}>
          {matches.map((m) => (
            <option key={m.id} value={m.id}>
              {m.jabatan} · {m.lokasi_formasi.split(" | ").pop()} · {dec(m.competition_ratio)}/kursi
            </option>
          ))}
        </select>
      </label>
      {shown?.state === "loading" && <div className="skeleton block-skel" />}
      {shown?.state === "error" && <ErrorNote error={shown.error} />}
      {shown?.state === "ok" && <ComparisonView c={shown.value} />}
    </>
  );
}

function ComparisonView({ c }: { c: Comparison }) {
  const s = c.stats;
  return (
    <>
      <div className="stats">
        <Stat label="Peserta per kursi" v={dec(s.competition_ratio)} hi />
        <Stat label="Kursi 2024" v={num(s.quota)} />
        <Stat label="Hadir" v={num(s.attended_count)} />
        <Stat label="Tidak hadir" v={num(s.no_show_count)} />
        <Stat label="Nilai batas" v={num(s.cutoff_total)} hi />
        <Stat label="Median" v={dec(s.median_total)} />
        <Stat label="P75" v={dec(s.p75_total)} />
        <Stat label="Terendah" v={num(s.minimum_total)} />
        <Stat label="Tertinggi" v={num(s.maximum_total)} />
      </div>
      <p className="note">
        Batas per subtes: TWK <b>{num(s.cutoff_twk)}</b> · TIU <b>{num(s.cutoff_tiu)}</b> · TKP <b>{num(s.cutoff_tkp)}</b>
      </p>
      <ScoreChart bins={c.dist} cutoff={s.cutoff_total} />
      {c.statusCounts && (
        <div className="chips">
          {Object.entries(c.statusCounts).map(([k, v]) => (
            <span className="chip" key={k}>{STATUS_LABEL[k] ?? k}: {num(v)}</span>
          ))}
        </div>
      )}
      {c.confidence != null && (
        <details>
          <summary>Keandalan data</summary>
          <pre>{JSON.stringify(c.confidence, null, 2)}</pre>
        </details>
      )}
    </>
  );
}

const Stat = ({ label, v, hi }: { label: string; v: string; hi?: boolean }) => (
  <div className={`stat${hi ? " hi" : ""}`}>
    <span>{label}</span>
    <strong>{v}</strong>
  </div>
);

function ErrorNote({ error }: { error: Error }) {
  const f = error instanceof ApiFailure ? error : null;
  let text = error.message;
  if (f?.code === "AUTH_REQUIRED") {
    text = f.configured === false
      ? "Data ini butuh login. Isi ANALISACPNS_COOKIE di file .env lalu restart server."
      : "Sesi login analisacpns.com sudah habis. Perbarui ANALISACPNS_COOKIE di .env lalu restart server.";
  } else if (f?.code === "NOT_FOUND") {
    text = "Tidak ada data pembanding 2024 untuk formasi ini.";
  }
  return <div className="alert">{text}</div>;
}
