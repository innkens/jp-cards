const samples = new Map([
  ['こんにちは', 'konnichiwa'],
  ['こんにちは。', 'konnichiwa'],
  ['ひ', 'hi'],
  ['みっか', 'mikka'],
  ['日曜日', 'nichiyoubi'],
  ['にちようび', 'nichiyoubi'],
  ['今日は日曜日です。', 'kyou'],
]);

export function preparedJapaneseClip(text, reading, pitch) {
  if (pitch !== 1) return null;
  const key = (reading || text).trim().normalize('NFC');
  const sample = samples.get(key);
  return sample ? new URL(`./voicevox/${sample}.wav`, import.meta.url).href : null;
}
