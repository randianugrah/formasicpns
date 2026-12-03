export interface Jalur {
  nama: string;
  kuota: number;
}

export interface Formasi {
  id: string;
  jabatan: string;
  instansi: string;
  alias: string[];
  kode: string;
  pendidikan: string[];
  unit: string;
  lokasi: string;
  jumlah: number;
  jalur: Jalur[];
  gaji_min: number | null;
  gaji_max: number | null;
  sumber: string;
  sumber_label: string;
  keketatan: number | null;
  ada2024: boolean;
}

export interface SpfResponse {
  revision: number;
  publishedAt: string;
  via: "cursor" | "page";
  pages: number;
  data: Formasi[];
}

export interface Stats {
  quota: number;
  participant_count: number;
  attended_count: number;
  no_show_count: number;
  passing_count: number;
  shortlisted_count: number;
  shortlist_capacity: number;
  cutoff_total: number | null;
  cutoff_twk: number | null;
  cutoff_tiu: number | null;
  cutoff_tkp: number | null;
  minimum_total: number | null;
  maximum_total: number | null;
  median_total: number | null;
  p75_total: number | null;
  competition_ratio: number | null;
  calculated_at?: string;
}

export interface Bin {
  from: number;
  to: number;
  count: number;
}

export interface Match {
  id: string;
  jabatan: string;
  nama_instansi: string;
  jenis_formasi: string;
  lokasi_formasi: string;
  pendidikan: string;
  selection_year: number;
  attended_count: number;
  cutoff_total: number | null;
  median_total: number | null;
  minimum_total: number | null;
  maximum_total: number | null;
  competition_ratio: number | null;
}

export interface History {
  comparison: {
    matches: Match[];
    detail?: { stats: Stats; score_distribution: Bin[] };
  };
}

export interface Formation2024 {
  formation: {
    stats: Stats;
    score_distribution: Bin[];
    status_counts?: Record<string, number>;
    data_confidence?: unknown;
    jabatan?: string;
    nama_instansi?: string;
    lokasi_formasi?: string;
    pendidikan?: string;
  };
}

export class ApiFailure extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public configured?: boolean,
  ) {
    super(message);
  }
}
