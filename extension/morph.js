// Анимация замены: старые слова растворяются, новые проявляются на своих местах.
// Настоящий текст к этому моменту уже вставлен — анимация рисуется слоем поверх и ничего не меняет в поле.
const STMorph = (() => {
  const OUT_MS = 180;
  const IN_MS = 340;
  const IN_DELAY_MS = 110;
  const STAGGER_TOTAL_MS = 320;
  const MAX_WORDS = 300;
  const ACCENT = '#8b6cff';
  const FONT_STYLES = [
    'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch', 'fontKerning', 'fontVariant',
    'fontFeatureSettings', 'letterSpacing', 'textTransform', 'color', 'direction',
  ];

  function wordsInRange(range) {
    const words = [];
    const root = range.commonAncestorContainer;
    const nodes = [];
    if (root.nodeType === Node.TEXT_NODE) nodes.push(root);
    else {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) if (range.intersectsNode(walker.currentNode)) nodes.push(walker.currentNode);
    }
    const piece = document.createRange();
    for (const node of nodes) {
      const from = node === range.startContainer ? range.startOffset : 0;
      const to = node === range.endContainer ? range.endOffset : node.length;
      const style = node.parentElement && getComputedStyle(node.parentElement);
      if (!style) continue;
      const look = Object.fromEntries(FONT_STYLES.map((name) => [name, style[name]]));
      for (const match of node.data.slice(from, to).matchAll(/\S+/g)) {
        piece.setStart(node, from + match.index);
        piece.setEnd(node, from + match.index + match[0].length);
        const box = piece.getClientRects()[0];
        if (box?.width) words.push({ text: match[0], box, look });
        if (words.length > MAX_WORDS) return [];
      }
    }
    return words;
  }

  /** Слова снимка с их местом на экране. Вызывать до замены для старого текста и после — для нового. */
  function measure(snap, layer) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return [];
    if (snap.kind === 'rich') return snap.range ? wordsInRange(snap.range) : [];
    const copy = STField.mirror(snap.el, layer);
    copy.fill(snap.el.value, snap.start, snap.end);
    const words = copy.target.firstChild ? wordsInRange(rangeOf(copy.target)) : [];
    copy.box.remove();
    return words;
  }

  function rangeOf(element) {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range;
  }

  /** Прячет новый текст на время анимации. Возвращает функцию возврата или null, если спрятать нельзя. */
  function hide(snap, layer) {
    if (snap.kind === 'rich') {
      if (!CSS.highlights || snap.el.getRootNode() !== document) return null;
      CSS.highlights.set('st-hidden', new Highlight(snap.range));
      return () => CSS.highlights.delete('st-hidden');
    }
    // Внутри input часть текста спрятать нельзя: прячем весь, а соседний текст показывает копия поля
    const { el } = snap;
    const copy = STField.mirror(el, layer);
    copy.fill(el.value, snap.start, snap.end);
    copy.target.style.color = 'transparent';
    const name = '-webkit-text-fill-color';
    const old = [el.style.getPropertyValue(name), el.style.getPropertyPriority(name)];
    el.style.setProperty(name, 'transparent', 'important');
    return () => {
      copy.box.remove();
      if (old[0]) el.style.setProperty(name, ...old);
      else el.style.removeProperty(name);
      if (!el.getAttribute('style')) el.removeAttribute('style');
    };
  }

  function ghost(word, stage, origin) {
    const span = document.createElement('span');
    span.textContent = word.text;
    Object.assign(span.style, word.look, {
      position: 'absolute', whiteSpace: 'pre',
      left: `${word.box.left - origin.left}px`, top: `${word.box.top - origin.top}px`,
      lineHeight: `${word.box.height}px`,
    });
    stage.append(span);
    return span;
  }

  /** Проигрывает переход; любое действие пользователя обрывает его сразу. */
  async function play(oldWords, snap, layer) {
    const newWords = measure(snap, layer);
    if (!newWords.length) return;
    const reveal = hide(snap, layer);
    if (!reveal) return;

    const origin = snap.el.getBoundingClientRect();
    const stage = document.createElement('div');
    stage.className = 'stage';
    Object.assign(stage.style, {
      left: `${origin.left}px`, top: `${origin.top}px`,
      width: `${origin.width}px`, height: `${origin.height}px`,
    });
    layer.append(stage);

    const animations = [];
    for (const word of oldWords) {
      animations.push(ghost(word, stage, origin).animate([
        { opacity: 1, filter: 'blur(0)', transform: 'none' },
        { opacity: 0, filter: 'blur(5px)', transform: 'translateY(-5px)' },
      ], { duration: OUT_MS, easing: 'ease-in', fill: 'both' }));
    }
    const step = Math.min(35, STAGGER_TOTAL_MS / newWords.length);
    newWords.forEach((word, index) => {
      animations.push(ghost(word, stage, origin).animate([
        { opacity: 0, filter: 'blur(6px)', transform: 'translateY(6px)', color: ACCENT },
        { opacity: 1, filter: 'blur(0)', transform: 'none', color: ACCENT, offset: 0.6 },
        { opacity: 1, filter: 'blur(0)', transform: 'none', color: word.look.color },
      ], { duration: IN_MS, delay: IN_DELAY_MS + index * step, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'both' }));
    });

    const interrupt = new AbortController();
    const interrupted = new Promise((resolve) => {
      for (const type of ['keydown', 'beforeinput', 'scroll', 'resize', 'wheel', 'blur']) {
        addEventListener(type, resolve, { capture: true, passive: true, signal: interrupt.signal });
      }
    });
    try {
      await Promise.race([interrupted, Promise.allSettled(animations.map((a) => a.finished))]);
    } finally {
      interrupt.abort();
      reveal();
      stage.remove();
    }
  }

  return { measure, play };
})();
