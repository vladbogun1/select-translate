// Поле ввода: что выделено, где это на экране и как заменить.
// Прячет разницу между <input>/<textarea> и contenteditable-редакторами.
const STField = (() => {
  const INPUT_TYPES = new Set(['text', 'search']);
  const COPIED_STYLES = [
    'direction', 'textAlign', 'textIndent', 'textTransform', 'letterSpacing', 'wordSpacing', 'tabSize',
    'lineHeight', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch', 'fontKerning',
    'fontVariant', 'fontFeatureSettings', 'color',
    'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  ];

  const SECRET_AUTOCOMPLETE = /password|one-time-code|cc-/i;
  const SECRET_NAME = /passw|пароль/i;
  const MAX_RICH = 20000;
  const SLOW_EDITOR_MS = 1500;
  const seenAsPassword = new WeakSet();

  /** Пароль остаётся паролем, даже если его открыли «глазом» и тип поля стал text. */
  function isSecret(el) {
    if (el.type === 'password') seenAsPassword.add(el);
    return seenAsPassword.has(el) || SECRET_AUTOCOMPLETE.test(el.autocomplete)
      || SECRET_NAME.test(`${el.name} ${el.id}`);
  }

  function activeElement() {
    let element = document.activeElement;
    while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
    return element;
  }

  function editingHost(element) {
    let host = element;
    while (host.parentElement?.isContentEditable) host = host.parentElement;
    return host;
  }

  function selectionOf(element) {
    const root = element.getRootNode();
    return root.getSelection ? root.getSelection() : document.getSelection();
  }

  /**
   * Текст выделения: одна строка на абзац или пункт списка, эмодзи-картинки — своим символом из alt.
   * selection.toString() не годится: он теряет картинки и удваивает переносы между <p>.
   * null — внутри есть картинка или видео без текста, замена бы их стёрла.
   */
  function readRich(range) {
    const long = range.toString();
    if (long.length > MAX_RICH) return { text: long, paragraphs: false };
    let text = '';
    let started = false;
    let needBreak = false;
    let paragraphs = false;
    let media = false;

    const emit = (piece) => {
      if (needBreak && started) text += '\n';
      if (needBreak && started) paragraphs = true;
      needBreak = false;
      started = true;
      text += piece;
    };
    const isBlock = (style) => !/^(inline|contents|none)/.test(style.display);

    const walk = (node) => {
      if (!range.intersectsNode(node)) return;
      if (node.nodeType === Node.TEXT_NODE) {
        const from = node === range.startContainer ? range.startOffset : 0;
        const to = node === range.endContainer ? range.endOffset : node.length;
        let piece = node.data.slice(from, to).replace(/[\uFEFF\u200B]/g, '');
        const { parentElement: parent } = node;
        if (parent && !getComputedStyle(parent).whiteSpace.startsWith('pre')) {
          piece = piece.replace(/[ \t\r\n]+/g, ' ');
          // Отступы в разметке между абзацами — не текст
          if (piece === ' ' && [...parent.children].some((child) => isBlock(getComputedStyle(child)))) return;
        }
        if (piece) emit(piece);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      if (node.tagName === 'BR') {
        const last = !node.nextSibling && isBlock(getComputedStyle(node.parentElement));
        emit(last ? '' : '\n');
        return;
      }
      if (node.tagName === 'IMG' && node.alt) return emit(node.alt);
      if (/^(IMG|VIDEO|AUDIO|IFRAME|CANVAS|OBJECT|TABLE)$/.test(node.tagName)) { media = true; return; }
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.userSelect === 'none') return;
      const block = isBlock(style) && !style.display.startsWith('inline');
      if (block) needBreak = true;
      node.childNodes.forEach(walk);
      if (block) needBreak = true;
    };
    const root = range.commonAncestorContainer;
    if (root.nodeType === Node.TEXT_NODE) walk(root);
    else root.childNodes.forEach(walk);
    return media ? null : { text, paragraphs };
  }

  /** Снимок выделения в редактируемом поле или null. */
  function capture() {
    const el = activeElement();
    if (!el || el === document.body && !el.isContentEditable) return null;

    const isInput = el.tagName === 'INPUT' && INPUT_TYPES.has(el.type);
    if (el.tagName === 'INPUT' && isSecret(el)) return null;
    if (isInput || el.tagName === 'TEXTAREA') {
      if (el.readOnly || el.disabled) return null;
      const { selectionStart: start, selectionEnd: end } = el;
      if (start === end) return null;
      return { kind: 'input', el, start, end, text: el.value.slice(start, end) };
    }

    if (!el.isContentEditable) return null;
    const host = editingHost(el);
    const selection = selectionOf(el);
    if (!selection?.rangeCount || selection.isCollapsed) return null;
    const range = selection.getRangeAt(0).cloneRange();
    if (!host.contains(range.commonAncestorContainer)) return null;
    const content = readRich(range);
    return content && { kind: 'rich', el: host, range, ...content };
  }

  function same(a, b) {
    if (!a || !b) return a === b;
    if (a.el !== b.el || a.text !== b.text) return false;
    if (a.kind === 'input') return a.start === b.start && a.end === b.end;
    return a.range.compareBoundaryPoints(Range.START_TO_START, b.range) === 0
      && a.range.compareBoundaryPoints(Range.END_TO_END, b.range) === 0;
  }

  /** Невидимая копия input/textarea с тем же переносом строк: только так узнаётся место текста внутри. */
  function mirror(el, layer) {
    const style = getComputedStyle(el);
    const box = document.createElement('div');
    for (const name of COPIED_STYLES) box.style[name] = style[name];
    const rect = el.getBoundingClientRect();
    const single = el.tagName === 'INPUT';
    Object.assign(box.style, {
      position: 'fixed', left: `${rect.left}px`, top: `${rect.top}px`, boxSizing: 'border-box',
      // clientWidth без полосы прокрутки
      width: `${el.clientWidth + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth)}px`,
      height: `${rect.height}px`, borderStyle: 'solid', borderColor: 'transparent',
      overflow: 'hidden', pointerEvents: 'none',
      ...(single && { display: 'flex', alignItems: 'center' }),
    });
    const content = document.createElement('div');
    Object.assign(content.style, {
      position: 'relative', left: `${-el.scrollLeft}px`, top: `${-el.scrollTop}px`,
      whiteSpace: single ? 'pre' : 'pre-wrap', overflowWrap: 'break-word',
      ...(single && { flex: '0 0 auto', minWidth: '100%' }),
    });
    const [before, target, after] = ['span', 'span', 'span'].map((tag) => document.createElement(tag));
    // Хвостовой перевод строки в div не занимает места, в textarea занимает
    content.append(before, target, after, '\u200b');
    box.append(content);
    layer.append(box);
    return {
      box,
      target,
      fill(value, start, end) {
        before.textContent = value.slice(0, start);
        target.textContent = value.slice(start, end);
        after.textContent = value.slice(end);
      },
    };
  }

  /** Прямоугольник выделения в координатах окна. */
  function rect(snap, layer) {
    let box;
    if (snap.kind === 'input') {
      const copy = mirror(snap.el, layer);
      copy.fill(snap.el.value, snap.start, snap.end);
      box = copy.target.getBoundingClientRect();
      copy.box.remove();
    } else {
      box = snap.range.getBoundingClientRect();
    }
    // Длинный текст может уходить за край поля: держимся видимой части
    const field = snap.el.getBoundingClientRect();
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    return {
      left: clamp(box.left, field.left, field.right),
      top: clamp(box.top, field.top, field.bottom),
      bottom: clamp(box.bottom, field.top, field.bottom),
    };
  }

  function textOffset(host, container, offset) {
    const range = document.createRange();
    range.setStart(host, 0);
    range.setEnd(container, offset);
    return range.toString().length;
  }

  function rangeAt(host, start, length) {
    const range = document.createRange();
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    let position = 0;
    let started = false;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const next = position + node.length;
      if (!started && start < next) {
        range.setStart(node, start - position);
        started = true;
      }
      if (started && start + length <= next) {
        range.setEnd(node, start + length - position);
        return range;
      }
      position = next;
    }
    return null;
  }

  const forInput = (el, text) => (el.tagName === 'INPUT' ? text.replace(/\s*\n\s*/g, ' ') : text);

  /** Влезет ли перевод: браузер молча обрезал бы его по maxlength. */
  function fits(snap, text) {
    if (snap.kind !== 'input' || snap.el.maxLength < 0) return true;
    return snap.el.value.length - snap.text.length + forInput(snap.el, text).length <= snap.el.maxLength;
  }

  function replaceInput(snap, text) {
    const { el, start, end } = snap;
    const value = forInput(el, text);
    const before = el.value;
    el.focus({ preventScroll: true });
    el.setSelectionRange(start, end);
    // execCommand сохраняет Ctrl+Z и шлёт сайту настоящие события ввода
    document.execCommand('insertText', false, value);
    if (el.value === before) {
      el.setRangeText(value, start, end, 'end');
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: value }));
    }
    return { kind: 'input', el, start, end: el.selectionEnd };
  }

  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const textLength = (host) => textOffset(host, host, host.childNodes.length);

  /**
   * Отдаём текст редактору как вставку из буфера: Lexical, Slate, ProseMirror и Quill обрабатывают её сами.
   * execCommand меняет DOM в обход их модели, и Slate (Discord) после этого перестаёт принимать набор.
   * Простой contenteditable событие не обработает — тогда вставляем по строкам.
   */
  function insertText({ el, paragraphs }, text) {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', text);
    const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true, clipboardData });
    const target = selectionOf(el).anchorNode;
    (target?.nodeType === Node.TEXT_NODE ? target.parentElement : target ?? el).dispatchEvent(paste);
    if (paste.defaultPrevented) return true;
    for (const part of text.split(/(\n)/)) {
      if (part === '\n') document.execCommand(paragraphs ? 'insertParagraph' : 'insertLineBreak');
      else if (part) document.execCommand('insertText', false, part);
    }
    return false;
  }

  async function replaceRich(snap, text) {
    const { el, range } = snap;
    const before = el.innerText;
    const start = textOffset(el, range.startContainer, range.startOffset);
    const untouched = textLength(el) - range.toString().length;
    el.focus({ preventScroll: true });
    const selection = selectionOf(el);
    const current = selection.rangeCount ? selection.getRangeAt(0) : null;
    if (!current || current.toString() !== range.toString()) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
    const takenByEditor = insertText(snap, text);
    // Такие редакторы перерисовывают текст сами, иногда кадром позже
    await nextFrame();
    const deadline = performance.now() + (takenByEditor ? SLOW_EDITOR_MS : 150);
    while (el.innerText === before && performance.now() < deadline) await nextFrame();
    if (el.innerText === before) return null;
    return { kind: 'rich', el, range: rangeAt(el, start, textLength(el) - untouched) };
  }

  /** Заменяет выделенное. Возвращает снимок нового текста или null, если редактор не дал вставить. */
  async function replace(snap, text) {
    return snap.kind === 'input' ? replaceInput(snap, text) : replaceRich(snap, text);
  }

  return { capture, same, fits, isSecret, mirror, rect, replace };
})();
