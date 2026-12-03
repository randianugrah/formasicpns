// Server lokal: browser → server ini → www.analisacpns.com
// Browser tidak bisa memanggil hulu langsung (tanpa CORS, dan cookie login harus dirahasiakan).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
try {
  process.loadEnvFile(path.join(ROOT, ".env"));
} catch {
  /* .env opsional */
}

const UPSTREAM = "https://www.analisacpns.com";
const PORT = Number(process.argv[2] || process.env.PORT || 8000);
const TTL_MS = Number(process.env.CACHE_TTL || 600) * 1000;
const PAGE_WORKERS = Number(process.env.PAGE_WORKERS || 6);
const COOKIE = (process.env.ANALISACPNS_COOKIE || "").trim();
const DIST = path.join(ROOT, "dist");
const ID_RE = /^[A-Za-z0-9_-]{1,120}$/;

class ApiError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

// ---------- hulu ----------

async function upstream(pathAndQuery, { auth = false } = {}) {
  const headers = { accept: "application/json", "user-agent": "formasi-cpns-local/1.0" };
  if (auth && COOKIE) headers.cookie = COOKIE;
  let res;
  try {
    res = await fetch(UPSTREAM + pathAndQuery, { headers, signal: AbortSignal.timeout(60_000) });
  } catch (e) {
    throw new ApiError(502, "UPSTREAM", `analisacpns.com gagal dihubungi: ${e.message}`);
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* bukan JSON */
  }
  return { status: res.status, body };
}

function authError() {
  return new ApiError(
    401,
    "AUTH_REQUIRED",
    COOKIE ? "Sesi login analisacpns.com sudah habis." : "ANALISACPNS_COOKIE belum diisi.",
    { configured: Boolean(COOKIE) },
  );
}

/** Untuk rute yang butuh login: terjemahkan jawaban hulu ke ApiError. */
async function authed(pathAndQuery) {
  const { status, body } = await upstream(pathAndQuery, { auth: true });
  if (status === 401 || body?.code === "AUTH_REQUIRED") throw authError();
  if (status === 404 || status === 400) throw new ApiError(404, "NOT_FOUND", "Data tidak ditemukan.");
  if (status >= 400 || !body) throw new ApiError(502, "UPSTREAM", body?.message || `Hulu menjawab ${status}.`);
  return body;
}

const isStale = (b) => /diperbarui/i.test(b?.message || "");

// ---------- katalog ----------

function mapFormation(f, ratios, pairing) {
  return {
    id: f.id,
    jabatan: f.job,
    instansi: f.institution,
    alias: f.institutionAliases ?? [],
    kode: f.source?.sscasn?.jobCode ?? "",
    pendidikan: f.education ?? [],
    unit: f.unit ?? "",
    lokasi: f.locations?.[0] ?? "",
    jumlah: f.quota ?? 0,
    jalur: (f.tracks ?? []).map((t) => ({ nama: t.name, kuota: t.quota })),
    gaji_min: f.income?.min ?? null,
    gaji_max: f.income?.max ?? null,
    sumber: f.source?.url ?? "",
    sumber_label: f.source?.label ?? "",
    keketatan: ratios[f.id] ?? null,
    ada2024: pairing[f.id] === "matched",
  };
}

/** 2a: paginasi cursor. Ulang dari awal bila revisi berganti. */
async function fetchByCursor() {
  for (let attempt = 0; attempt < 3; attempt++) {
    const formations = [];
    const ratios = {};
    const pairing = {};
    let first = null;
    let cursor = "";
    let pages = 0;
    let restart = false;
    do {
      const q = first
        ? `?cursor=${encodeURIComponent(cursor)}&revision=${encodeURIComponent(first.revision)}`
        : "";
      const { status, body } = await upstream(`/api/cpns-2026${q}`);
      if (status >= 400 || !body?.formations) {
        if (isStale(body)) {
          restart = true;
          break;
        }
        throw new ApiError(502, "UPSTREAM", body?.message || `Hulu menjawab ${status}.`);
      }
      first ??= body;
      pages++;
      formations.push(...body.formations);
      Object.assign(ratios, body.competitionRatios);
      Object.assign(pairing, body.pairingStatus);
      cursor = body.nextCursor || "";
    } while (cursor);
    if (restart) continue;
    return {
      revision: first.revision,
      publishedAt: first.publishedAt,
      via: "cursor",
      pages,
      data: formations.map((f) => mapFormation(f, ratios, pairing)),
    };
  }
  throw new ApiError(502, "UPSTREAM", "Katalog terus berganti revisi.");
}

/** 2b: paginasi halaman (cadangan, ~1.100 permintaan). */
async function fetchByPage() {
  const head = await upstream("/api/cpns-2026?view=table");
  const first = head.body;
  if (head.status >= 400 || !first?.formations) throw new ApiError(502, "UPSTREAM", first?.message || `Hulu menjawab ${head.status}.`);
  const perPage = first.formations.length || 18;
  const total = Math.ceil((first.total ?? perPage) / perPage);
  const results = new Array(total);
  results[0] = first;
  let next = 1;
  const worker = async () => {
    while (next < total) {
      const i = next++;
      const { status, body } = await upstream(`/api/cpns-2026?view=table&page=${i + 1}&revision=${encodeURIComponent(first.revision)}`);
      if (status >= 400 || !body?.formations) throw new ApiError(502, "UPSTREAM", body?.message || `Hulu menjawab ${status} di halaman ${i + 1}.`);
      results[i] = body;
    }
  };
  await Promise.all(Array.from({ length: PAGE_WORKERS }, worker));
  const ratios = {};
  const pairing = {};
  for (const r of results) {
    Object.assign(ratios, r.competitionRatios);
    Object.assign(pairing, r.pairingStatus);
  }
  return {
    revision: first.revision,
    publishedAt: first.publishedAt,
    via: "page",
    pages: total,
    data: results.flatMap((r) => r.formations).map((f) => mapFormation(f, ratios, pairing)),
  };
}

// ---------- cache ----------

const spf = { value: null, at: 0, inflight: null };

async function loadSpf(force) {
  const fresh = spf.value && Date.now() - spf.at < TTL_MS;
  if (fresh && !force) return spf;
  const pending = (spf.inflight ??= (async () => {
    try {
      let v;
      try {
        v = await fetchByCursor();
      } catch (e) {
        console.error("2a gagal, pakai 2b:", e.message);
        v = await fetchByPage();
      }
      spf.value = Buffer.from(JSON.stringify(v));
      spf.gz = zlib.gzipSync(spf.value);
      spf.at = Date.now();
    } catch (e) {
      if (!spf.value) throw e; // data lama tetap disajikan
      console.error("Muat ulang gagal, memakai data lama:", e.message);
    } finally {
      spf.inflight = null;
    }
  })());
  return pending.then(() => spf);
}

const small = new Map(); // key → { at, body }
async function cached(key, loader) {
  const hit = small.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.body;
  const body = await loader();
  small.set(key, { at: Date.now(), body });
  return body;
}

// ---------- http ----------

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".ico": "image/x-icon",
};

function sendJson(res, status, obj, extra = {}) {
  const buf = Buffer.from(JSON.stringify(obj));
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", ...extra });
  res.end(buf);
}

async function handleApi(req, res, url) {
  if (req.method !== "GET") throw new ApiError(404, "NOT_FOUND", "Rute tidak ada.");
  const id = url.searchParams.get(url.pathname === "/api/history" ? "formation" : "id") ?? "";

  switch (url.pathname) {
    case "/api/spf": {
      let s;
      try {
        s = await loadSpf(url.searchParams.get("refresh") === "1");
      } catch (e) {
        return sendJson(res, 502, { error: true, message: e.message });
      }
      const gz = /\bgzip\b/.test(req.headers["accept-encoding"] || "");
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "x-fetched-at": String(Math.floor(s.at / 1000)),
        ...(gz ? { "content-encoding": "gzip" } : {}),
        vary: "accept-encoding",
      });
      return res.end(gz ? s.gz : s.value);
    }
    case "/api/history": {
      if (!ID_RE.test(id)) throw new ApiError(400, "BAD_ID", "ID formasi tidak valid.");
      const body = await cached(`h:${id}`, async () => {
        const b = await authed(`/api/cpns-2026/history?formation=${encodeURIComponent(id)}`);
        if (!b.comparison?.matches?.length) throw new ApiError(404, "NOT_FOUND", "Tidak ada data pembanding 2024.");
        return b;
      });
      return sendJson(res, 200, body);
    }
    case "/api/formation2024": {
      if (!ID_RE.test(id)) throw new ApiError(400, "BAD_ID", "ID formasi tidak valid.");
      const body = await cached(`f:${id}`, async () => {
        const b = await authed(`/api/formations/${encodeURIComponent(id)}`);
        if (!b.formation) throw new ApiError(404, "NOT_FOUND", "Formasi 2024 tidak ditemukan.");
        return b;
      });
      return sendJson(res, 200, body);
    }
    default:
      throw new ApiError(404, "NOT_FOUND", "Rute tidak ada.");
  }
}

function serveStatic(res, url) {
  let file = path.join(DIST, decodeURIComponent(url.pathname));
  if (!file.startsWith(DIST)) return sendJson(res, 404, { code: "NOT_FOUND", message: "Tidak ada." });
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, "index.html");
  if (!fs.existsSync(file)) {
    res.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
    return res.end("Frontend belum dibangun. Jalankan `npm run build`, atau `npm run dev` untuk mode pengembangan.");
  }
  const immutable = file.includes(`${path.sep}assets${path.sep}`);
  res.writeHead(200, {
    "content-type": MIME[path.extname(file)] ?? "application/octet-stream",
    "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
  });
  fs.createReadStream(file).pipe(res);
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    try {
      if (url.pathname.startsWith("/api/")) await handleApi(req, res, url);
      else serveStatic(res, url);
    } catch (e) {
      if (!(e instanceof ApiError)) {
        console.error(e);
        e = new ApiError(502, "UPSTREAM", e.message);
      }
      if (!res.headersSent) sendJson(res, e.status, { code: e.code, message: e.message, ...e.extra });
      else res.end();
    }
  })
  .listen(PORT, () => console.log(`http://localhost:${PORT}  (cookie ${COOKIE ? "terisi" : "KOSONG"})`));
