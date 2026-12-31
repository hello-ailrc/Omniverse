// One click: copy the page as it is on screen, hand it to the app in a background tab
// (which is already signed in), and close that tab once everything is saved.

// Runs inside the page being saved.
function capture() {
  const copy = document.documentElement.cloneNode(true);
  const live = document.querySelectorAll('img');
  // Record the picture actually shown, which lazy-loading pages hide from their HTML.
  copy.querySelectorAll('img').forEach((img, i) => {
    const shown = live[i] && live[i].naturalWidth > 1 ? live[i].currentSrc : '';
    if (shown && /^https?:/.test(shown)) img.setAttribute('data-omni-src', shown);
  });
  copy.querySelectorAll('script').forEach((s) => {
    if (!/ld\+json|math\/tex/.test(s.type)) s.remove();
  });
  copy.querySelectorAll('style,link[rel="stylesheet"],link[rel="preload"],input,textarea').forEach((e) => e.remove());
  const math = window.MathJax || document.querySelector('.katex') ? '<!-- mathjax -->' : '';
  return { url: location.href, html: '<!doctype html>' + copy.outerHTML + math };
}

// Runs inside the app's /save page. Repeats the offer until the app is ready to take it.
function handOver(page) {
  return new Promise((resolve) => {
    const send = () => window.postMessage({ type: 'omniverse:capture', ...page }, location.origin);
    const timer = setInterval(send, 700);
    const giveUp = setTimeout(() => finish({ ok: false }), 25000);
    const finish = (r) => {
      clearInterval(timer);
      clearTimeout(giveUp);
      resolve(r);
    };
    window.addEventListener('message', (e) => {
      if (e.source !== window) return;
      if (e.data?.type === 'omniverse:received') {
        clearInterval(timer);
        clearTimeout(giveUp);
      }
      if (e.data?.type === 'omniverse:result') finish({ ok: e.data.ok, issues: e.data.issues });
    });
    send();
  });
}

function badge(tabId, text, color, title) {
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {});
  chrome.action.setTitle({ tabId, title }).catch(() => {});
}

function loaded(tabId) {
  return new Promise((resolve, reject) => {
    const check = (id, info) => {
      if (id === tabId && info.status === 'complete') done(resolve);
    };
    const timer = setTimeout(() => done(() => reject(new Error('The app did not open.'))), 30000);
    const done = (fn) => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(check);
      fn();
    };
    chrome.tabs.onUpdated.addListener(check);
    chrome.tabs.get(tabId).then((t) => t.status === 'complete' && done(resolve));
  });
}

async function savePage(tab) {
  const { app } = await chrome.storage.sync.get('app');
  if (!app || !(await chrome.permissions.contains({ origins: [app + '/*'] }))) return chrome.runtime.openOptionsPage();
  // Chrome stops an extension that looks idle, so stay active while the app works.
  const awake = setInterval(() => chrome.runtime.getPlatformInfo(), 20000);
  let target;
  try {
    badge(tab.id, '…', '#e8853a', 'Saving');
    const [{ result: page }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: capture });
    target = await chrome.tabs.create({ url: app + '/save', active: false, openerTabId: tab.id });
    await loaded(target.id);
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: target.id }, func: handOver, args: [page] });
    if (!result?.ok) throw new Error('Not saved. See the Omniverse tab.');
    await chrome.tabs.remove(target.id);
    if (result.issues) badge(tab.id, '?', '#c4630f', 'Saved, but something may be missing');
    else badge(tab.id, '✓', '#1e8e55', 'Saved to Omniverse');
  } catch (e) {
    badge(tab.id, '!', '#c93b30', e.message || 'This page cannot be saved');
    if (target) chrome.tabs.update(target.id, { active: true }).catch(() => {});
  } finally {
    clearInterval(awake);
  }
}

chrome.action.onClicked.addListener(savePage);
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.runtime.openOptionsPage();
});
