// Знаки препинания маленькой нейросетью, прямо в браузере: текст для этого никуда не отправляется.
// Правило: только добавляем. Слова, знаки и заглавные автора остаются как есть,
// убираем лишь пробел перед запятой и точкой.
import * as ort from './vendor/ort.wasm.bundle.min.mjs';

const UNK = 0;
const BOS = 1;
const EOS = 2;
const MAX_TOKENS = 110;  // сеть принимает 128
const OVERLAP = 6;       // слов общего контекста у соседних кусков
const MAX_WORD_TOKENS = 20; // длинной ссылке хватит начала, иначе она съедает место у соседних слов
const MIN_WORDS = 3;
// Насколько сеть должна быть уверена. Подобрано на живой переписке: лишний знак хуже пропущенного
export const SURE = { ',': 0.6, '.': 0.6, '?': 0.6, end: 0.7, asks: 0.02 };
const LABELS = ['', '.', ',', '?', '?', ',', '.', ',', '', '.', '?', ',', '', '.', ',', ','];

// Приветствие, после которого люди почти всегда забывают запятую
const HELLO = /^(?:(?:добр(?:ий|ый|ого|ое|рого)\s+(?:день|дня|вечір|вечер|вечора|ранок|утро))|привіт|привет|вітаю|здравствуйте)$/i;
// «Вітаю з покупкою», «привет всем»: запятой нет
const HELLO_WHOM = /^(?:вас|вам|тебе|тебя|всім|всем|усім|з|із|зі|с|со|від|от)$/i;
// Слова, с которых начинается вопрос: достаточно слабого подтверждения сети. «Когда», «где», «кто» сюда нельзя:
// ими начинаются и утверждения («когда приедет напишу»)
const ASKS = /^(?:чи|скільки|сколько|який|яка|яке|які|какой|какая|какое|какие|чому|почему|зачем|навіщо)$/i;
const SHORTENED = /^(?:прим|напр|просп|корп|моск|київ|укр|англ|кирил|макс|мін|мин|приб|орієнт|ориент)$/i;

export function createTokenizer({ pieces, scores }) {
  const ids = new Map(pieces.map((piece, id) => [piece, id]));
  const longest = pieces.reduce((max, piece) => Math.max(max, piece.length), 0);
  const unknown = Math.min(...scores) - 10;

  /** Самое вероятное разбиение слова на кусочки словаря (unigram SentencePiece). */
  return (word) => {
    const chars = [...`▁${word.normalize('NFKC').toLowerCase()}`];
    const best = [{ score: 0 }];
    for (let end = 1; end <= chars.length; end++) {
      let piece = '';
      for (let start = end - 1; start >= 0 && end - start <= longest; start--) {
        piece = chars[start] + piece;
        const id = ids.get(piece) ?? (end - start === 1 ? UNK : null);
        if (id === null) continue;
        const score = best[start].score + (id === UNK ? unknown : scores[id]);
        if (!best[end] || score > best[end].score) best[end] = { score, id, start };
      }
    }
    const result = [];
    for (let at = chars.length; at > 0; at = best[at].start) {
      if (best[at].id !== UNK || result[0] !== UNK) result.unshift(best[at].id);
    }
    return result.slice(0, MAX_WORD_TOKENS);
  };
}

/** Делит слова на куски, которые помещаются в сеть; соседние куски перекрываются. */
function chunks(tokens) {
  const result = [];
  for (let from = 0; from < tokens.length;) {
    let to = from;
    let size = 0;
    while (to < tokens.length && (to === from || size + tokens[to].length <= MAX_TOKENS)) size += tokens[to++].length;
    result.push({ from, to });
    if (to === tokens.length) break;
    from = Math.max(from + 1, to - OVERLAP);
  }
  return result;
}

/** Для каждого слова — вероятности знаков после него. */
async function predict(session, tokens) {
  const result = [];
  for (const { from, to } of chunks(tokens)) {
    const part = tokens.slice(from, to);
    const ids = [BOS, ...part.flat(), EOS];
    const input = new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]);
    const { post_logits: { data, dims } } = await session.run({ input_ids: input });
    const width = dims[2];
    let end = 0;
    part.forEach((word, i) => {
      end += word.length;
      // В перекрытии начало куска видит меньше контекста, его берём из предыдущего
      if (i < OVERLAP / 2 && result[from + i]) return;
      const logits = data.subarray(end * width, (end + 1) * width);
      const top = Math.max(...logits);
      const marks = { '': 0, '.': 0, ',': 0, '?': 0 };
      let sum = 0;
      logits.forEach((value, label) => {
        const weight = Math.exp(value - top);
        marks[LABELS[label]] += weight;
        sum += weight;
      });
      for (const mark in marks) marks[mark] /= sum;
      result[from + i] = marks;
    });
  }
  return result;
}

const bare = (word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}+]+$/gu, '');

function chooseMark(words, i, marks, sentence, english) {
  const { raw, last, lineEnd } = words[i];
  if (!/[\p{L}\p{N}]$/u.test(raw)) return ''; // автор уже поставил знак, скобку или смайлик
  const first = bare(words[sentence].raw);
  if (last || lineEnd) {
    // «Когда приедет, напишу» — уже не вопрос
    const simple = !words.slice(sentence, i).some((word) => word.raw.endsWith(',') || word.mark === ',');
    const asks = simple && ASKS.test(first) && marks['?'] > SURE.asks;
    return i > sentence && (marks['?'] > SURE.end || asks) ? '?' : '';
  }
  const next = words[i + 1].raw;
  if (/^[^\p{L}\p{N}«"'(]/u.test(next)) return ''; // дальше тире, смайлик или отдельно стоящая запятая
  if (i - sentence < 2 && HELLO.test(words.slice(sentence, i + 1).map((word) => bare(word.raw)).join(' '))) return HELLO_WHOM.test(bare(next)) ? '' : ',';
  if (/\d$/.test(raw) && /^\d/.test(next)) return ''; // номер карты, телефон, IBAN
  const mark = Object.keys(marks).reduce((a, b) => (marks[b] > marks[a] ? b : a));
  if (marks[mark] < SURE[mark]) return '';
  // Точка после одной буквы («розміри М, Л»), внутри названия («а9 плюс») и перед ним («навушники mchose») почти всегда ошибка
  if ((mark === '.' || mark === '?') && (bare(raw).length < 2 || /\p{L}\d/u.test(raw) || /^\d/.test(next) || (!english && /^[a-z]/i.test(next)))) return '';
  return mark;
}

/** Собирает текст обратно: исходные пробелы и слова плюс знаки и заглавные в начале предложений. */
function assemble(text, words, marks) {
  const english = !/[а-яёіїєґ]/i.test(text);
  // Латиница в русском и украинском тексте — это названия, их не трогаем
  const first = english ? /^(["'(]*)([a-z])(?=[a-z']*[,.!?]*$)/ : /^(["'«(]*)([а-яёіїєґ])(?=['’ʼ]?[а-яёіїєґ]|[,.!?]*$)/;
  let result = '';
  let at = 0;
  let sentence = 0;
  let capital = true;
  words.forEach((word, i) => {
    result += text.slice(at, word.start);
    at = word.start + word.raw.length;
    const mark = chooseMark(words, i, marks[i], sentence, english);
    word.mark = mark;
    result += (capital ? word.raw.replace(first, (_, open, letter) => open + letter.toUpperCase()) : word.raw) + mark;
    capital = /[.?!]$/.test(word.raw + mark) && !/\d\.$|\.\.$/.test(word.raw) && (Boolean(mark) || /[?!]$/.test(word.raw) || (bare(word.raw).length > 3 && !SHORTENED.test(bare(word.raw))));
    if (capital || word.lineEnd) sentence = i + 1;
  });
  return result + text.slice(at);
}

export async function createPunctuator({ model, vocabulary, wasmBinary, wasmPaths }) {
  ort.env.wasm.numThreads = 1;
  if (wasmBinary) ort.env.wasm.wasmBinary = wasmBinary;
  if (wasmPaths) ort.env.wasm.wasmPaths = wasmPaths;
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  const tokenize = createTokenizer(vocabulary);

  return async (source) => {
    const text = source.replace(/(?<=[\p{L}\p{N})]) +(?=[,?!]+(?:\s|$))|(?<=[а-яёіїєґ]) +(?=\.(?:\s|$))/giu, ''); // «так , не» → «так, не», но «git add .» цел
    const words = [...text.matchAll(/\S+/g)].map(({ 0: raw, index }) => ({
      raw, start: index, lineEnd: /^[^\S\n]*\n/.test(text.slice(index + raw.length)),
    }));
    if (words.length < MIN_WORDS) return text;
    words.at(-1).last = true;
    const tokens = words.map(({ raw }) => tokenize(raw.replace(/^[.,!?:;…]+|[.,!?:;…]+$/g, '').replace(/[’ʼ]/g, "'") || '-'));
    return assemble(text, words, await predict(session, tokens));
  };
}
