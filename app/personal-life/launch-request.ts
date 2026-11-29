export async function launchRequest<T>(body?: unknown, id?: string, signal?: AbortSignal): Promise<T> {
  const query = id ? "?id=" + encodeURIComponent(id) : "";
  const result = await fetch("/api/personal-life/creation" + query, {
    signal, cache: "no-store",
    ...(body !== undefined && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await result.json();
  if (!result.ok) throw new Error(data.message ?? "暂时无法继续。");
  return data as T;
}
