import { useMemo, useState } from "react";
import { num } from "../format";

export interface Option {
  value: string;
  count: number; // jumlah formasi yang masih cocok dengan filter lain
}

interface Props {
  label: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  options: Option[]; // sudah terurut dari paling banyak
}

/** Input bebas dengan saran; dipakai untuk daftar panjang (ribuan pilihan). */
export default function Combobox({ label, placeholder, value, onChange, options }: Props) {
  const [open, setOpen] = useState(false);
  const suggestions = useMemo(() => {
    if (!open) return [];
    const q = value.trim().toLowerCase();
    const out: Option[] = [];
    for (const o of options) {
      if (!q || o.value.toLowerCase().includes(q)) out.push(o);
      if (out.length === 8) break;
    }
    return out;
  }, [open, value, options]);

  return (
    <div className="field combo">
      <label>
        {label && <span>{label}</span>}
        <input
          type="text"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
        />
      </label>
      {open && suggestions.length === 0 && (
        <ul role="listbox">
          <li className="none">Tidak ada pilihan yang cocok dengan filter lain</li>
        </ul>
      )}
      {suggestions.length > 0 && !(suggestions.length === 1 && suggestions[0].value === value) && (
        <ul role="listbox">
          {suggestions.map((s) => (
            <li
              key={s.value}
              role="option"
              aria-selected={s.value === value}
              onMouseDown={(e) => {
                e.preventDefault(); // jaga fokus supaya blur tidak menutup sebelum klik
                onChange(s.value);
                setOpen(false);
              }}
            >
              <span>{s.value}</span>
              <em>{num(s.count)}</em>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
