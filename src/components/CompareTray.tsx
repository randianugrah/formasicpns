import type { Formasi } from "../types";

interface Props {
  items: Formasi[];
  max: number;
  onRemove: (id: string) => void;
  onClear: () => void;
  onOpen: () => void;
}

export default function CompareTray({ items, max, onRemove, onClear, onOpen }: Props) {
  if (!items.length) return null;
  return (
    <div className="tray" role="region" aria-label="Perbandingan">
      <div className="tray-items">
        {items.map((f) => (
          <span className="chip soft tray-chip" key={f.id} title={`${f.jabatan} · ${f.instansi}`}>
            <span className="t">{f.jabatan}</span>
            <button onClick={() => onRemove(f.id)} aria-label={`Hapus ${f.jabatan}`}>✕</button>
          </span>
        ))}
      </div>
      <div className="tray-actions">
        <button className="link" onClick={onClear}>Kosongkan</button>
        <button className="primary" disabled={items.length < 2} onClick={onOpen} title={items.length < 2 ? "Pilih minimal 2 formasi" : ""}>
          Bandingkan ({items.length}/{max})
        </button>
      </div>
    </div>
  );
}
