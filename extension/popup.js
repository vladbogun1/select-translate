const toggle = document.querySelector('#enabled');
const punctuation = document.querySelector('#punctuation');
const status = document.querySelector('#status');
document.querySelector('#version').textContent = `Версия ${chrome.runtime.getManifest().version}`;

async function connected() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    return await chrome.tabs.sendMessage(tab.id, { type: 'ping' }, { frameId: 0 }) === 'pong';
  } catch {
    return false;
  }
}

async function render() {
  const { enabled = true, punctuation: marks = true } = await chrome.storage.local.get(['enabled', 'punctuation']);
  toggle.checked = enabled;
  punctuation.checked = marks;
  punctuation.disabled = !enabled;
  if (!enabled) status.textContent = 'Выключено. Выделенный текст никуда не отправляется.';
  else if (await connected()) status.textContent = 'Работает на этой вкладке. Выдели текст в поле ввода и подожди 3 секунды: он уйдёт в Google Translate.';
  else status.textContent = 'К этой вкладке не подключено. Обнови страницу (F5). На служебных страницах браузера не работает.';
}

toggle.addEventListener('change', async () => {
  await chrome.storage.local.set({ enabled: toggle.checked });
});
punctuation.addEventListener('change', () => chrome.storage.local.set({ punctuation: punctuation.checked }));
chrome.storage.onChanged.addListener(render);
render();
