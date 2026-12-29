<p align="center">
  <img src="docs/banner.png" alt="Select Translate: select your text, wait, click the translation" width="100%">
</p>

<p align="center">
  <a href="https://github.com/vladbogun1/select-translate/releases/latest"><img src="https://img.shields.io/github/v/release/vladbogun1/select-translate?style=flat-square&color=5b3fd6&label=release" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/manifest-v3-8b6cff?style=flat-square" alt="Manifest V3">
  <img src="https://img.shields.io/badge/Chromium-116%2B-2b2940?style=flat-square" alt="Chromium 116 or newer">
  <a href="LICENSE"><img src="https://img.shields.io/github/license/vladbogun1/select-translate?style=flat-square&color=6a6a76" alt="MIT License"></a>
</p>

<p align="center">
  <b>English</b> · <a href="README.ru.md">Русский</a>
</p>

---

A browser extension for people who reply in more than one language. Write in the language you think in, select the text, and three seconds later the Ukrainian, Russian and English versions are right there. Click one and it takes the place of your text, inside the same input.

<p align="center">
  <img src="docs/demo.gif" alt="A Ukrainian reply is selected in a chat, a card with three translations appears, and the English one replaces the text word by word" width="800">
</p>

## What it does

- **Shows the result before you choose.** Each option is the finished translation, not a language name.
- **Replaces in place.** Only the selected part changes, and <kbd>Ctrl</kbd>+<kbd>Z</kbd> brings the original back.
- **Works in real editors.** Plain inputs, text areas and rich editors built on Lexical, ProseMirror, Slate or Quill.
- **Keeps line breaks, lists and emoji.**
- **Stays out of the way.** <kbd>Esc</kbd> closes the card, and the toolbar icon has an on/off switch.
- **Updates with one double-click** on Windows.

The extension's interface is in Russian.

## Install

1. Download [`select-translate.zip`](https://github.com/vladbogun1/select-translate/releases/latest/download/select-translate.zip) and unzip it somewhere permanent. The browser loads the extension from that folder, so don't delete it.
2. Open `chrome://extensions`, or `opera://extensions` in Opera.
3. Turn on **Developer mode**, click **Load unpacked** and pick the `extension` folder inside.

Tabs that are already open are connected automatically.

**Opera:** its own blue "Search / Copy" bar also appears on selected text and can cover the card. You can turn it off at `opera://settings/searchPopup`.

## Update

Run `update.bat` in the folder you unzipped. It downloads the latest release and replaces the files; the extension notices and restarts itself within a minute. When a new version is out, an arrow appears on the toolbar icon.

On macOS and Linux, replace the `extension` folder with the one from the new release.

## Privacy

- Text you keep selected in an editable field for three seconds is **sent to Google Translate**. Nothing else on the page is.
- Password fields are skipped, including passwords revealed with the "eye" button.
- Once every six hours, and when you open the popup, the extension asks GitHub for the latest version number.
- No accounts, no analytics, no server of its own.

## Limits

- Translation goes through Google's free, unofficial endpoints. They need no key, but they can be rate-limited or change without notice.
- Google Docs draws its own text, so the extension can't work there.
- Bold text and links inside the replaced fragment may be lost.
- Up to 5,000 characters at a time.

## How it works

| File | Responsibility |
|---|---|
| [`main.js`](extension/main.js) | Watches the selection, runs the timer, handles clicks |
| [`field.js`](extension/field.js) | Reads and replaces text, hiding the difference between inputs and rich editors |
| [`picker.js`](extension/picker.js) | The card, in its own shadow DOM and the browser's top layer |
| [`morph.js`](extension/morph.js) | The word-by-word animation |
| [`background.js`](extension/background.js) | Translation requests and connecting open tabs |
| [`update.js`](extension/update.js) | Restart after an update, check for new releases |

Three details that took some work:

- **Rich editors keep their own copy of the text.** Changing the page directly left Slate unable to accept typing, so the translation is handed over as a paste event, which these editors process themselves.
- **The animation never touches your text.** The real replacement happens at once. The animated words are drawn on top, over text hidden with the CSS Custom Highlight API.
- **A double-click can't hit the site.** The card closes on the first click, so the second one is swallowed before it reaches a Send button underneath.

## Development

No build step and no runtime dependencies: load the `extension` folder and edit.

```bash
npm install
npm test        # end-to-end tests in real Chrome with a temporary profile
npm run build   # dist/select-translate.zip
```

The tests need Chrome and internet access: they also run against the live demo pages of Lexical, ProseMirror, Slate and Quill. Pushing a `v*` tag publishes a release.

## License

[MIT](LICENSE)
