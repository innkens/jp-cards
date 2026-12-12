# Аудио Minna

Все семь аудиоколлекций используют сохранённые MP3 3A Corporation из src/minna-media.json. Диалоги и аудиозадания воспроизводятся целиком в исходном делении издателя на дорожки. Просмотр PDF и тетрадей не запускает отдельный звук. Список дорожек в окне просмотра использует тот же элемент audio, что и карточки томов.

При ошибке загрузки внешний трек можно открыть на сайте издателя по ссылке из сообщения плеера. Доступность внешнего аудио проверяется отдельно от VOICEVOX, Chirp и голоса браузера.

## Генерация собственных записей

Включите Cloud Text-to-Speech API в проекте Google Cloud и настройте Application Default Credentials в среде выполнения команды. При локальной работе можно использовать gcloud auth application-default login. Если проект квот задаётся отдельно, укажите GOOGLE_CLOUD_QUOTA_PROJECT. Файлы учётных данных храните вне репозитория.

    npm ci
    npm run minna:audio -- --list
    npm run minna:audio -- --all
    npm run minna:audio -- --lesson elementary-1/4
    npm run minna:audio -- --id day-hi --force
    npm run minna:audio -- --id day-hi --replace /path/to/recording.mp3
    npm run build

Голос по умолчанию ja-JP-Chirp3-HD-Aoede. Другой японский голос Chirp 3: HD можно указать через --voice или MINNA_TTS_VOICE. Текст передаётся целиком, а чтение фраз переопределяется через Yomigana.

Записи объявляются в src/minna-audio/records.json. У общей записи один ID и список уроков в lessons. Новое чтение того же написания требует отдельного ID. Команда обновляет src/minna-audio/assets.json и сохраняет MP3 рядом. Актуальные записи пропускаются, предыдущий файл остаётся доступен при сбое. Ручная замена сохраняется до изменения текста или чтения либо принудительной перегенерации. Для публикации готовые MP3 и assets.json нужно включить в сборку сайта.

[Google Cloud Chirp 3: HD](https://docs.cloud.google.com/text-to-speech/docs/chirp3-hd) · [Application Default Credentials](https://cloud.google.com/docs/authentication/provide-credentials-adc)
