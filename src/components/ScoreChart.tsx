import type { Bin } from "../types";
import { num } from "../format";

export default function ScoreChart({ bins, cutoff }: { bins: Bin[]; cutoff: number | null }) {
  const max = Math.max(1, ...bins.map((b) => b.count));
  return (
    <figure className="chart">
      <div className="cols" role="img" aria-label="Distribusi nilai SKD peserta">
        {bins.map((b) => {
          const hit = cutoff != null && cutoff >= b.from && cutoff <= b.to;
          return (
            <div className="col" key={b.from} title={`Nilai ${b.from}–${b.to}: ${num(b.count)} peserta`}>
              <span className="val">{num(b.count)}</span>
              <div className="well">
                <div className={hit ? "fill cut" : "fill"} style={{ height: `${(b.count / max) * 100}%` }} />
              </div>
              <span className="lbl">{b.from}</span>
            </div>
          );
        })}
      </div>
      <figcaption>
        Jumlah peserta per rentang nilai SKD.
        {cutoff != null && <> Batang <b className="cut-text">oranye</b> memuat nilai batas ({num(cutoff)}).</>}
      </figcaption>
    </figure>
  );
}
