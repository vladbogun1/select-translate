const toggle = document.querySelector('#enabled');
const status = document.querySelector('#status');
const update = document.querySelector('#update');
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
  const { enabled = true, newVersion } = await chrome.storage.local.get(['enabled', 'newVersion']);
  toggle.checked = enabled;
  update.hidden = !newVersion;
  update.textContent = `Вышла версия ${newVersion}. Запусти update.bat в папке расширения.`;
  if (!enabled) status.textContent = 'Выключено. Выделенный текст никуда не отправляется.';
  else if (await connected()) status.textContent = 'Работает на этой вкладке. Выдели текст в поле ввода и подожди 3 секунды.';
  else status.textContent = 'К этой вкладке не подключено. Обнови страницу (F5). На служебных страницах браузера не работает.';
}

toggle.addEventListener('change', async () => {
  await chrome.storage.local.set({ enabled: toggle.checked });
});
chrome.storage.onChanged.addListener(render);
chrome.runtime.sendMessage({ type: 'check-updates' }).catch(() => {});
render();
