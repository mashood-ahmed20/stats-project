/**
 * Tiny fetch helper for the FastAPI backend.
 * The base URL can be overridden with NEXT_PUBLIC_API_BASE at build time.
 */
export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000").replace(/\/$/, "");

type QueryValue = string | number | boolean | undefined | null;

export function buildQuery(params: Record<string, QueryValue>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export async function fetchJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { signal, cache: "no-store" });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new Error(
      `Could not reach the backend at ${API_BASE}. Start it with "uvicorn app.main:app --port 8000" inside the backend folder.`,
    );
  }
  if (!response.ok) {
    let message = `Backend returned ${response.status}.`;
    try {
      const payload = (await response.json()) as { detail?: unknown };
      if (typeof payload.detail === "string") {
        message = payload.detail;
      } else if (Array.isArray(payload.detail)) {
        message = payload.detail
          .map((item) => (typeof item === "object" && item && "msg" in item ? String(item.msg) : JSON.stringify(item)))
          .join(" ");
      }
    } catch {
      // keep the generic message when the body is not JSON
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}
