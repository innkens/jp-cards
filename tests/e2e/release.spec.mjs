import { test, expect } from '@playwright/test';

async function open(page, route, testInfo) {
  const response = await page.goto(route);
  expect(response?.ok(), 'Страница должна ответить 2xx').toBeTruthy();
  const label = page.locator('[data-build-label]');
  await expect(label).toContainText(/v\d+\.\d+\.\d+/u);
  testInfo.annotations.push({ type: 'Сборка', description: (await label.innerText()).trim() });
  const changelog = page.getByRole('button', { name: 'Понятно', exact: true });
  if (await changelog.isVisible()) await changelog.click();
}

test('Колода создаётся и остаётся после перезагрузки', async ({ page }, testInfo) => {
  await open(page, '/', testInfo);
  await page.getByRole('button', { name: 'Новая колода', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Название').fill('QA: новая колода');
  await dialog.getByRole('button', { name: 'Создать', exact: true }).click();
  await expect(page.getByText('QA: новая колода', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('QA: новая колода', { exact: true })).toBeVisible();
});

test('JSON восстанавливает карточку с прогрессом и история остаётся после перезагрузки', async ({ page }, testInfo) => {
  await open(page, '/', testInfo);
  const progress = { dueAt: Date.UTC(2030, 0, 15), interval: 7, lastGrade: 2, reps: 4 };
  const review = { id: 'qa-review', cardId: 'qa-card', at: Date.UTC(2030, 0, 8), grade: 2 };
  const backup = {
    version: 3,
    decks: [{ id: 'qa-deck', title: 'QA: восстановленная колода' }],
    cards: [{ id: 'qa-card', deckId: 'qa-deck', word: '猫', reading: 'ねこ', ...progress }],
    reviews: [review],
  };
  await page.getByText('Инструменты', { exact: true }).click();
  await page.getByRole('link', { name: 'Настройки сайта' }).click();
  await expect(page.getByRole('heading', { name: 'Мои данные' })).toBeVisible();
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Восстановить из копии', exact: true }).click();
  await (await chooserPromise).setFiles({
    name: 'qa-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
  });
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('combobox', { name: 'mode', exact: true })).toHaveValue('merge');
  await dialog.getByRole('button', { name: 'Импортировать', exact: true }).click();
  await expect(page.getByText('QA: восстановленная колода', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('QA: восстановленная колода', { exact: true })).toBeVisible();
  const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('jp-cards.v3')));
  expect(restored.cards.find(card => card.id === 'qa-card')).toMatchObject({ word: '猫', ...progress });
  expect(restored.reviews).toContainEqual(review);
});

test('Готовая запись VOICEVOX скачивается и начинает воспроизводиться', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    document.addEventListener('playing', event => {
      const media = event.target;
      if (media instanceof HTMLMediaElement) window.__qaPlaying = media.currentSrc;
    }, true);
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      // The app may use an Audio object detached from the document.
      this.addEventListener('playing', () => { window.__qaPlaying = this.currentSrc; }, { once: true });
      return play.apply(this, args);
    };
  });
  await open(page, '/speak', testInfo);
  await page.getByRole('textbox', { name: 'Японский текст', exact: true }).fill('こんにちは。');
  const [clip] = await Promise.all([
    page.waitForResponse(r => /\/voicevox\/konnichiwa\.wav(?:$|\?)/u.test(r.url()) && r.ok()),
    page.getByRole('region', { name: 'Плеер', exact: true }).getByRole('button', { name: 'Озвучить', exact: true }).click(),
  ]);
  expect(clip.headers()['content-type']).toMatch(/audio\/wav/u);
  await expect.poll(() => page.evaluate(() => window.__qaPlaying ?? '')).toMatch(/\/voicevox\/konnichiwa\.wav(?:$|\?)/u);
});
