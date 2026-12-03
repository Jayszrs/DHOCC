const { cctvSyncRevision, inventorySyncRevision } = document.querySelector('[data-sheet-sync]').dataset;
const sources = [
  { url: '/cctv-sync-status', revision: cctvSyncRevision },
  { url: '/inventory-sync-status', revision: inventorySyncRevision },
].filter(source => source.revision !== undefined);
let checking = false;

async function checkSheets() {
  if (checking || document.hidden) return;
  checking = true;
  try {
    const updates = await Promise.allSettled(sources.map(async ({ url, revision }) => {
      const response = await fetch(url, { cache: 'no-store', redirect: 'manual' });
      if (!response.ok) return false;
      const latest = await response.json();
      return Boolean(latest.revision && latest.revision !== revision);
    }));
    const editingFilter = document.activeElement?.matches('input, select');
    const playingEvidence = Array.from(document.querySelectorAll('video')).some(video => !video.paused);
    if (!document.hidden && !editingFilter && !playingEvidence && updates.some(result => result.value === true)) {
      location.reload();
    }
  } finally {
    checking = false;
  }
}

setInterval(checkSheets, 60_000);
document.addEventListener('visibilitychange', checkSheets);
