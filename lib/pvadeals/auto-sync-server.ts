import { syncServicesCatalogFromApi } from "@/lib/pvadeals/sync-services-catalog";

let started = false;
let syncing = false;

async function runSync() {
  if (syncing) return;
  syncing = true;
  try {
    await syncServicesCatalogFromApi();
  } catch (err) {
    console.error("[auto-sync] failed:", err);
  } finally {
    syncing = false;
  }
}

/** Background service catalog refresh while Next.js is running. */
export function startPvaDealsAutoSync() {
  if (started) return;
  if (process.env.PVADEALS_AUTO_SYNC_DISABLED === "1") return;

  started = true;

  const minutes = Number(process.env.PVADEALS_AUTO_SYNC_MINUTES ?? 30);
  const intervalMs =
    (Number.isFinite(minutes) && minutes > 0 ? minutes : 30) * 60 * 1000;

  setTimeout(() => void runSync(), 15_000);
  setInterval(() => void runSync(), intervalMs);
}
