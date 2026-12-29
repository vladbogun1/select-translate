// Всплывашка с тремя готовыми переводами. Живёт в своём shadow DOM поверх страницы.
const STPicker = (() => {
  const LANGS = [
    { code: 'uk', label: 'Укр', name: 'украинский' },
    { code: 'ru', label: 'Рус', name: 'русский' },
    { code: 'en', label: 'Англ', name: 'английский' },
  ];
  const GAP = 8;
  const CSS_TEXT = `
    :host { all: initial; }
    .layer { position: fixed; inset: 0; pointer-events: none; }
    .stage { position: fixed; overflow: hidden; pointer-events: none; }
    .card {
      --bg: #fff; --line: #e4e4ea; --text: #17171c; --muted: #6a6a76; --hover: #f1eefe; --accent: #5b3fd6; --bad: #b3261e;
      position: fixed; box-sizing: border-box; width: min(360px, calc(100vw - 16px)); padding: 4px;
      max-height: calc(100vh - 16px); overflow-y: auto;
      background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 12px;
      box-shadow: 0 10px 30px rgb(0 0 0 / .18), 0 2px 6px rgb(0 0 0 / .08);
      font: 14px/1.4 system-ui, "Segoe UI", sans-serif; pointer-events: auto; user-select: none;
      transform-origin: var(--origin, top) left; animation: in .16s cubic-bezier(.2,.7,.2,1);
    }
    @media (prefers-color-scheme: dark) {
      .card { --bg: #1e1e24; --line: #35353f; --text: #f1f1f5; --muted: #a2a2b0; --hover: #2d2a40; --accent: #b3a1ff; --bad: #ff9c94; }
    }
    .row {
      display: grid; grid-template-columns: 40px 1fr; gap: 8px; align-items: baseline; box-sizing: border-box;
      width: 100%; min-height: 36px; padding: 8px 10px; border: 0; border-radius: 8px; margin: 0;
      background: none; color: inherit; font: inherit; text-align: left; cursor: pointer;
    }
    .row:hover { background: var(--hover); }
    .row:active { transform: scale(.985); }
    .lang { font-size: 12px; font-weight: 600; color: var(--accent); }
    .text {
      overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4;
      white-space: pre-line; overflow-wrap: anywhere;
    }
    .row.same { cursor: default; }
    .row.same .text, .row.same .lang { color: var(--muted); }
    .row.failed .text { color: var(--bad); }
    .row.loading { cursor: progress; }
    .row.loading .text { height: 10px; border-radius: 5px; background: var(--line); animation: pulse 1s ease-in-out infinite alternate; }
    .row.loading:nth-child(2) .text { width: 80%; }
    .row.loading:nth-child(3) .text { width: 90%; }
    .note { padding: 8px 10px; }
    .consent p { margin: 0; padding: 8px 10px 4px; }
    .consent button { display: block; width: 100%; min-height: 36px; padding: 8px 10px; border: 0; border-radius: 8px; background: none; color: var(--accent); font: inherit; font-weight: 600; text-align: left; cursor: pointer; }
    .consent button:hover { background: var(--hover); }
    .consent button + button { color: var(--muted); font-weight: 400; }
    @keyframes in { from { opacity: 0; transform: translateY(-4px) scale(.97); } }
    @keyframes pulse { to { opacity: .45; } }
    @media (prefers-reduced-motion: reduce) { .card, .row.loading .text { animation: none; } }
  `;

  const CONSENT = 'Чтобы показать перевод, расширение отправит выделенный текст в Google Translate. '
    + 'Так будет каждый раз, когда текст в поле ввода выделен 3 секунды. Пароли не отправляются.';

  let host;
  let layer;
  let card;

  /** Открытое модальное окно вокруг поля, в том числе снаружи его shadow DOM. */
  function modalAround(element) {
    for (let node = element; node; node = node.getRootNode().host) {
      const dialog = node.closest('dialog:modal');
      if (dialog) return dialog;
    }
    return null;
  }

  /** Слой поверх страницы; внутри открытого модального <dialog>, иначе по нему нельзя кликнуть. */
  function mount(near) {
    if (!host) {
      host = document.createElement('select-translate');
      host.popover = 'manual';
      host.style.cssText = 'all: initial !important; position: fixed !important; inset: 0 auto auto 0 !important;'
        + 'width: 0 !important; height: 0 !important; overflow: visible !important;';
      const root = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = CSS_TEXT;
      layer = document.createElement('div');
      layer.className = 'layer';
      root.append(style, layer);
    }
    const parent = modalAround(near) || document.documentElement;
    if (host.parentNode !== parent) parent.append(host);
    if (!host.matches(':popover-open')) host.showPopover();
    return layer;
  }

  function place(anchor) {
    if (!card) return;
    const { width, height } = card.getBoundingClientRect();
    const below = anchor.bottom + GAP + height <= innerHeight || anchor.top < height + GAP;
    const top = below ? anchor.bottom + GAP : anchor.top - GAP - height;
    card.style.setProperty('--origin', below ? 'top' : 'bottom');
    card.style.left = `${Math.max(GAP, Math.min(anchor.left, innerWidth - width - GAP))}px`;
    card.style.top = `${Math.max(GAP, Math.min(top, innerHeight - height - GAP))}px`;
  }

  function setRow(row, state, text) {
    row.className = `row ${state}`;
    row.lastChild.textContent = text;
  }

  /** Показывает карточку и возвращает строки по языкам: { uk: {set}, ... }. */
  function open(near) {
    close();
    mount(near);
    card = document.createElement('div');
    card.className = 'card';
    card.setAttribute('role', 'menu');
    card.setAttribute('aria-label', 'Заменить на перевод');
    const rows = {};
    for (const { code, label, name } of LANGS) {
      const row = document.createElement('button');
      row.type = 'button';
      row.tabIndex = -1;
      row.dataset.lang = code;
      row.setAttribute('role', 'menuitem');
      row.title = `Заменить на ${name}`;
      const tag = document.createElement('span');
      tag.className = 'lang';
      tag.textContent = label;
      const text = document.createElement('span');
      text.className = 'text';
      row.append(tag, text);
      setRow(row, 'loading', '');
      card.append(row);
      rows[code] = { set: (state, value) => setRow(row, state, value) };
    }
    layer.append(card);
    return rows;
  }

  /** Один раз спрашивает разрешение отправлять текст. Кнопки приходят в hit() как allow, deny и policy. */
  function askConsent(near, anchor) {
    close();
    mount(near);
    card = document.createElement('div');
    card.className = 'card consent';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Разрешение на перевод');
    const text = document.createElement('p');
    text.textContent = CONSENT;
    card.append(text);
    for (const [action, label] of [['allow', 'Разрешить и перевести'], ['deny', 'Не разрешать и выключить'], ['policy', 'Политика приватности']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.tabIndex = -1;
      button.dataset.lang = action;
      button.textContent = label;
      card.append(button);
    }
    layer.append(card);
    place(anchor);
  }

  function note(near, text, anchor) {
    close();
    mount(near);
    card = document.createElement('div');
    card.className = 'card note';
    card.setAttribute('role', 'status');
    card.textContent = text;
    layer.append(card);
    place(anchor);
  }

  function close() {
    card?.remove();
    card = null;
    // Следующий показ снова поднимет слой над окнами, открытыми позже нас
    if (host?.matches(':popover-open')) host.hidePopover();
  }

  /** Код языка строки под событием, '' — внутри карточки мимо строк, null — вне карточки. */
  function hit(event) {
    const path = event.composedPath();
    if (!card || !path.includes(card)) return null;
    return path.find((node) => node.dataset?.lang)?.dataset.lang ?? '';
  }

  return { LANGS, open, askConsent, note, close, place, mount, hit, isOpen: () => Boolean(card) };
})();
