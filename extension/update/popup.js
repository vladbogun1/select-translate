const line = document.createElement('p');
line.className = 'update';
document.querySelector('#status').after(line);

async function renderUpdate() {
  const { newVersion } = await chrome.storage.local.get('newVersion');
  line.hidden = !newVersion;
  line.textContent = `Вышла версия ${newVersion}. Запусти update.bat в папке расширения.`;
}

chrome.storage.onChanged.addListener(renderUpdate);
chrome.runtime.sendMessage({ type: 'check-updates' }).catch(() => {});
renderUpdate();
