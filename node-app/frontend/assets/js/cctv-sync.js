const revision = document.querySelector('[data-cctv-sync-revision]').dataset.cctvSyncRevision;
let checking = false;

async function checkCctvSheet() {
  if (checking || document.hidden) return;
  checking = true;
  try {
    const response = await fetch('/cctv-sync-status', { cache: 'no-store', redirect: 'manual' });
    if (!response.ok) return;
    const latest = await response.json();
    const editingFilter = document.activeElement?.matches('input, select');
    const playingEvidence = Array.from(document.querySelectorAll('video')).some(video => !video.paused);
    if (!document.hidden && !editingFilter && !playingEvidence && latest.revision && latest.revision !== revision) {
      location.reload();
    }
  } catch {
    // The next check retries after a network failure.
  } finally {
    checking = false;
  }
}

setInterval(checkCctvSheet, 60_000);
document.addEventListener('visibilitychange', checkCctvSheet);
