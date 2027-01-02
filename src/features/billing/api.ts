export async function call<T = unknown>(url: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? "Something went wrong");
  if (method !== "GET") window.dispatchEvent(new Event("billing-changed")); // the menu badge recounts
  return data as T;
}
