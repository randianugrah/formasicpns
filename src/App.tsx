import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { fetchSpf } from "./api";
import type { Formasi, SpfResponse } from "./types";
import type { Option } from "./components/Combobox";
import CompareTray from "./components/CompareTray";
import ComparePanel from "./components/ComparePanel";
import Icon from "./components/Icon";
import Detail, { type FilterPatch, type Tab } from "./components/Detail";
import FormasiCard from "./components/FormasiCard";
import Sidebar, { type FilterState } from "./components/Sidebar";
import { num, segmen } from "./format";

type Meta = Pick<SpfResponse, "publishedAt" | "via" | "pages"> & { fetchedAt: number };
type SortKey = "jumlah" | "keketatan_desc" | "keketatan_asc" | "gaji_max" | "jabatan";

const PAGE_SIZE = 30;
const MAX_COMPARE = 4;
const SORTS: { key: SortKey; label: string }[] = [
  { key: "jumlah", label: "Kursi terbanyak" },
  { key: "keketatan_asc", label: "Persaingan paling longgar" },
  { key: "keketatan_desc", label: "Persaingan paling ketat" },
  { key: "gaji_max", label: "Penghasilan tertinggi" },
  { key: "jabatan", label: "Nama jabatan (A–Z)" },
];
const NARROW = "(max-width: 1000px)";
const NO_FILTER: FilterState = { instansi: "", pendidikan: "", lokasi: "", only2024: false };

const low = (s: string) => s.toLowerCase();

function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = localStorage.getItem("theme");
    return saved === "dark" ? "dark" : "light"; // default terang; gelap hanya bila dipilih
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
  }, [theme]);
  return [theme, () => setTheme((t) => (t === "dark" ? "light" : "dark"))] as const;
}

export default function App() {
  const [theme, toggleTheme] = useTheme();
  const [rows, setRows] = useState<Formasi[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [filter, setFilterState] = useState<FilterState>(NO_FILTER);
  const [sort, setSort] = useState<SortKey>("jumlah");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Formasi | null>(null);
  const [tab, setTab] = useState<Tab>("ringkasan");
  const [compare, setCompare] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem("compare") ?? "[]");
      return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, MAX_COMPARE) : [];
    } catch {
      return [];
    }
  });
  const [compareOpen, setCompareOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() => !matchMedia(NARROW).matches);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const { instansi, pendidikan, lokasi, only2024 } = filter;
  const setFilter = useCallback((patch: Partial<FilterState>) => setFilterState((f) => ({ ...f, ...patch })), []);

  const load = useCallback(async (refresh: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetchSpf(refresh);
      setRows(r.data);
      setMeta({ publishedAt: r.publishedAt, via: r.via, pages: r.pages, fetchedAt: r.fetchedAt });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  // Formasi terpilih disimpan di URL (#id) supaya bisa dibagikan dan bertahan saat dimuat ulang.
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id || !rows.length) return;
    const f = rows.find((r) => r.id === id);
    if (f) setSelected(f);
  }, [rows]);

  useEffect(() => {
    history.replaceState(null, "", selected ? `#${encodeURIComponent(selected.id)}` : location.pathname + location.search);
  }, [selected]);

  useEffect(() => localStorage.setItem("compare", JSON.stringify(compare)), [compare]);

  const toggleCompare = useCallback(
    (id: string) =>
      setCompare((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length >= MAX_COMPARE ? c : [...c, id])),
    [],
  );

  const compareItems = useMemo(() => {
    const byId = new Map(rows.map((r) => [r.id, r]));
    return compare.flatMap((id) => byId.get(id) ?? []);
  }, [rows, compare]);

  // Perbandingan dengan < 2 formasi tidak bermakna: tutup otomatis.
  useEffect(() => {
    if (compareOpen && compareItems.length < 2) setCompareOpen(false);
  }, [compareOpen, compareItems.length]);

  const dq = useDeferredValue(q);
  const dPend = useDeferredValue(pendidikan);
  const dLok = useDeferredValue(lokasi);

  // Dihitung sekali per muat data: teks pencarian per baris dan segmen lokasi.
  const index = useMemo(() => {
    const hay: string[] = [];
    const pendHay: string[] = [];
    const lokHay: string[] = [];
    const segs: string[][] = [];
    for (const r of rows) {
      hay.push(low([r.jabatan, r.instansi, r.alias.join(" "), r.lokasi, r.kode].join(" ")));
      pendHay.push(low(r.pendidikan.join("\n")));
      lokHay.push(low(r.lokasi));
      const s = segmen(r.lokasi);
      // Segmen pertama = instansi, sudah punya filter sendiri.
      segs.push([...new Set(s.length > 1 ? s.slice(1) : s)]);
    }
    return { hay, pendHay, lokHay, segs };
  }, [rows]);

  // Pencarian berfacet: tiap filter menawarkan hanya pilihan yang masih punya hasil
  // bila dikombinasikan dengan semua filter LAINNYA.
  const { matched, facets } = useMemo(() => {
    const terms = low(dq).split(/\s+/).filter(Boolean);
    const p = low(dPend.trim());
    const l = low(dLok.trim());
    const out: Formasi[] = [];
    const instCount = new Map<string, number>();
    const pendCount = new Map<string, number>();
    const lokCount = new Map<string, number>();
    const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
    rows.forEach((r, i) => {
      if (only2024 && !r.ada2024) return;
      if (terms.length && terms.some((t) => !index.hay[i].includes(t))) return;
      const okInst = !instansi || r.instansi === instansi;
      const okPend = !p || index.pendHay[i].includes(p);
      const okLok = !l || index.lokHay[i].includes(l);
      if (okPend && okLok) bump(instCount, r.instansi);
      if (okInst && okLok) r.pendidikan.forEach((x) => bump(pendCount, x));
      if (okInst && okPend) index.segs[i].forEach((x) => bump(lokCount, x));
      if (okInst && okPend && okLok) out.push(r);
    });
    const byCount = (m: Map<string, number>): Option[] =>
      [...m].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, "id"));
    const instOptions = byCount(instCount);
    if (instansi && !instCount.has(instansi)) instOptions.push({ value: instansi, count: 0 });
    return { matched: out, facets: { instansi: instOptions, pendidikan: byCount(pendCount), lokasi: byCount(lokCount) } };
  }, [rows, index, dq, dPend, dLok, instansi, only2024]);

  const filtered = useMemo(() => {
    const nullsLast = (get: (r: Formasi) => number | null, dir: 1 | -1) => (a: Formasi, b: Formasi) => {
      const x = get(a);
      const y = get(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      return (x - y) * dir;
    };
    const cmp = {
      jumlah: nullsLast((r) => r.jumlah, -1),
      keketatan_desc: nullsLast((r) => r.keketatan, -1),
      keketatan_asc: nullsLast((r) => r.keketatan, 1),
      gaji_max: nullsLast((r) => r.gaji_max, -1),
      jabatan: (a: Formasi, b: Formasi) => a.jabatan.localeCompare(b.jabatan, "id"),
    }[sort];
    return [...matched].sort(cmp);
  }, [matched, sort]);

  const totalKursi = useMemo(() => {
    let kursi = 0;
    for (const r of filtered) kursi += r.jumlah;
    return kursi;
  }, [filtered]);

  useEffect(() => {
    setPage(0);
    listRef.current?.scrollTo({ top: 0 });
  }, [dq, dPend, dLok, instansi, only2024, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const view = useMemo(() => filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), [filtered, page]);

  const closeDetail = useCallback(() => setSelected(null), []);
  const goPage = (p: number) => {
    setPage(p);
    listRef.current?.scrollTo({ top: 0 });
  };

  // Klik di panel detail → jadikan filter (dan tampilkan daftar di layar sempit).
  const applyPick = useCallback(
    (p: FilterPatch) => {
      setFilter(p);
      if (matchMedia(NARROW).matches) setSelected(null);
    },
    [setFilter],
  );

  // Pintasan keyboard: ↑/↓ atau j/k pindah formasi, Esc tutup detail, / fokus ke pencarian.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.matches("input:not([type=checkbox]):not([type=radio]), textarea, select");
      if (e.key === "Escape") {
        if (compareOpen) setCompareOpen(false);
        else if (typing) (el as HTMLInputElement).blur();
        else setSelected(null);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      const dir = e.key === "ArrowDown" || e.key === "j" ? 1 : e.key === "ArrowUp" || e.key === "k" ? -1 : 0;
      if (!dir || !view.length) return;
      e.preventDefault();
      setSelected((cur) => {
        const i = cur ? view.findIndex((r) => r.id === cur.id) : -1;
        const next = i === -1 ? (dir === 1 ? 0 : view.length - 1) : Math.min(view.length - 1, Math.max(0, i + dir));
        return view[next];
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, compareOpen]);

  useEffect(() => {
    if (!selected) return;
    listRef.current?.querySelector(`[data-id="${CSS.escape(selected.id)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const activeCount = [instansi, pendidikan, lokasi, only2024].filter(Boolean).length;
  const resetFilters = () => setFilterState(NO_FILTER);

  return (
    <div className={`shell${sidebarOpen ? " sb-open" : ""}${selected ? " has-detail" : ""}`}>
      <header className="topbar">
        <button className="ghost filter-btn" onClick={() => setSidebarOpen((o) => !o)} aria-expanded={sidebarOpen} title="Tampilkan/sembunyikan filter">
          <Icon name="menu" size={18} /> <span className="lbl">Filter</span>
          {activeCount > 0 && <b className="badge">{activeCount}</b>}
        </button>
        <div className="brand">
          <span className="logo"><Icon name="building" size={22} /></span>
          <div>
            <strong>Formasi CPNS 2026</strong>
            <small>
              {meta
                ? `Katalog ${new Date(meta.publishedAt).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })} · diambil ${new Date(meta.fetchedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`
                : "Memuat katalog…"}
            </small>
          </div>
        </div>
        <div className="search">
          <Icon name="search" size={17} />
          <input
            ref={searchRef}
            type="search"
            placeholder="Cari jabatan, instansi, lokasi, kode…   ( / )"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Cari formasi"
          />
        </div>
        <div className="actions">
          <button className="ghost" onClick={toggleTheme} aria-label="Ganti tema" title="Ganti tema">
            <Icon name={theme === "dark" ? "sun" : "moon"} size={17} />
          </button>
          <button className="primary" disabled={loading} onClick={() => void load(true)} title="Ambil ulang katalog dari sumber">
            <span className={loading ? "spin" : ""}><Icon name="refresh" size={16} /></span> <span className="lbl">{loading ? "Memuat…" : "Muat ulang"}</span>
          </button>
        </div>
      </header>

      <div className="panes">
        <div className="sidebar-wrap">
          <div className="scrim" onClick={() => setSidebarOpen(false)} />
          <Sidebar
            state={filter}
            set={setFilter}
            facets={facets}
            activeCount={activeCount}
            onReset={resetFilters}
            onClose={() => setSidebarOpen(false)}
          />
        </div>

        <section className="list-pane" aria-label="Daftar formasi">
          <div className="list-head">
            <p className="summary">
              <b>{num(filtered.length)}</b> formasi · <b>{num(totalKursi)}</b> kursi
            </p>
            <label className="sort">
              <span className="sr">Urutkan</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </label>
          </div>

          <div className="list-scroll" ref={listRef}>
            {error && (
              <div className="alert">
                <span>Gagal memuat katalog: {error}</span>
                <button onClick={() => void load(true)}>Coba lagi</button>
              </div>
            )}
            <div className="list" aria-busy={loading}>
              {loading && !rows.length && Array.from({ length: 7 }, (_, i) => <div className="skeleton card-skel" key={i} />)}
              {view.map((r) => (
                <FormasiCard
                  key={r.id}
                  r={r}
                  active={selected?.id === r.id}
                  inCompare={compare.includes(r.id)}
                  compareDisabled={compare.length >= MAX_COMPARE && !compare.includes(r.id)}
                  onOpen={setSelected}
                  onToggleCompare={toggleCompare}
                />
              ))}
              {!loading && !error && filtered.length === 0 && (
                <div className="empty">
                  <span className="big-ic"><Icon name="empty" size={40} /></span>
                  <h3>Tidak ada formasi yang cocok</h3>
                  <p>Coba kata kunci yang lebih umum atau kurangi filter.</p>
                  {(activeCount > 0 || q) && (
                    <button
                      className="primary"
                      onClick={() => {
                        resetFilters();
                        setQ("");
                      }}
                    >
                      Hapus semua filter
                    </button>
                  )}
                </div>
              )}
            </div>
            {filtered.length > PAGE_SIZE && (
              <nav className="pager" aria-label="Halaman">
                <button disabled={page === 0} onClick={() => goPage(page - 1)}>←</button>
                <span>
                  <b>{num(page + 1)}</b> / {num(pages)}
                </span>
                <button disabled={page >= pages - 1} onClick={() => goPage(page + 1)}>→</button>
              </nav>
            )}
          </div>
          <CompareTray
            items={compareItems}
            max={MAX_COMPARE}
            onRemove={toggleCompare}
            onClear={() => setCompare([])}
            onOpen={() => setCompareOpen(true)}
          />
        </section>

        <section className="detail" aria-label="Detail formasi">
          {selected ? (
            <Detail formasi={selected} tab={tab} onTab={setTab} onClose={closeDetail} onFilter={applyPick}
              inCompare={compare.includes(selected.id)}
              compareDisabled={compare.length >= MAX_COMPARE && !compare.includes(selected.id)}
              onToggleCompare={toggleCompare}
            />
          ) : (
            <div className="detail-empty">
              <span className="big-ic"><Icon name="panel" size={44} /></span>
              <h2>Pilih formasi untuk melihat detail</h2>
              <p>Klik salah satu kartu, atau pakai <kbd>↑</kbd> <kbd>↓</kbd> untuk berpindah dan <kbd>Esc</kbd> untuk menutup.</p>
              <p className="muted small">
                Data dari analisacpns.com dan daftar formasi SSCASN BKN. Angka persaingan memakai peserta SKD 2024 pada formasi pembanding; bukan jaminan hasil seleksi 2026.
              </p>
            </div>
          )}
        </section>
      </div>

      {compareOpen && compareItems.length >= 2 && (
        <ComparePanel
          items={compareItems}
          onRemove={toggleCompare}
          onClose={() => setCompareOpen(false)}
          onOpen={(f) => {
            setSelected(f);
            setCompareOpen(false);
          }}
        />
      )}
    </div>
  );
}
