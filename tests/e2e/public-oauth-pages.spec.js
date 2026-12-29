import { expect, test } from './fixtures.js';

test('public Google OAuth disclosure pages are accessible and responsive without signing in', async ({ page }) => {
  test.setTimeout(60000);
  await page.goto('/');
  await expect(page.locator('.auth-foot a[href="/product.html"]')).toHaveText('Возможности');
  await expect(page.locator('.auth-foot a[href="/privacy.html"]')).toHaveText('Конфиденциальность');

  for (const [path, heading] of [
    ['/privacy.html', 'Политика конфиденциальности'],
    ['/terms.html', 'Условия использования'],
  ]) {
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto(path);
      await expect(page.locator('h1')).toHaveText(heading);
      await expect(page.locator('details[lang="en"] summary')).toHaveText('English version');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      await page.locator('details[lang="en"] summary').click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      const boxes = await page.locator('.top nav a:visible, .foot a').evaluateAll(links =>
        links.map(link => {
          const { x, width } = link.getBoundingClientRect();
          return { x, width };
        }),
      );
      for (const box of boxes) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      }
    }
  }

  await page.goto('/about.html');
  await expect(page).toHaveURL(/\/product\.html$/);
  await page.goto('/about.html#english');
  await expect(page).toHaveURL(/\/product-en\.html$/);

  await page.goto('/privacy.html');
  await expect(page.locator('main')).toContainText('gmail.send');
  await expect(page.locator('main')).toContainText('Limited Use');
  await expect(page.locator('a[href="https://developers.google.com/terms/api-services-user-data-policy"]').first()).toBeVisible();
});

test('guided demos show the selected scenario and stay within the phone and tablet width', async ({ page }) => {
  test.setTimeout(90000);
  for (const ru of [true, false]) {
    await page.goto(ru ? '/product.html' : '/product-en.html');
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({ width, height: width === 320 ? 640 : 900 });
      const steps = page.locator('.demo-steps');
      await expect(steps.locator('a')).toHaveCount(4);
      await expect(steps.locator('[href="#panel-files"]')).toContainText(ru ? 'Попробовать поиск' : 'Try search');
      await steps.locator('[href="#panel-files"]').click();
      await expect(page.locator('.demo-continue a')).toContainText(ru ? 'База знаний' : 'Knowledge base');
      await expect(page.locator('.demo-guide')).toContainText('MP4');
      await expect(page.locator('#tab-files')).toBeFocused();
      await page.locator('.demo-continue a').click();
      await expect(page.locator('#tab-knowledge')).toBeFocused();
      await page.goBack();
      await expect(page.locator('#tab-files')).toHaveAttribute('aria-selected', 'true');
      await page.locator('.demo-continue button').click();
      await expect(page.locator('#tab-projects')).toHaveAttribute('aria-selected', 'true');
      await steps.locator('[href="#panel-knowledge"]').click();
      await expect(page.locator('.demo-guide')).toContainText(ru ? 'версии' : 'versions');
      await steps.locator('[data-demo-task]').click();
      await expect(page.locator('dialog[open]')).toBeVisible();
      await page.keyboard.press('Escape');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    }
  }
});

for (const ru of [true, false]) {
  for (const width of [1440, 390]) {
    test(`deployment acceptance: public capabilities demos work in ${ru ? 'RU' : 'EN'} at ${width}px`, async ({ page }) => {
      test.setTimeout(60000);
      await page.setViewportSize({ width, height: 900 });
      await page.goto(ru ? '/product.html' : '/product-en.html');
      const text = (en, russian) => (ru ? russian : en);
      await expect(page.locator('footer a[href="https://smena.agency"] .agency-wordmark')).toBeVisible();
      await expect(page.locator('a[href^="/about.html"]')).toHaveCount(0);
      const chooseScenario = async label => {
        const tab = page.getByRole('tab', { name: label, exact: true });
        if (await tab.isVisible()) await tab.click();
        else {
          const more = page.getByRole('combobox', { name: text('More sections', 'Другие разделы'), exact: true });
          await expect(more).toBeVisible();
          await more.selectOption({ label });
          await expect(tab).toBeFocused();
        }
        await expect(tab).toBeVisible();
        await expect(tab).toHaveAttribute('aria-selected', 'true');
        expect(
          await tab.evaluate(t => {
            const b = t.getBoundingClientRect(),
              p = t.parentElement.getBoundingClientRect();
            return b.left >= p.left - 1 && b.right <= p.right + 1;
          }),
        ).toBe(true);
      };
      const project = page.getByRole('tabpanel').filter({ visible: true });
      await project.locator('[data-demo-action="task"]').first().click();
      const dialog = page.locator('dialog[open]');
      await dialog.getByRole('combobox').selectOption('1');
      await dialog.getByRole('button', { name: text('Apply in demo', 'Применить в демо'), exact: true }).click();
      await expect(project.locator('.bcol').nth(1).locator('.kcard')).toHaveCount(2);
      await chooseScenario(text('Bookmarks', 'Закладки'));
      const bookmarks = page.getByRole('tabpanel').filter({ visible: true });
      const archive = bookmarks.locator('[data-demo-action="archive"]').first();
      await archive.click();
      await expect(dialog.frameLocator('iframe').locator('h1')).toHaveText(text('Work with context.', 'Работайте с контекстом.'));
      await dialog.getByRole('combobox').selectOption('previous');
      await expect(dialog.frameLocator('iframe').locator('h1')).toHaveText(text('A shared team memory', 'Общая память команды'));
      await dialog.getByRole('button', { name: text('Text', 'Текст'), exact: true }).click();
      await expect(dialog.locator('.example-archive-text')).toBeVisible();
      await expect(dialog.locator('.example-archive-text h3')).toHaveText(text('A shared team memory', 'Общая память команды'));
      await dialog.getByRole('combobox').selectOption('current');
      await expect(dialog.locator('.example-archive-text h3')).toHaveText(text('Work with context.', 'Работайте с контекстом.'));
      const archiveHtml = dialog.getByRole('button', { name: text('Saved HTML', 'Сохранённый HTML'), exact: true });
      await archiveHtml.click();
      const savedPage = dialog.frameLocator('iframe').locator('h1');
      await expect(savedPage).toHaveText(text('Work with context.', 'Работайте с контекстом.'));
      const preview = dialog.locator('.example-archive-preview');
      await preview.click();
      await expect(preview).toBeFocused();
      const beforeScroll = await preview.evaluate(el => el.scrollTop);
      await page.keyboard.press('PageDown');
      await expect.poll(() => preview.evaluate(el => el.scrollTop)).toBeGreaterThan(beforeScroll);
      await page.keyboard.press('Escape');
      await expect(archive).toBeFocused();
      await chooseScenario(text('Knowledge', 'Знания'));
      const knowledge = page.getByRole('tabpanel').filter({ visible: true });
      await knowledge.locator('[data-demo-action="note-version"]').click();
      await dialog.getByRole('button', { name: text('Previous version', 'Предыдущая версия') }).click();
      const edit = knowledge.locator('[data-demo-action="note-edit"]');
      await expect(edit).toBeDisabled();
      await expect(knowledge.locator('[data-demo-note-history]')).toBeVisible();
      await knowledge.locator('[data-demo-action="note-current"]').click();
      await expect(edit).toBeFocused();
      await expect(knowledge.locator('[data-demo-note-history]')).toBeHidden();
      await chooseScenario(text('Files', 'Файлы'));
      const files = page.getByRole('tabpanel').filter({ visible: true });
      const search = files.locator('[data-demo-file-query]');
      await search.fill('MP4');
      await expect(files.locator('.workspace-file-table tbody tr:visible')).toHaveCount(1);
      await files.locator('[data-demo-filter]').selectOption('ZIP');
      await expect(files.locator('[data-demo-file-empty]')).toBeVisible();
      await files.locator('[data-demo-file-reset]').click();
      await expect(search).toBeFocused();
      await expect(search).toHaveValue('');
      await expect(files.locator('[data-demo-filter]')).toHaveValue('all');
      await expect(files.locator('.workspace-file-table tbody tr:visible')).toHaveCount(3);
      const video = files.locator('[data-kind="MP4"]');
      await video.click();
      await expect(dialog.locator('video')).toHaveAttribute('src', '/product-demo.mp4');
      await page.keyboard.press('Escape');
      await expect(video).toBeFocused();
      await chooseScenario(text('Graph', 'Граф'));
      const graph = page.getByRole('tabpanel').filter({ visible: true });
      const display = graph.locator('.demo-view-options > summary');
      await display.click();
      await graph.locator('[data-demo-physics]').click();
      await expect(graph.locator('[data-demo-physics]')).toHaveAttribute('aria-pressed', 'true');
      await graph.locator('[data-demo-physics]').press('Escape');
      await expect(display).toBeFocused();
      const node = graph.locator('[data-demo-graph-node]').first();
      const before = Number(await node.locator('circle').getAttribute('cx'));
      await node.press('ArrowRight');
      expect(Number(await node.locator('circle').getAttribute('cx'))).toBeGreaterThan(before);
      await display.click();
      await chooseScenario(text('Whiteboards', 'Холсты'));
      const whiteboards = page.locator('#panel-whiteboards');
      await expect(whiteboards).toBeVisible();
      if (width <= 480) {
        const cards = await whiteboards.locator('[data-demo-node]').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
        for (const [index, a] of cards.entries())
          for (const b of cards.slice(index + 1)) expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBeTruthy();
      }
      await expect(page.locator('#panel-graph .demo-view-options')).not.toHaveAttribute('open');
      await chooseScenario(text('Research', 'Исследования'));
      const demo = page.getByRole('tabpanel').filter({ visible: true });
      await demo.locator('[data-stage="runs"]').click();
      await expect(demo.locator('[data-demo-research-view="runs"]')).toContainText('A · 100% → B · 75%');
      await demo.locator('[data-stage="article"]').click();
      await expect(demo.locator('[data-demo-research-view="article"]')).toBeVisible();
      await expect(demo.locator('[data-demo-research-view="runs"]')).toBeHidden();
      await page.locator('#feature-files [data-demo-entry]').click();
      await expect(page.locator('#panel-files')).toBeVisible();
      await expect(page).toHaveURL(/#panel-files$/);
      await expect(page.locator('#tab-files')).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    });
  }
}
