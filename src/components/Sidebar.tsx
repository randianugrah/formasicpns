import Combobox, { type Option } from "./Combobox";
import { num } from "../format";

export interface FilterState {
  instansi: string;
  pendidikan: string;
  lokasi: string;
  only2024: boolean;
}

interface Props {
  state: FilterState;
  set: (patch: Partial<FilterState>) => void;
  facets: { instansi: Option[]; pendidikan: Option[]; lokasi: Option[] };
  activeCount: number;
  onReset: () => void;
  onClose: () => void;
}

export default function Sidebar({ state, set, facets, activeCount, onReset, onClose }: Props) {
  const instansi = [...facets.instansi].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, "id"));
  const max = Math.max(1, ...instansi.map((i) => i.count));

  return (
    <aside className="sidebar" aria-label="Filter">
      <div className="sb-head">
        <h2>Filter</h2>
        {activeCount > 0 && <button className="link" onClick={onReset}>Hapus ({activeCount})</button>}
        <button className="icon sb-close" onClick={onClose} aria-label="Tutup filter">✕</button>
      </div>

      <section>
        <h3>Instansi <small>{instansi.length}</small></h3>
        <ul className="inst-list">
          {instansi.map((o) => {
            const on = state.instansi === o.value;
            return (
              <li key={o.value}>
                <button
                  className={on ? "on" : ""}
                  aria-pressed={on}
                  disabled={o.count === 0 && !on}
                  onClick={() => set({ instansi: on ? "" : o.value })}
                >
                  <span className="name">{o.value}</span>
                  <em>{num(o.count)}</em>
                  <i style={{ width: `${(o.count / max) * 100}%` }} />
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h3>Pendidikan</h3>
        <Combobox label="" placeholder="Mis. S1 Akuntansi" value={state.pendidikan} onChange={(v) => set({ pendidikan: v })} options={facets.pendidikan} />
      </section>

      <section>
        <h3>Lokasi / unit</h3>
        <Combobox label="" placeholder="Mis. Papua, Balai, Puskesmas" value={state.lokasi} onChange={(v) => set({ lokasi: v })} options={facets.lokasi} />
      </section>

      <section>
        <label className="toggle">
          <input type="checkbox" checked={state.only2024} onChange={(e) => set({ only2024: e.target.checked })} />
          <span>Hanya yang ada pembanding 2024</span>
        </label>
      </section>
    </aside>
  );
}
