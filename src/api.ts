import { ApiFailure, type Formation2024, type History, type SpfResponse } from "./types";

async function get<T>(url: string, signal?: AbortSignal): Promise<{ data: T; res: Response }> {
  const res = await fetch(url, { signal });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiFailure(
      res.status,
      body?.code ?? (body?.error ? "UPSTREAM" : "UNKNOWN"),
      body?.message ?? `Galat ${res.status}`,
      body?.configured,
    );
  }
  return { data: body as T, res };
}

export async function fetchSpf(refresh: boolean, signal?: AbortSignal) {
  const { data, res } = await get<SpfResponse>(`/api/spf${refresh ? "?refresh=1" : ""}`, signal);
  return { ...data, fetchedAt: Number(res.headers.get("x-fetched-at")) * 1000 || Date.now() };
}

export const fetchHistory = (id: string, signal?: AbortSignal) =>
  get<History>(`/api/history?formation=${encodeURIComponent(id)}`, signal).then((r) => r.data);

export const fetchFormation2024 = (id: string, signal?: AbortSignal) =>
  get<Formation2024>(`/api/formation2024?id=${encodeURIComponent(id)}`, signal).then((r) => r.data);
