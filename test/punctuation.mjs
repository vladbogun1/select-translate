// node test/punctuation.mjs — знаки препинания без браузера. Фразы придуманы в стиле переписки магазина.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPunctuator } from '../extension/punctuation.js';

const file = (name) => fs.readFileSync(new URL(`../extension/${name}`, import.meta.url));
const punctuate = await createPunctuator({
  model: new Uint8Array(file('model/punctuation.onnx')),
  vocabulary: JSON.parse(file('model/pieces.json')),
  wasmBinary: file('vendor/ort-wasm-simd-threaded.wasm'),
});

const same = (text) => [text, text];
const cases = [
  ['привет будет но через неделю', 'Привет, будет, но через неделю'],
  ['добрий день підкажіть чи є цей килимок в наявності', 'Добрий день, підкажіть, чи є цей килимок в наявності'],
  ['я просто думаю чи не буде воно світитись вночі', 'Я просто думаю, чи не буде воно світитись вночі'],
  ['если они застряли в дороге то ждем до среды', 'Если они застряли в дороге, то ждем до среды'],
  // пробел перед запятой убираем, знаки и строчные автора не трогаем
  ['Можно и так , не проблема', 'Можно и так, не проблема'],
  same('Так, є чорна!'),
  same('ок )'),
  same('да'),
  same('Дякую за замовлення 🎉'),
  // номера не разрываются (карта и IBAN выдуманные)
  ['скиньте на карту 4149 4999 1234 5678 и напишите мне', /карту 4149 4999 1234 5678 и/],
  ['реквізити UA21 3223 1300 0002 6007 2335 6600 1 чекаю оплату', /UA21 3223 1300 0002 6007 2335 6600 1/],
  // вопросительное слово в утверждении
  ['когда приедет напишу', /напишу$/],
  ['коли приїде відпишу', /відпишу$/],
  ['кто то уже заказал такую', /такую$/],
  ['где бы я ни был отвечу', /отвечу$/],
  ['вітаю вас з покупкою', 'Вітаю вас з покупкою'],
  ['вітаю з новим роком', 'Вітаю з новим роком'],
  // длинная ссылка не мешает остальным словам
  [`добрий день ось посилання https://example.com/${'a1b2'.repeat(45)} чи є така у вас`, /^Добрий день, ось .*у вас\??$/],
  [`ось коди ${'9f8e7d6c5b4a'.repeat(4)} ${'1a2b3c4d5e6f'.repeat(4)} ${'0f1e2d3c4b5a'.repeat(4)} дякую`, /^Ось коди .*дякую$/],
  ['hello how much is it', /^Hello,? how much is it\??$/],
  ['п\'ять штук є треба ще', /^П'ять штук є/],
  ['а, понятно тогда ждем', /^А, понятно/],
  ['добрий день підкажіть чи є мʼяч в наявності', /^Добрий день, підкажіть, чи є мʼяч/],
  ['це коштує прим. двісті гривень', /прим\. двісті/],
  ['что? где вы сейчас находитесь', /^Что\? Где/],
  ['набери git add . и потом закоммить', /git add \. и/],
];
for (const [from, to] of cases) {
  const result = await punctuate(from);
  if (process.env.VERBOSE) console.log(result);
  if (to instanceof RegExp) assert.match(result, to);
  else assert.equal(result, to);
}

// Слова, строки и пробелы внутри длинного текста остаются на месте
const long = 'привет мышка едет но будет после праздников\n\n  коврик 40x45  есть\tв наличии а рукав закончился 😀\n'.repeat(25);
const words = (text) => text.replace(/[,.?]/g, '').toLowerCase();
const result = await punctuate(long);
assert.equal(words(result), words(long));
assert.ok(result.length > long.length + 50);
console.log('ok   знаки препинания');
