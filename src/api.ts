import type { Job, Capabilities } from "../shared/types";
export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  body?: unknown,
  method?: string,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      signal: AbortSignal.timeout(15_000),
      method: method || (body ? "POST" : "GET"),
      credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(
      "Local API could not be reached. Start both services with npm run dev, then retry.",
    );
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => ({
    error:
      "Local API is not available. Run npm run dev to start the frontend and backend.",
  }));
  if (!response.ok || data.error)
    throw new ApiError(response.status, data.error || "Request failed.");
  return data as T;
}
export const getCapabilities = () => api<Capabilities>("/capabilities");
export const getJob = (id: string) => api<Job>(`/jobs/${id}`);
