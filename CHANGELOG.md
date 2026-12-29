# Changelog

## 1.3.1

- Shorter `short_name`, so the Opera add-ons store accepts the package.

## 1.3.0

- A small neural network adds commas, full stops, question marks and capital letters before translating. It runs inside the browser, and the row in your own language now offers the same text with punctuation.
- A switch for it in the popup.
- The first time you select text, the extension asks for permission to send it to Google Translate. Nothing is sent before that.
- [Privacy policy](PRIVACY.md).
- A separate package without self-updating for the Opera add-ons store.
- The download grew to about 31 MB because of the network.

## 1.2.0

- `update.bat` downloads the latest release and replaces the files; the extension restarts itself.
- An arrow on the toolbar icon and a line in the popup when a new version is out.
- Extension icon.

## 1.1.0

- Tabs opened before installation are connected without a reload.
- Popup with an on/off switch and connection status, instead of silently toggling on click.
- The card no longer waits for the mouse button release, which Opera's own selection bar might intercept.

## 1.0.0

- Select text in an input, wait three seconds, pick a Ukrainian, Russian or English translation, and it replaces the selection with an animation.
