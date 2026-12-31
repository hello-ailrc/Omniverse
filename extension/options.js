const input = document.getElementById('app');
const note = document.getElementById('note');
chrome.storage.sync.get('app').then(({ app }) => {
  if (app) input.value = app;
});

document.getElementById('form').addEventListener('submit', (e) => {
  e.preventDefault();
  let origin;
  try {
    const raw = input.value.trim();
    origin = new URL(/^https?:/.test(raw) ? raw : 'https://' + raw).origin;
  } catch {
    note.textContent = 'That does not look like a web address.';
    return;
  }
  // Chrome only shows this question straight after a click.
  chrome.permissions.request({ origins: [origin + '/*'] }, async (ok) => {
    if (chrome.runtime.lastError || !ok) {
      note.textContent = 'The extension needs access to that address to hand pages over.';
      return;
    }
    await chrome.storage.sync.set({ app: origin });
    input.value = origin;
    note.textContent = 'Connected.';
  });
});
