# Privacy policy / Политика приватности

Extension: **Select Translate** («Перевод выделенного: укр / рус / англ»). Last updated: 29 December 2026.

[English](#english) · [Русский](#русский)

## English

### What leaves your computer

**Text you select.** When text stays selected in an editable field for three seconds, the extension sends that text to Google Translate (`translate.googleapis.com`, or `clients5.google.com` if the first address does not answer) to get the translations. This may be personal data if you select personal data.

- It happens only after you press "Разрешить и перевести" (Allow and translate) in the request shown the first time you select text. Until then nothing is sent.
- Only the selected text and the target language are sent, over HTTPS and without cookies. The page address is not added to the request. As with any connection, Google also sees your IP address and browser version.
- Password fields, card fields recognised by their markup, and read-only fields are skipped. The extension cannot recognise secrets typed into an ordinary text field, so do not select them.
- Google handles the text under [its own privacy policy](https://policies.google.com/privacy). The extension uses free public endpoints of Google Translate; it is not made or endorsed by Google.

**Update check, only in the version downloaded from GitHub.** It asks `api.github.com` for the latest version number when you open the popup and every six hours. No text or settings are sent. GitHub sees your IP address, see [its privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). The version from the Opera add-ons store does not make this request.

### What stays on your computer

- Punctuation is added by a small neural network inside the browser. This step sends nothing.
- Your settings: whether the extension is on, whether punctuation is on, whether you allowed sending text, and in the GitHub version the number of a newer release.
- Selected text and translations are not saved. They stay in memory while the card is open. If the page does not let the extension replace the text, the translation you picked is put on your clipboard.

### What the author gets

Nothing. There is no server, no account, no analytics, no advertising. Data is not sold or shared with anyone other than Google Translate as described above.

### Why it needs access to all sites

You can write text on any site, so the extension has to notice a selection in a text field there. It does not send the rest of the page anywhere.

### How to stop it or delete the data

Turn the extension off with the switch in its popup: selected text is no longer sent. Removing the extension deletes its settings and your permission.

### Contact and changes

Questions: [GitHub issues](https://github.com/vladbogun1/select-translate/issues). Changes to this policy are published on this page, with [their full history](https://github.com/vladbogun1/select-translate/commits/main/PRIVACY.md).

## Русский

### Что уходит с компьютера

**Выделенный текст.** Когда текст в поле ввода выделен три секунды, расширение отправляет его в Google Translate (`translate.googleapis.com`, а если тот не ответил, `clients5.google.com`), чтобы получить переводы. Если выделить личные данные, уйдут и они.

- Это происходит только после кнопки «Разрешить и перевести» в вопросе, который появляется при первом выделении. До этого ничего не отправляется.
- Отправляются только выделенный текст и язык перевода, по HTTPS и без cookies. Адрес страницы к запросу не добавляется. Как при любом соединении, Google видит IP-адрес и версию браузера.
- Поля паролей, поля карт, распознанные по разметке, и поля только для чтения пропускаются. Секрет, набранный в обычном поле, расширение не узнает: не выделяй его.
- Google обрабатывает текст по [своей политике](https://policies.google.com/privacy). Расширение пользуется бесплатными публичными адресами Google Translate, Google его не делал и не одобрял.

**Проверка обновлений, только в версии с GitHub.** При открытии окошка и раз в шесть часов расширение спрашивает у `api.github.com` номер последней версии. Текст и настройки не отправляются. GitHub видит IP-адрес, вот [его политика](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). Версия из магазина Opera этого запроса не делает.

### Что остаётся на компьютере

- Знаки препинания ставит маленькая нейросеть внутри браузера. На этом шаге ничего не отправляется.
- Настройки: включено ли расширение, включены ли знаки препинания, разрешена ли отправка, а в версии с GitHub ещё номер вышедшей версии.
- Выделенный текст и переводы не сохраняются, они в памяти, пока открыта карточка. Если страница не даёт заменить текст, выбранный перевод попадает в буфер обмена.

### Что получает автор

Ничего. Нет сервера, аккаунтов, аналитики и рекламы. Данные не продаются и никому не передаются, кроме Google Translate, как описано выше.

### Зачем доступ ко всем сайтам

Писать можно на любом сайте, и расширение должно заметить там выделение в поле ввода. Остальное содержимое страницы никуда не отправляется.

### Как остановить и удалить данные

Выключи расширение в его окошке: выделенный текст больше не отправляется. При удалении расширения стираются настройки и разрешение.

### Вопросы и изменения

Вопросы: [GitHub Issues](https://github.com/vladbogun1/select-translate/issues). Изменения публикуются на этой странице, есть [вся их история](https://github.com/vladbogun1/select-translate/commits/main/PRIVACY.md).
