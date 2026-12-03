import { useState } from "react";
import { dec, num, rupiah, segmen, tingkat } from "../format";
import type { Formasi } from "../types";
import Competition from "./Competition";

export type Tab = "ringkasan" | "persaingan" | "pendidikan";
export interface FilterPatch {
  instansi?: string;
  pendidikan?: string;
  lokasi?: string;
}

const TABS: { key: Tab; label: string }[] = [
  { key: "ringkasan", label: "Ringkasan" },
  { key: "persaingan", label: "Persaingan 2024" },
  { key: "pendidikan", label: "Pendidikan" },
];

interface Props {
  formasi: Formasi;
  tab: Tab;
  onTab: (t: Tab) => void;
  onClose: () => void;
  onFilter: (p: FilterPatch) => void;
  inCompare: boolean;
  compareDisabled: boolean;
  onToggleCompare: (id: string) => void;
}

export default function Detail({ formasi, tab, onTab, onClose, onFilter, inCompare, compareDisabled, onToggleCompare }: Props) {
  const t = tingkat(formasi.keketatan);

  return (
    <>
      <header className="detail-head">
        <button className="icon back" onClick={onClose} aria-label="Kembali ke daftar">←</button>
        <div className="titles">
          <button className="eyebrow" onClick={() => onFilter({ instansi: formasi.instansi })} title="Filter instansi ini">
            {formasi.instansi}
          </button>
          <h2>{formasi.jabatan}</h2>
        </div>
        <button
          className={`ghost cmp-btn${inCompare ? " on" : ""}`}
          disabled={compareDisabled}
          onClick={() => onToggleCompare(formasi.id)}
          title={compareDisabled ? "Maksimal 4 formasi" : undefined}
        >
          {inCompare ? "✓ Dibandingkan" : "＋ Bandingkan"}
        </button>
        <button className="icon close" onClick={onClose} aria-label="Tutup (Esc)">✕</button>
      </header>

      <div className="kpis">
        <div className="kpi"><span>Kursi</span><strong>{num(formasi.jumlah)}</strong></div>
        <div className="kpi"><span>Penghasilan</span><strong className="sm">{rupiah(formasi.gaji_min, formasi.gaji_max)}</strong></div>
        <div className={`kpi heat ${t.cls}`}>
          <span>Persaingan 2024</span>
          <strong>{formasi.keketatan != null ? `${dec(formasi.keketatan)}/kursi` : "–"}</strong>
          <em>{t.label}</em>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map((x) => (
          <button key={x.key} role="tab" aria-selected={tab === x.key} className={tab === x.key ? "on" : ""} onClick={() => onTab(x.key)}>
            {x.label}
            {x.key === "pendidikan" && <small>{formasi.pendidikan.length}</small>}
          </button>
        ))}
      </div>

      <div className="tab-body" role="tabpanel">
        {tab === "ringkasan" && <Ringkasan formasi={formasi} onFilter={onFilter} />}
        {tab === "persaingan" && <Competition key={formasi.id} formasi={formasi} />}
        {tab === "pendidikan" && <Pendidikan key={formasi.id} formasi={formasi} onFilter={onFilter} />}
      </div>
    </>
  );
}

function Ringkasan({ formasi, onFilter }: { formasi: Formasi; onFilter: (p: FilterPatch) => void }) {
  const seg = segmen(formasi.lokasi);
  return (
    <>
      <dl>
        <dt>Penempatan</dt>
        <dd>
          <ol className="crumbs">
            {seg.map((s, i) => (
              <li key={i}>
                <button onClick={() => onFilter(i === 0 && seg.length > 1 ? { instansi: formasi.instansi } : { lokasi: s })} title="Pakai sebagai filter">
                  {s}
                </button>
              </li>
            ))}
          </ol>
        </dd>
        <dt>Kode jabatan</dt><dd>{formasi.kode || "–"}</dd>
        {formasi.unit && (<><dt>Unit</dt><dd>{formasi.unit}</dd></>)}
        <dt>Jalur</dt>
        <dd className="chips">
          {formasi.jalur.map((j) => <span className="chip" key={j.nama}>{j.nama}: {num(j.kuota)}</span>)}
        </dd>
      </dl>
      {formasi.sumber && (
        <a className="link" href={formasi.sumber} target="_blank" rel="noreferrer">
          {formasi.sumber_label || "Sumber"} ↗
        </a>
      )}
    </>
  );
}

function Pendidikan({ formasi, onFilter }: { formasi: Formasi; onFilter: (p: FilterPatch) => void }) {
  const [q, setQ] = useState("");
  const list = formasi.pendidikan.filter((p) => p.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <p className="note">Klik kualifikasi untuk memakainya sebagai filter pendidikan.</p>
      {formasi.pendidikan.length > 10 && (
        <input className="inline-search" type="search" placeholder={`Cari di ${formasi.pendidikan.length} kualifikasi…`} value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      <div className="chips">
        {list.map((p) => (
          <button key={p} className="chip soft action" onClick={() => onFilter({ pendidikan: p })}>{p}</button>
        ))}
        {list.length === 0 && <p className="muted">Tidak ada yang cocok.</p>}
      </div>
    </>
  );
}
