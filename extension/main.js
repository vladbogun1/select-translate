// Связывает всё: выделение постояло 3 секунды → карточка с переводами → клик → замена с анимацией.
(() => {
  if (globalThis.stConnected) return; // вкладку успел подключить и браузер, и background.js
  globalThis.stConnected = true;

  const DELAY_MS = 3000;
  const NOTE_MS = 3500;
  const MAX_LENGTH = 5000;
  const AFTER_PICK_MS = 500;
  const POLICY_URL = 'https://github.com/vladbogun1/select-translate/blob/main/PRIVACY.md';

  let enabled = true;
  let consent = false;    // разрешил ли человек отправлять выделенный текст в Google Translate
  let snap = null;        // текущее выделение, за которым следим
  let muted = false;      // это выделение не показывать: закрыли Esc или оно появилось само от Tab
  let timer = 0;
  let tabbed = false;     // последнее действие — Tab: браузер сам выделяет всё поле
  let pickedAt = -Infinity;
  let results = {};       // код языка → готовый перевод

  function reset() {
    clearTimeout(timer);
    STPicker.close();
    snap = null;
    muted = false;
    results = {};
  }

  function watch() {
    if (!enabled) return;
    const next = STField.capture();
    if (STField.same(snap, next)) return;
    reset();
    if (!next || !/\p{L}/u.test(next.text)) return;
    snap = next;
    muted = tabbed;
    startTimer();
  }

  function startTimer() {
    clearTimeout(timer);
    if (snap && !muted && !STPicker.isOpen()) timer = setTimeout(show, DELAY_MS);
  }

  function anchor() {
    return STField.rect(snap, STPicker.mount(snap.el));
  }

  function show() {
    // Расширение обновили, а вкладку нет: этот скрипт остался без связи и должен замолчать
    if (!chrome.runtime?.id) {
      enabled = false;
      return reset();
    }
    if (!snap || !STField.same(snap, STField.capture())) return reset();
    if (snap.text.length > MAX_LENGTH) {
      STPicker.note(snap.el, `Слишком длинный кусок: больше ${MAX_LENGTH} символов. Выдели поменьше.`, anchor());
      return;
    }
    if (!consent) return STPicker.askConsent(snap.el, anchor());
    const rows = STPicker.open(snap.el);
    STPicker.place(anchor());
    for (const { code } of STPicker.LANGS) load(code, rows[code], snap);
  }

  async function load(code, row, forSnap) {
    results[code] = {};
    row.set('loading', '');
    // Пробелы по краям выделения не отдаём переводчику, чтобы слова не слиплись после замены
    const [, head, body, tail] = forSnap.text.match(/^(\s*)([\s\S]*?)(\s*)$/);
    let answer;
    try {
      answer = await chrome.runtime.sendMessage({ type: 'translate', text: body, to: code });
    } catch {
      answer = { ok: false };
    }
    if (snap !== forSnap || !STPicker.isOpen()) return;
    if (!answer?.ok) {
      results[code] = { retry: () => load(code, row, forSnap) };
      row.set('failed', 'Не перевелось. Нажми, чтобы повторить');
    } else if (answer.text === body) {
      row.set('same', body);
    } else {
      results[code] = { text: head + answer.text + tail };
      row.set('ready', answer.text);
    }
    STPicker.place(anchor());
  }

  const ACTIONS = {
    allow() {
      pickedAt = performance.now();
      consent = true;
      chrome.storage.local.set({ consent: true }).then(show);
    },
    deny() {
      pickedAt = performance.now();
      const { el } = snap;
      const where = anchor();
      enabled = false;
      chrome.storage.local.set({ enabled: false });
      reset();
      STPicker.note(el, 'Выключено, текст никуда не отправлен. Включить можно на иконке расширения.', where);
      timer = setTimeout(STPicker.close, NOTE_MS);
    },
    policy: () => open(POLICY_URL, '_blank', 'noopener'),
  };

  async function pick(code) {
    if (ACTIONS[code]) return ACTIONS[code]();
    const result = results[code];
    if (result?.retry) return result.retry();
    if (!result?.text) return;
    pickedAt = performance.now();
    const target = snap;
    // Сайт мог сам поменять поле, пока карточка открыта: чужой текст не затираем
    if (!STField.same(target, STField.capture())) return reset();
    const layer = STPicker.mount(target.el);
    const where = STField.rect(target, layer);
    if (!STField.fits(target, result.text)) {
      reset();
      return copyInstead(target, result.text, where, `Перевод не помещается: в поле можно ${target.el.maxLength} символов`);
    }
    const oldWords = STMorph.measure(target, layer);
    reset();
    STPicker.mount(target.el);
    const replaced = await STField.replace(target, result.text);
    if (replaced) STMorph.play(oldWords, replaced, layer);
    else copyInstead(target, result.text, where, 'Этот редактор не даёт заменить текст');
  }

  async function copyInstead(target, text, where, reason) {
    let message = reason;
    try {
      await navigator.clipboard.writeText(text);
      message += '. Перевод скопирован в буфер обмена';
    } catch { /* на http-страницах буфера обмена нет */ }
    STPicker.note(target.el, message, where);
    clearTimeout(timer);
    timer = setTimeout(STPicker.close, NOTE_MS);
  }

  // Клики по карточке перехватываем раньше страницы: поле не теряет выделение,
  // а сайт не считает это кликом «мимо» и не закрывает своё окно.
  function onPointer(event) {
    if (!event.isTrusted) return;
    // Второй клик двойного щелчка пришёлся бы уже на кнопку сайта под исчезнувшей карточкой
    if (performance.now() - pickedAt < AFTER_PICK_MS) {
      event.stopImmediatePropagation();
      event.preventDefault();
      return;
    }
    const code = STPicker.hit(event);
    if (code !== null) {
      event.stopImmediatePropagation();
      if (event.type === 'mousedown') event.preventDefault();
      if (event.type === 'click' && code) pick(code);
      return;
    }
    if (event.type === 'pointerdown') tabbed = false;
    if (event.type === 'pointerup') release();
  }

  // Отпускание мыши только продлевает ожидание: панель «Поиск / Копировать» в Opera может его и не отдать странице
  function release() {
    watch();
    startTimer();
  }

  function onKey(event) {
    tabbed = event.key === 'Tab';
    if (event.key === 'Escape' && STPicker.isOpen()) {
      event.stopImmediatePropagation();
      event.preventDefault();
      clearTimeout(timer);
      STPicker.close();
      muted = true;
    }
    // Ctrl+A по уже выделенному полю — явная просьба, даже если до этого промолчали
    if (muted && event.code === 'KeyA' && (event.ctrlKey || event.metaKey)) reset();
  }

  function onMove() {
    if (snap && STPicker.isOpen()) STPicker.place(anchor());
  }

  let listeners;
  function listen() {
    listeners?.abort();
    listeners = new AbortController();
    const { signal } = listeners;
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend']) {
      addEventListener(type, onPointer, { capture: true, passive: false, signal });
    }
    addEventListener('pointercancel', release, { capture: true, signal });
    addEventListener('keydown', onKey, { capture: true, signal });
    // Запоминаем поля паролей до того, как их откроют «глазом»
    addEventListener('focusin', (event) => {
      const field = event.composedPath()[0];
      if (field.tagName === 'INPUT') STField.isSecret(field);
    }, { capture: true, signal });
    for (const type of ['selectionchange', 'select', 'keyup', 'input', 'focusout']) {
      document.addEventListener(type, () => queueMicrotask(watch), { capture: true, signal });
    }
    for (const type of ['scroll', 'resize']) {
      addEventListener(type, onMove, { capture: true, passive: true, signal });
    }
  }
  listen();
  // document.open()/write() (так заполняют свои фреймы старые редакторы) стирает все обработчики
  new MutationObserver(listen).observe(document, { childList: true });

  chrome.storage.local.get(['enabled', 'consent']).then(({ enabled: saved = true, consent: allowed = false }) => {
    enabled = saved;
    consent = allowed;
    watch(); // во вкладке, открытой до установки, текст мог быть уже выделен
  });
  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message?.type === 'ping') reply('pong');
  });
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.consent) consent = Boolean(changes.consent.newValue);
    if (!changes.enabled) return;
    enabled = changes.enabled.newValue ?? true;
    if (!enabled && snap) reset();
  });
})();
