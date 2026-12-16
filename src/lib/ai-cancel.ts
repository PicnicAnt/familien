/**
 * Stops AI work started with this token: its result is thrown away rather than saved.
 * Sent to /api/ai/cancel at once (server actions would wait for the work to finish).
 */
export function cancelAiWork(token: string): void {
  void fetch("/api/ai/cancel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
    keepalive: true,
  }).catch(() => {
    // The button already stopped waiting; at worst the result is saved after all.
  });
}
