// The classroom server accepts same-origin JSON only. A static copy of the
// portal has no API and must never present a working sign-in form.
export async function api(path, data) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(path, {
      method: data === undefined ? "GET" : "POST",
      mode: "same-origin",
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      headers: { "Content-Type": "application/json", "X-Quiz": "1" },
      body: JSON.stringify(data),
      signal: controller.signal,
    });
    if (!response.headers.get("Content-Type")?.startsWith("application/json")) {
      throw new Error("Open the classroom address supplied by your instructor.");
    }
    const result = await response.json();
    if (!response.ok) {
      const error = new Error(result.error || "The quiz server rejected this request.");
      error.status = response.status;
      throw error;
    }
    return result;
  } finally {
    clearTimeout(timer);
  }
}
