# Opera add-ons store listing

Package: `select-translate-opera.zip` from the [latest release](https://github.com/vladbogun1/select-translate/releases/latest).
Screenshots (612×408): `docs/store/`. Rebuild them with `node scripts/store-shots.mjs`.

| Field | Value |
|---|---|
| Privacy policy | https://github.com/vladbogun1/select-translate/blob/main/PRIVACY.md |
| Source code | https://github.com/vladbogun1/select-translate |
| Support | https://github.com/vladbogun1/select-translate/issues |
| License | MIT |

## Summary (English)

Select text you typed, wait three seconds, and pick a ready Ukrainian, Russian or English translation to replace it.

## Description (English)

Write a message in your own language and send it in another one, without leaving the text field.

How to use it:
1. Select text you typed in any text field.
2. Keep it selected for three seconds. A small card with Ukrainian, Russian and English versions appears next to it.
3. Click a version. It replaces the selected text with a short animation. Press Esc to close the card.

The extension also adds missing commas, full stops, question marks and capital letters. A small neural network does this inside your browser.

The button on the toolbar opens a popup with two switches: one for the extension, one for punctuation. The interface is in Russian.

Privacy: the first time you select text, the extension asks for permission to send selected text to Google Translate. Nothing is sent before you agree. Password fields are skipped. The extension has no server, analytics or ads.

Limits: it does not work in Google Docs or on internal browser pages. This is an independent project, not affiliated with Google.

## Summary (Russian)

Выдели написанный текст, подожди три секунды и выбери готовый перевод: украинский, русский или английский.

## Description (Russian)

Пиши на своём языке, а отправляй на другом, не выходя из поля ввода.

Как пользоваться:
1. Выдели текст, который написал в любом поле ввода.
2. Подожди три секунды. Рядом появится карточка с украинским, русским и английским вариантом.
3. Нажми на нужный, и он с короткой анимацией заменит выделенный текст. Esc закрывает карточку.

Расширение ещё и расставляет пропущенные запятые, точки, вопросительные знаки и заглавные буквы. Это делает маленькая нейросеть прямо в браузере.

Кнопка на панели открывает окошко с двумя выключателями: для всего расширения и для знаков препинания.

Приватность: при первом выделении расширение спросит разрешение отправлять выделенный текст в Google Translate. До согласия ничего не уходит. Поля паролей пропускаются. Своего сервера, аналитики и рекламы нет.

Ограничения: не работает в Google Docs и на служебных страницах браузера. Это независимый проект, не связанный с Google.

## Notes for the reviewer (English)

- How to test: type a Russian or Ukrainian sentence in any text field, select it and wait three seconds. In the request press the first button, "Разрешить и перевести" (Allow and translate). The second button means "Do not allow and turn off", the third opens the privacy policy.
- Our own code is not minified. Source: https://github.com/vladbogun1/select-translate. The package is made by `node scripts/build.mjs`, which removes the self-update code used only outside the store.
- `vendor/ort.wasm.bundle.min.mjs` and `vendor/ort-wasm-simd-threaded.wasm` are unmodified files of onnxruntime-web 1.31.1 by Microsoft: https://www.npmjs.com/package/onnxruntime-web/v/1.31.1
- `model/punctuation.onnx` is data for that library: a neural network for punctuation. Its origin is in `THIRD_PARTY.md`. This is why the package is about 31 MB and why the manifest has `wasm-unsafe-eval`.
- No remote code is loaded. The only network requests are the text sent to Google Translate after consent.
- Permissions: access to all sites is needed because people write on any site; `scripting` connects tabs that were open before installation; `storage` keeps the switches and the consent.
