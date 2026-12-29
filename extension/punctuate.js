import { createPunctuator } from './punctuation.js';

const TIMEOUT_MS = 5000;
const FOREIGN = /[^\P{L}a-zа-яёіїєґʼ]/iu; // словарь сети урезан до кириллицы и простой латиницы

let loading;
let last = {};

/** Сеть занимает десятки мегабайт памяти, поэтому грузится при первом переводе, а не при старте. */
function load() {
  const file = (path) => fetch(chrome.runtime.getURL(path));
  loading ??= Promise.all([
    file('model/punctuation.onnx').then((response) => response.arrayBuffer()),
    file('model/pieces.json').then((response) => response.json()),
  ]).then(([model, vocabulary]) => createPunctuator({
    model: new Uint8Array(model),
    vocabulary,
    wasmPaths: { wasm: chrome.runtime.getURL('vendor/ort-wasm-simd-threaded.wasm') },
  }));
  loading.catch(() => { loading = null; });
  return loading;
}

async function run(text) {
  const { punctuation = true } = await chrome.storage.local.get('punctuation');
  if (!punctuation || FOREIGN.test(text)) return text;
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(reject, TIMEOUT_MS, new Error('timeout')); });
  try {
    return await Promise.race([load().then((punctuate) => punctuate(text)), timeout]);
  } catch (error) {
    console.warn('Знаки не расставлены:', error); // перевод важнее: отдаём текст как был
    return text;
  } finally {
    clearTimeout(timer);
  }
}

/** Текст со знаками препинания. Три языка просят его одновременно, считаем один раз. */
export function punctuate(text) {
  if (last.text !== text) {
    const entry = { text, result: run(text) };
    last = entry;
    entry.result.finally(() => setTimeout(() => { if (last === entry) last = {}; }, 2000));
  }
  return last.result;
}
