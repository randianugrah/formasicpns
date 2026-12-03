import { memo } from "react";
import type { Formasi } from "../types";
import Icon from "./Icon";
import { dec, num, rupiahRingkas, segmen, tingkat } from "../format";

interface Props {
  r: Formasi;
  active: boolean;
  inCompare: boolean;
  compareDisabled: boolean;
  onOpen: (r: Formasi) => void;
  onToggleCompare: (id: string) => void;
}

function FormasiCard({ r, active, inCompare, compareDisabled, onOpen, onToggleCompare }: Props) {
  const t = tingkat(r.keketatan);
  const seg = segmen(r.lokasi);
  const unit = seg.length > 1 ? seg[seg.length - 1] : "";
  const khusus = r.jalur.filter((j) => j.nama !== "Umum" && j.kuota > 0);
  return (
    <div className={`card${active ? " active" : ""}${inCompare ? " picked" : ""}`}>
      <label className="cmp" title={compareDisabled ? "Maksimal 4 formasi" : "Tambahkan ke perbandingan"}>
        <input
          type="checkbox"
          checked={inCompare}
          disabled={compareDisabled}
          onChange={() => onToggleCompare(r.id)}
          aria-label={`Bandingkan ${r.jabatan}`}
        />
      </label>
      <button data-id={r.id} className="card-open" onClick={() => onOpen(r)}>
        <div className="card-main">
          <h3>{r.jabatan}</h3>
          <p className="inst">
            {r.instansi}
            {r.alias[0] && <span className="alias">{r.alias[0]}</span>}
          </p>
          {unit && <p className="unit" title={r.lokasi}><Icon name="pin" size={13} /> {unit}</p>}
          <div className="chips">
            <span className="chip"><Icon name="wallet" size={13} /> {rupiahRingkas(r.gaji_min, r.gaji_max)}</span>
            {r.pendidikan[0] && (
              <span className="chip" title={r.pendidikan.join(", ")}>
                <Icon name="cap" size={13} /> {r.pendidikan[0]}
                {r.pendidikan.length > 1 && ` +${r.pendidikan.length - 1}`}
              </span>
            )}
            {khusus.map((j) => (
              <span className="chip soft" key={j.nama}>{j.nama} {num(j.kuota)}</span>
            ))}
          </div>
        </div>
        <div className="card-side">
          <div className="kursi">
            <strong>{num(r.jumlah)}</strong>
            <span>kursi</span>
          </div>
          <div className={`heat ${t.cls}`} title="Peserta SKD 2024 per kursi pada formasi pembanding">
            <b>{t.label}</b>
            {r.keketatan != null && <span>{dec(r.keketatan)} peserta/kursi</span>}
          </div>
        </div>
      </button>
    </div>
  );
}

export default memo(FormasiCard);
