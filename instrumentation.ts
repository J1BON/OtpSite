export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startPvaDealsAutoSync } = await import("./lib/pvadeals/auto-sync-server");
    const { startDurianAutoSync } = await import("./lib/durain/auto-sync-server");
    startPvaDealsAutoSync();
    startDurianAutoSync();
  }
}
