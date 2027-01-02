import { expect, test } from './fixtures.js';
import { chooseSelect } from './controls.js';
async function selectEditorFormat(page, value) {
  const picker = page.locator('[data-in="knowledgeEditorFormat"]');
  if ((await picker.inputValue()) !== value) await chooseSelect(page, picker, value);
}

test('block editor keeps focus and caret through autosave on desktop and mobile in both languages', async ({ page }) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(15000);
  await signIn(page);
  const data = (await (await page.request.get('/api/workspace-documents/knowledge')).json()).data;
  data.knowledgeNotes.push({ id: 'caret-regression', title: 'Caret regression', formatted_markdown: 'Original text', tags: [] });
  expect((await page.request.put('/api/workspace-documents/knowledge', { data: { revision: data.revision, data } })).ok()).toBeTruthy();
  for (const language of ['Русский', 'English (US)']) {
    for (const width of [1366, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/e2e-team/settings/language');
      await page.locator('select[data-k="lang"]').selectOption(language);
      await page.waitForTimeout(650);
      await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
      await page.goto('/e2e-team/knowledge');
      await page.locator('.knowledge-preview-open').filter({ hasText: 'Caret regression' }).click();
      await page.locator('.knowledge-preview-edit').click();
      await selectEditorFormat(page, 'source');
      await page.locator('#knowledge-body').fill('Original text');
      await page.waitForTimeout(1000);
      await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
      await selectEditorFormat(page, 'blocks');
      await page.locator('[data-a="editKnowledgeBlock"]').first().click();
      const input = page.locator('[data-in="knowledgeBlockText"]');
      const text = `${language === 'Русский' ? 'Сохранить позицию курсора' : 'Keep the caret position'} ${width}\n\n${language === 'Русский' ? 'Второй абзац' : 'Second paragraph'}`;
      await input.fill(text);
      await input.press('End');
      await page.waitForTimeout(1000);
      await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
      await expect(input).toBeFocused();
      await expect(input).toHaveValue(text);
      expect(await input.evaluate(el => [el.selectionStart, el.selectionEnd])).toEqual([text.length, text.length]);
      await input.pressSequentially(' + saved');
      await page.waitForTimeout(1000);
      await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
      await selectEditorFormat(page, 'source');
      await expect(page.locator('#knowledge-body')).toHaveValue(`${text} + saved`);
      // Clearing a block must leave an editable field through the next render.
      await selectEditorFormat(page, 'blocks');
      await input.fill('');
      await page.setViewportSize({ width: width - 1, height: 844 });
      await expect(input).toBeFocused();
      await expect(input).toHaveValue('');
      await input.fill(`${text} + saved`);
      await page.waitForTimeout(1000);
      await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
      await page.reload();
      const saved = (await (await page.request.get('/api/workspace-documents/knowledge')).json()).data;
      expect(saved.knowledgeNotes.find(note => note.id === 'caret-regression').formatted_markdown).toBe(`${text} + saved`);
    }
  }
});

test('clearing match 19 in a long digest retains its reading position in both languages', async ({ page }) => {
  test.setTimeout(240000);
  await signIn(page);
  await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
  const url = '/api/workspace-documents/knowledge';
  const data = (await (await page.request.get(url)).json()).data;
  const text = Array.from(
    { length: 20 },
    (_, i) =>
      '## Section ' + i + '\n\n' + 'Long paragraph. '.repeat(24) + '\n\n- Compare sample ' + i + ' [spatialneedle](https://example.org/)\n- Next item\n\n',
  ).join('');
  data.knowledgeNotes.push({ id: 'sim-digest', title: 'Sim digest', formatted_markdown: text, tags: [] });
  expect((await page.request.put(url, { data: { revision: data.revision, data } })).ok()).toBeTruthy();
  for (const lang of ['Русский', 'English (US)']) {
    await page.goto('/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(lang);
    await expect(page.locator('html')).toHaveAttribute('lang', lang === 'Русский' ? 'ru' : 'en');
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    for (const [width, height] of [
      [320, 640],
      [390, 844],
      [768, 1024],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto('/e2e-team/knowledge');
      await page.locator('[data-in="knowledgeQuery"]').fill('spatialneedle');
      await page.locator('.knowledge-preview-open').filter({ hasText: 'Sim digest' }).click();
      const prev = page.locator('[data-a="stepKnowledgeMatch"][data-direction="-1"]');
      await expect(prev).toBeEnabled();
      const drawer = page.locator('.knowledge-drawer');
      await expect(drawer).toHaveCSS('animation-name', 'none');
      const clear = drawer.locator('[data-a="clearKnowledgeFind"]');
      await expect(clear).toBeInViewport({ ratio: 1 });
      await prev.press('Enter');
      await prev.press('Enter');
      const item = page.locator('.knowledge-quick-content li').filter({ hasText: 'Compare sample 18' });
      await expect(item).toBeInViewport();
      const settle = () =>
        page.evaluate(
          () =>
            new Promise(r => {
              let i = 10;
              function next() {
                if (--i) requestAnimationFrame(next);
                else r(true);
              }
              next();
            }),
        );
      await settle();
      const start = (await item.boundingBox()).y;
      if (width === 320) await clear.click();
      else await clear.press('Enter');
      await settle();
      const end = (await item.boundingBox()).y;
      await expect(page.locator('.knowledge-drawer-body')).toBeFocused();
      expect(Math.abs(end - start)).toBeLessThanOrEqual(8);
    }
  }
});

test('reaudit reader matches range selection and personal views work in both languages', async ({ page }) => {
  test.setTimeout(240000);
  page.setDefaultTimeout(15000);
  await signIn(page);
  await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
  const data = (await (await page.request.get('/api/workspace-documents/knowledge')).json()).data;
  const source =
    '# One\n\nn24needle first\n\n## Two\n\n' +
    'Long source line '.repeat(100) +
    '\n\n' +
    'A paragraph for reading position.\n\n'.repeat(100) +
    '## Three\n\nEnd\n\n## Four\n\nn24needle last';
  data.knowledgeNotes = data.knowledgeNotes.filter(n => !n.id.startsWith('n24-'));
  data.knowledgeNotes.push(
    ...Array.from({ length: 4 }, (_, i) => ({ id: `n24-${i}`, title: `N24Selection ${i}`, formatted_markdown: i ? 'Other source' : source, tags: [] })),
  );
  expect((await page.request.put('/api/workspace-documents/knowledge', { data: { revision: data.revision, data } })).ok()).toBeTruthy();
  for (const language of ['Русский', 'English (US)']) {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(language);
    await page.waitForTimeout(650);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    await page.goto('/e2e-team/knowledge');
    const query = page.locator('[data-in="knowledgeQuery"]');
    await query.fill('n24needle first');
    const result = page.locator('.knowledge-preview-open').filter({ hasText: 'N24Selection 0' });
    await result.click();
    const phrase = page.locator('[data-a="toggleKnowledgePhrase"]');
    await phrase.click();
    await expect(page.locator('[data-knowledge-match]')).toHaveCount(1);
    await page.locator('.knowledge-drawer [data-a="closeKnowledgeDrawer"]').first().click();
    await result.click();
    await expect(phrase).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-knowledge-match]')).toHaveCount(1);
    await page.locator('.knowledge-drawer [data-a="closeKnowledgeDrawer"]').first().click();
    await query.fill('n24needle');
    await page.locator('.knowledge-preview-open').filter({ hasText: 'N24Selection 0' }).click();
    await expect(page.locator('[data-knowledge-match]')).toHaveCount(2);
    await page.locator('[data-a="stepKnowledgeMatch"][data-direction="1"]').click();
    const activeHit = page.locator('[data-knowledge-match="1"]');
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 768 });
      await expect(activeHit).toHaveAttribute('aria-current', 'true');
      await expect(activeHit).toBeInViewport();
    }
    await expect
      .poll(async () =>
        page.locator('.knowledge-find').evaluate(el => {
          const bar = el.getBoundingClientRect(),
            body = el.nextElementSibling.getBoundingClientRect();
          return bar.top >= 0 && bar.bottom <= body.top + 1 && body.top - bar.bottom <= 12 && body.top < innerHeight;
        }),
      )
      .toBeTruthy();
    await page.locator('.knowledge-drawer [data-a="closeKnowledgeDrawer"]').first().click();
    await page.locator('.knowledge-preview-open').filter({ hasText: 'N24Selection 0' }).click();
    await expect(activeHit).toHaveAttribute('aria-current', 'true');
    await page.locator('[data-a="firstKnowledgeMatch"]').click();
    await expect(page.locator('[data-knowledge-match="0"]')).toHaveAttribute('aria-current', 'true');
    await page.locator('.knowledge-outline:not(.knowledge-reader-actions)>summary').click();
    await expect(page.locator('.knowledge-outline nav')).toBeVisible();
    await expect(page.locator('.knowledge-outline nav [data-a="viewKnowledgeHistory"]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.locator('[data-a="clearKnowledgeFind"]').press('Enter');
    await expect(page.locator('.knowledge-drawer-body')).toBeFocused();
    await expect(page.locator('[data-knowledge-match]')).toHaveCount(0);
    await expect(query).toHaveValue('n24needle');
    await page.locator('.knowledge-preview-edit').click();
    await selectEditorFormat(page, 'source');
    const input = page.locator('#knowledge-body');
    await expect(input).toHaveValue(source);
    await input.focus();
    await input.evaluate(el => el.setSelectionRange(12, 24));
    const before = await input.evaluate(el => [el.selectionStart, el.selectionEnd]);
    const wrap = await input.getAttribute('wrap');
    await page.locator('.knowledge-editor-tools > summary').click();
    await page.locator('[data-a="toggleKnowledgeLineWrap"]').click();
    await expect(input).toHaveAttribute('wrap', wrap === 'off' ? 'soft' : 'off');
    expect(await input.evaluate(el => [el.selectionStart, el.selectionEnd])).toEqual(before);
    await expect(input).toHaveValue(source);
    if (!(await page.locator('[data-a="toggleKnowledgeEditorFocus"]').isVisible())) await page.locator('.knowledge-editor-tools > summary').click();
    await page.locator('[data-a="toggleKnowledgeEditorFocus"]').click();
    await expect(page.locator('.knowledge-reader-location:visible')).toHaveCount(0);
    await selectEditorFormat(page, 'blocks');
    await page.locator('[data-a="editKnowledgeBlock"]').first().click();
    await expect(page.locator('[data-in="knowledgeBlockText"]')).toHaveAttribute('aria-label', /Block text 1|Текст блока 1/);
    await page.locator('.knowledge-drawer button[data-a="closeKnowledgeDrawer"]').click();
    await page.locator('[data-in="knowledgeQuery"]').fill('N24Selection');
    await expect(page.locator('.knowledge-preview-card')).toHaveCount(4);
    await page.locator('#knowledge-selection-start').click();
    await page.locator('[data-in="knowledgeSelect"]').first().click();
    await page
      .locator('[data-in="knowledgeSelect"]')
      .last()
      .click({ modifiers: ['Shift'] });
    await expect(page.locator('[data-in="knowledgeSelect"]:checked')).toHaveCount(4);
    await page.locator('[data-a="clearKnowledgeSelection"]').click();
    // Favorites hides its search toolbar until there is at least one shortcut.
    const star = page.locator('.knowledge-preview-star[data-id="n24-0"]');
    if ((await star.getAttribute('aria-pressed')) !== 'true') await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    await page.goto('/e2e-team/favorites');
    await page.locator('[data-in="favoriteQuery"]').fill('Remember this query');
    await page.reload();
    await expect(page.locator('[data-in="favoriteQuery"]')).toHaveValue('Remember this query');
    await page.locator('[data-a="resetFavoriteView"]').click();
    await expect(page.locator('[data-in="favoriteQuery"]')).toHaveValue('');
    for (const [width, height] of [
      [320, 740],
      [390, 845],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto('/e2e-team/inbox');
      await expect(page.locator('.inbox-feed')).toBeVisible();
      const search = page.locator('[data-in="inboxQuery"]');
      if (await page.locator('.inbox-feed.without-events').count()) {
        await expect(search).toBeHidden();
        await expect(page.locator('.inbox-list [data-sec="notif-mentions"]')).toBeVisible();
      } else {
        await search.fill('absent-notification-n24');
        await expect(page.locator('.inbox-list')).toContainText(language === 'Русский' ? 'Ничего не найдено' : 'No results found');
      }
      if (width <= 640) await expect(page.locator('.mobile-sync-entry')).toBeVisible();
      await expectNoPageOverflow(page);
    }
  }
  const after = (await (await page.request.get('/api/workspace-documents/knowledge')).json()).data;
  expect(after.knowledgeNotes.find(n => n.id === 'n24-0').formatted_markdown).toBe(source);
});

test('focused graph cycles visible controls and lets its modal own Escape in both languages', async ({ page }) => {
  await signIn(page);
  for (const language of ['Русский', 'English (US)']) {
    await page.goto('/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(language);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    await page.goto('/e2e-team/graph');
    await expect(page.locator('#knowledge-graph-canvas canvas').first()).toBeVisible();
    await page.locator('[data-a="toggleGraphFocus"]').click();
    const first = page.locator('.graph-head summary').first();
    await first.focus();
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate(() => !!document.activeElement.closest('.graph-page.is-focused'))).toBeTruthy();
    await page.locator('.graph-controls button:visible').last().focus();
    await page.keyboard.press('Tab');
    await expect(first).toBeFocused();
    await page.locator('[data-a="graphDisplayOptions"]').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal')).toHaveCount(0);
    await expect(page.locator('.graph-page')).toHaveClass(/is-focused/);
    await page.keyboard.press('Escape');
    await expect(page.locator('.graph-page')).not.toHaveClass(/is-focused/);
    await expect(page.locator('[data-a="toggleGraphFocus"]')).toBeFocused();
  }
});

test('post audit optional deadlines file preview navigation and collection controls persist in both languages', async ({ page, browserName }) => {
  test.setTimeout(240000);
  page.setDefaultTimeout(15000);
  await signIn(page);
  const saved = async () => {
    await page.waitForTimeout(650);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
  };
  for (const language of ['Русский', 'English (US)']) {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(language);
    await saved();
    await page.goto('/e2e-team/projects');
    await page.locator('.content [data-a="newProject"]').first().click();
    await expect(page.locator('#p-due')).toHaveValue('');
    const name = `Optional deadline ${language} ${browserName}`;
    await page.locator('#p-name').fill(name);
    await page.locator('[data-a="submitProject"]').click();
    await saved();
    await page.reload();
    await expect(page.locator('.shell')).toBeVisible();
    const root = (await (await page.request.get('/api/workspace')).json()).data;
    const project = root.projects.find(p => p.name === name);
    expect(project?.due).toBeFalsy();
    await page.goto(`/e2e-team/project/${project.id}/overview`);
    await expect(page.locator('.content')).not.toContainText('Ended');
    const prefix = `Audit file ${language} ${browserName}`;
    for (const i of [1, 2]) {
      const snapshot = (await (await page.request.get('/api/workspace')).json()).data;
      const response = await page.request.post('/api/files/upload', {
        multipart: {
          file: { name: `${prefix} ${i}.txt`, mimeType: 'text/plain', buffer: Buffer.from(`File ${i}`) },
          project: project.id,
          revision: String(snapshot.revision),
        },
      });
      expect(response.status()).toBe(201);
    }
    await page.goto('/e2e-team/files');
    const gridView = page.locator('[data-k="fileView"][data-v="grid"]');
    // The toolbar is mounted after session restoration. Before that both controls are hidden.
    const collapsed = page.locator('.files-filter-options.is-mobile:not([open]) #files-filter-toggle');
    await expect(gridView.or(collapsed).filter({ visible: true }).first()).toBeVisible();
    if (await collapsed.isVisible()) await collapsed.click();
    await gridView.click();
    await page.locator('[data-in="fileQ"]').fill(prefix);
    await expect(page.locator('.workspace-file-open')).toHaveCount(2);
    await page.locator('.workspace-file-card [data-a="toggleFavoriteMaterial"]').first().click();
    await saved();
    await page.locator('.workspace-file-open').first().click();
    const title = await page.locator('.modal h2').innerText();
    await expect(page.locator('.file-preview-text')).toBeVisible();
    await page.locator('[data-a="stepFilePreview"][data-direction="1"]').press('Enter');
    await expect(page.locator('[data-a="stepFilePreview"][data-direction="-1"]')).toBeFocused();
    await expect(page.locator('.modal h2')).not.toHaveText(title);
    await expect(page.locator('.file-preview-text')).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('.modal h2')).toHaveText(title);
    await page.keyboard.press('Escape');
    await page.goto('/e2e-team/favorites');
    await page.locator('[data-in="favoriteQuery"]').fill(prefix);
    await expect(page.locator('.favorite-material')).toHaveCount(1);
    await page.locator('[data-in="favoriteSort"]').selectOption('name');
    await page.reload();
    await page.locator('[data-in="favoriteQuery"]').fill(prefix);
    await expect(page.locator('.favorite-material')).toHaveCount(1);
    await page.goto('/e2e-team/activity');
    await page.locator('.activity-date-options > summary').click();
    await page.locator('[data-in="actFrom"]').fill('2099-01-01');
    // WebKit commits a manually entered native date when the field loses focus.
    await page.locator('[data-in="actFrom"]').press('Tab');
    await expect(page.locator('.activity-page .feed')).toHaveCount(0);
    await page.locator('[data-a="resetActivityDates"]').click();
    expect(await page.locator('.activity-page time').count()).toBeLessThanOrEqual(50);
    for (const width of [320, 390, 767, 1024, 1366, 1920]) {
      await page.setViewportSize({ width, height: width < 768 ? 845 : 768 });
      await expectNoPageOverflow(page);
    }
  }
});

test('knowledge search explains scope and removes individual conditions without losing quoted text', async ({ page }) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(15000);
  await signIn(page);
  const snapshot = (await (await page.request.get('/api/workspace-documents/knowledge')).json()).data;
  snapshot.knowledgeFolders.push({ id: 'scope-folder', name: 'Scope folder' });
  snapshot.knowledgeNotes.push(
    ...[1, 2].map(i => ({
      id: `scope-note-${i}`,
      title: 'Quarterly Review ' + i,
      typeId: 'meeting',
      properties: { date: '2026-10-31' },
      formatted_markdown: 'Quarterly Review',
      folderId: i === 1 ? 'scope-folder' : null,
      tags: [],
    })),
  );
  expect((await page.request.put('/api/workspace-documents/knowledge', { data: { revision: snapshot.revision, data: snapshot } })).ok()).toBeTruthy();
  for (const language of ['Русский', 'English (US)']) {
    await page.goto('/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(language);
    await page.waitForTimeout(650);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    await page.goto('/e2e-team/knowledge');
    await page.setViewportSize({ width: 390, height: 845 });
    await page.locator('.knowledge-folder-title-button').click();
    await page.locator('[data-in="knowledgeFolderQuery"]').fill('Scope folder');
    await page.locator('.knowledge-folders [data-a="setKnowledgeFolder"][data-folder="scope-folder"]').click();
    const query = page.locator('#knowledge-search');
    await query.fill('does-not-exist-928');
    await expect(page.locator('.knowledge-no-matches')).toContainText('Scope folder');
    await page.locator('[data-a="resetKnowledgeSearchHere"]').click();
    await expect(query).toHaveValue('');
    await expect(query).toBeFocused();
    await query.fill('type:meeting "Quarterly Review" field:date>=2026-10-31');
    await expect(page.locator('.knowledge-preview-card')).toHaveCount(1);
    await expect(page.locator('.knowledge-query-scope')).toContainText('Scope folder');
    await query.focus();
    await page.locator('.knowledge-content-toolbar .compact-search-done').click();
    await expect(page.locator('.knowledge-filter-options > summary')).toBeFocused();
    await page.locator('.knowledge-query-context details > summary').click();
    await expect(page.locator('.knowledge-query-chips button')).toHaveCount(3);
    await page.locator('[data-a="removeKnowledgeQueryToken"][data-index="0"]').click();
    await expect(query).toHaveValue('"Quarterly Review" field:date>=2026-10-31');
    await page.locator('[data-a="clearKnowledgeScope"]').click();
    await expect(page.locator('.knowledge-preview-card')).toHaveCount(2);
    for (const [width, height] of [
      [320, 740],
      [390, 845],
      [768, 1024],
      [844, 390],
      [1366, 768],
    ]) {
      await page.setViewportSize({ width, height });
      await expectNoPageOverflow(page);
    }
    await page.setViewportSize({ width: 390, height: 845 });
    await page.locator('.knowledge-folder-title-button').click();
    await page.locator('.knowledge-smart-collections > summary').click();
    await page.locator('[data-a="newKnowledgeQuery"]').click();
    await page.locator('[data-in="knowledgeQueryDraft"][data-field="name"]').fill('Scope collection');
    await page.locator('[data-a="saveKnowledgeQuery"]').click();
    await page.waitForTimeout(650);
    await page.locator('[data-a="applyKnowledgeQuery"]').filter({ hasText: 'Scope collection' }).first().click();
    await expect(page.locator('.knowledge-shell')).not.toHaveClass(/folders-open/);
    await expect(page.locator('.knowledge-query-context')).toContainText('Scope collection');
    await page.locator('[data-a="removeKnowledgeQueryToken"]').first().click();
    await expect(page.locator('.knowledge-query-context')).toContainText(language === 'Русский' ? 'Запрос изменён' : 'Modified query');
  }
});

test('task help explains note board graph and recovery workflows in both languages at every size', async ({ page }) => {
  test.setTimeout(180000);
  await signIn(page);
  for (const language of ['Русский', 'English (US)']) {
    await page.goto('/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(language);
    await page.waitForTimeout(650);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    await page.goto('/e2e-team/settings/help');
    await expect(page.locator('.help-guides > details')).toHaveCount(6);
    for (const [width, height] of [
      [320, 740],
      [390, 845],
      [768, 1024],
      [844, 390],
      [1366, 768],
    ]) {
      await page.setViewportSize({ width, height });
      await expectNoPageOverflow(page);
      for (const guide of await page.locator('.help-guides > details').all()) {
        if (!(await guide.evaluate(e => e.open))) await guide.locator('summary').click();
        await expect(guide.locator('li')).toHaveCount(3);
        await expect(guide.locator('button')).toBeVisible();
      }
      await expectNoPageOverflow(page);
    }
    await expect(page.locator('.help-guides')).toContainText(
      language === 'Русский' ? 'JSON Canvas не импортирует целое хранилище Obsidian' : 'JSON Canvas is not a complete Obsidian vault import',
    );
    await page.locator('.help-guides > details').first().locator('button').click();
    await expect(page).toHaveURL(/knowledge$/);
  }
});

test('knowledge creation menus expose types templates and library tools on mobile and desktop', async ({ page }) => {
  page.setDefaultTimeout(15000);
  test.setTimeout(180000);
  await signIn(page);
  for (const language of ['Русский', 'English (US)']) {
    await page.goto('/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(language);
    await page.waitForTimeout(650);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    await page.goto('/e2e-team/knowledge');
    for (const [width, height] of [
      [320, 740],
      [390, 845],
      [768, 1024],
      [844, 390],
      [1366, 768],
    ]) {
      await page.setViewportSize({ width, height });
      await expectNoPageOverflow(page);
      const compact = !(await page.locator('.knowledge-create-options > summary').isVisible());
      if (compact) {
        await page.locator('[data-a="knowledgeLibraryTools"]').click();
        await page.locator('.knowledge-library-tools > details > summary').click();
      } else await page.locator('.knowledge-create-options > summary').click();
      const menu = page.locator(compact ? '.knowledge-library-tools > details' : '.knowledge-create-options > div');
      await expect(menu).toBeVisible();
      const bounds = await menu.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      await expect(menu.locator('[data-type-id="meeting"]')).toHaveText(language === 'Русский' ? 'Встреча' : 'Meeting');
      await expect(menu.locator('[data-type-id="meeting"]')).toBeVisible();
      await expect(menu.locator('[data-type-id="meeting"]')).toBeEnabled();
      if (width <= 640) expect((await page.locator('.knowledge-folder-title-button').boundingBox()).height).toBeLessThanOrEqual(45);
      await page.keyboard.press('Escape');
    }
    await page.locator('.knowledge-create-options > summary').click();
    await page.locator('.knowledge-create-options [data-type-id="meeting"]').click();
    await page.locator('.knowledge-drawer .knowledge-note-type').click();
    await expect(page.getByRole('dialog').locator('[data-in="noteType"]')).toHaveValue('meeting');
    await page.keyboard.press('Escape');
    await page.locator('button[data-a="closeKnowledgeDrawer"]').click();
    await page.waitForTimeout(650);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    await page.locator('.knowledge-create-options > summary').click();
    await page.locator('.knowledge-create-options [data-a="noteTemplates"]').click();
    await expect(page.locator('[data-a="createFromKnowledgeTemplate"]')).toBeVisible();
    await page.locator('[data-a="createFromKnowledgeTemplate"]').click();
    await expect(page.locator('#knowledge-body')).toContainText(language === 'Русский' ? 'Повестка' : 'Agenda');
    await page.locator('button[data-a="closeKnowledgeDrawer"]').click();
    await page.waitForTimeout(650);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    await page.locator('[data-a="knowledgeLibraryTools"]').click();
    await page.locator('[data-command="knowledgeArchive"]').click();
    await expect(page.locator('.modal h2')).toHaveText(language === 'Русский' ? 'Архив базы знаний' : 'Knowledge archive');
    await page.locator('.modal [data-a="closeModal"]').first().click();
  }
});

test('knowledge card metadata is configurable and persists across languages and sizes', async ({ page }) => {
  test.setTimeout(180000);
  await signIn(page);
  await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
  const snapshot = (await (await page.request.get('/api/workspace-documents/knowledge')).json()).data;
  snapshot.knowledgeNotes.push({
    id: 'metadata-card-a',
    title: 'Meeting / Встреча',
    formatted_markdown: '## Heading\n\nLong paragraph for scrolling.\n\n'.repeat(120),
    typeId: 'meeting',
    properties: { date: '2026-10-31' },
    tags: [],
    folderId: null,
  });
  expect((await page.request.put('/api/workspace-documents/knowledge', { data: { revision: snapshot.revision, data: snapshot } })).ok()).toBeTruthy();
  for (const language of ['Русский', 'English (US)']) {
    await page.goto('/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(language);
    await page.waitForTimeout(650);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    await page.goto('/e2e-team/knowledge');
    const card = page.locator('[data-id="metadata-card-a"].knowledge-preview-card');
    await card.locator('.knowledge-preview-open').click();
    const reader = page.locator('.knowledge-drawer');
    await reader.locator('.knowledge-drawer-body').evaluate(e => {
      e.scrollTop = 350;
    });
    const beforeScroll = await reader.locator('.knowledge-drawer-body').evaluate(e => e.scrollTop);
    await reader.locator('.knowledge-reader-properties').click();
    const properties = page.locator('.modal[role="dialog"]');
    await expect(properties.locator('.knowledge-type-fields')).toHaveAttribute('open', '');
    await properties.locator('[data-in="noteProperty"][data-field="date"]').fill('2026-11-01');
    await properties.locator('[data-a="closeModal"]').last().click();
    await expect.poll(() => reader.locator('.knowledge-drawer-body').evaluate(e => e.scrollTop)).toBe(beforeScroll);
    await reader.locator('.knowledge-reader-properties').click();
    await expect(properties).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(properties).toHaveCount(0);
    await expect.poll(() => reader.locator('.knowledge-drawer-body').evaluate(e => e.scrollTop)).toBe(beforeScroll);
    await reader.locator('[data-a="closeKnowledgeDrawer"]').click();
    for (const [width, height] of [
      [320, 740],
      [390, 845],
      [768, 1024],
      [844, 390],
      [1366, 768],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(card.locator('.knowledge-card-type')).toHaveText(language === 'Русский' ? 'Встреча' : 'Meeting');
      await expect(card.locator('.knowledge-card-meta')).toContainText(language === 'Русский' ? 'Дата' : 'Date');
      await expectNoPageOverflow(page);
    }
    await page.locator('.knowledge-view-options > summary').click();
    await page.locator('[data-a="configureCardMeta"]').click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('[data-in="cardMetaType"]').uncheck();
    await dialog.locator('[data-in="cardMetaField"][data-field="date"]').uncheck();
    await dialog.locator('[data-a="applyCardMeta"]').click();
    await page.waitForTimeout(650);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    await page.reload();
    await expect(card.locator('.knowledge-card-meta')).toHaveCount(0);
    await page.locator('.knowledge-view-options > summary').click();
    await page.locator('[data-a="configureCardMeta"]').click();
    await dialog.locator('[data-in="cardMetaType"]').check();
    await dialog.locator('[data-in="cardMetaField"][data-field="date"]').check();
    await dialog.locator('[data-a="applyCardMeta"]').click();
    await page.waitForTimeout(650);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
  }
});

test.setTimeout(120_000);

async function signIn(page) {
  await page.goto('/');
  await page.locator('#l-access').fill('e2e-access-id-2026-secure');
  await page.locator('#login-btn').click();
  await page.locator('#o-ws:visible, .shell:visible').first().waitFor({ state: 'visible' });
  if (
    await page
      .locator('#o-ws')
      .isVisible()
      .catch(() => false)
  ) {
    await page.locator('#o-ws').fill('E2E Команда');
    await page.locator('#o-url').fill('e2e-team');
    await page.locator('#onb-next').click();
    await page.locator('#onb-next').click();
    await page.locator('#o-proj').fill('Проверка интерфейса');
    await page.locator('#onb-next').click();
    await page.locator('[data-a="onbNext"][data-skip="1"]').click();
    await page.locator('[data-a="onbFinish"]').click();
  }
  await expect(page.locator('.shell')).toBeVisible();
  // Finishing onboarding shows the shell while its final write is coalesced.
  // A full navigation must not abort that initial request.
  await page.waitForTimeout(650);
  await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved', { timeout: 15000 });
}

async function expectNoPageOverflow(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(2);
}

async function checkNarrowTeamDialog(page, language, browserName) {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/e2e-team/teams');
  await page.locator('#main-content [data-a="newTeam"]').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: language === 'ru' ? 'Новая команда' : 'New team', exact: true })).toBeVisible();
  await dialog.locator('#tm-name').fill('Review · Очень длинное название команды / A long team name');
  await expectNoPageOverflow(page);
  for (const selector of ['.modal-b', '.modal-f']) {
    expect(
      await dialog.locator(selector).evaluate(element => element.scrollWidth - element.clientWidth),
      `${language} team dialog ${selector} overflow`,
    ).toBeLessThanOrEqual(2);
  }
  await page.screenshot({ path: `output/playwright/team-dialog-${language}-320-${browserName}.png` });
  await dialog.getByRole('button', { name: language === 'ru' ? 'Отмена' : 'Cancel', exact: true }).click();
}

test('simplified graph preserves materials selection filters and personal preference', async ({ page, browserName }) => {
  test.setTimeout(180000);
  await signIn(page);
  await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
  const snapshot = (await (await page.request.get('/api/workspace-documents/knowledge')).json()).data;
  snapshot.knowledgeNotes = snapshot.knowledgeNotes.filter(n => !n.id.startsWith('simple-graph-'));
  snapshot.knowledgeNotes.push(
    ...Array.from({ length: 100 }, (_, i) => ({
      id: `simple-graph-${i}`,
      title: `Graph material ${i}`,
      formatted_markdown: i ? `[[note:simple-graph-${i - 1}|Previous]]` : 'Start',
      tags: [],
      folderId: null,
    })),
  );
  expect((await page.request.put('/api/workspace-documents/knowledge', { data: { revision: snapshot.revision, data: snapshot } })).ok()).toBeTruthy();
  const show = async () => {
    await page.locator('[data-a="graphDisplayOptions"]').click();
    await expect(page.locator('[data-a="toggleGraphSimple"]')).toBeVisible();
  };
  const close = () => page.locator('.modal [data-a="closeModal"]').first().click();
  for (const language of ['Русский', 'English (US)']) {
    await page.goto('/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(language);
    await page.waitForTimeout(650);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    await page.goto('/e2e-team/graph');
    const canvas = page.locator('#knowledge-graph-canvas');
    await expect(canvas.locator('canvas').first()).toBeVisible();
    const summary = await page.locator('.graph-summary').textContent();
    await show();
    const simple = page.locator('[data-a="toggleGraphSimple"]'),
      physics = page.locator('[data-a="toggleGraphPhysics"]');
    if ((await simple.getAttribute('aria-pressed')) === 'true') await simple.click();
    await simple.click();
    await expect(simple).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.graph-summary')).toHaveText(summary);
    if ((await physics.getAttribute('aria-pressed')) !== 'true') await physics.click();
    await expect(canvas).toHaveAttribute('data-physics', 'on');
    await expect(canvas).toHaveAttribute('data-physics-state', 'settled', { timeout: 10000 });
    await page.waitForTimeout(650);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    let revisionRetry = 0;
    const revisionRace = async route => {
      revisionRetry++;
      if (revisionRetry === 1)
        return route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({ error: { message: 'The workspace changed. Retry loading files.', code: 'REVISION_CONFLICT' } }),
        });
      return route.continue();
    };
    await page.route('**/api/graph/query', revisionRace);
    const queryReady = page.waitForResponse(response => response.url().endsWith('/api/graph/query') && response.status() === 200);
    await physics.click();
    await (await queryReady).finished();
    await expect(canvas).toHaveAttribute('data-physics', 'off');
    await expect.poll(() => revisionRetry).toBeGreaterThanOrEqual(2);
    await page.unroute('**/api/graph/query', revisionRace);
    await close();
    // Saving personal preferences may replace the graph container. Capture the
    // settled, synchronized renderer rather than a node retired during saving.
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    await expect(canvas).toHaveAttribute('data-physics-state', 'off');
    await expect(canvas.locator('canvas').first()).toBeVisible();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    // Compare the renderer's node bitmap. Element screenshots may scroll a
    // fractional WebKit viewport and change rasterization without graph motion.
    const nodeBitmap = () => canvas.locator('canvas[data-id="layer2-node"]').evaluate(el => el.toDataURL());
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.fonts.ready);
    const frozen = await nodeBitmap();
    await page.waitForTimeout(400);
    expect(await nodeBitmap()).toBe(frozen);
    await show();
    await physics.click();
    await close();
    await page.waitForTimeout(650);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    await page.reload();
    await show();
    await expect(simple).toHaveAttribute('aria-pressed', 'true');
    await expect(physics).toHaveAttribute('aria-pressed', 'true');
    await close();
    for (const [width, height] of [
      [320, 740],
      [390, 845],
      [768, 1024],
      [1366, 768],
    ]) {
      await page.setViewportSize({ width, height });
      await expectNoPageOverflow(page);
      await show();
      await expect(simple).toHaveAccessibleName(language === 'Русский' ? 'Упрощённый граф' : 'Simplified graph');
      await close();
      await expect(canvas.locator('canvas').first()).toBeVisible();
      if ([390, 1366].includes(width))
        await page.screenshot({ path: `output/playwright/graph-simple-${language === 'Русский' ? 'ru' : 'en'}-${width}-${browserName}.png` });
    }
    await page.locator('.graph-find > summary').click();
    await chooseSelect(page, page.locator('#graph-locate'), 'note:simple-graph-42');
    await page.keyboard.press('Escape');
    await expect(page.locator('.graph-detail h2')).toHaveText('Graph material 42');
    await page.locator('[data-a="clearGraphSelection"]').click();
    await page.locator('[data-k="graphView"][data-v="list"]').click();
    await expect(page.locator('.graph-list')).toBeVisible();
    await page.locator('[data-k="graphView"][data-v="graph"]').click();
    await show();
    await expect(simple).toHaveAttribute('aria-pressed', 'true');
    await close();
  }
});

test('knowledge display menu stays usable and retains layout across languages and sizes', async ({ page, browserName }) => {
  test.setTimeout(180000);
  await signIn(page);
  await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
  const snapshot = (await (await page.request.get('/api/workspace-documents/knowledge')).json()).data;
  if (!snapshot.knowledgeFolders.some(f => f.id === 'view-menu-folder')) snapshot.knowledgeFolders.push({ id: 'view-menu-folder', name: 'Folder / Папка' });
  expect((await page.request.put('/api/workspace-documents/knowledge', { data: { revision: snapshot.revision, data: snapshot } })).ok()).toBeTruthy();
  for (const language of ['Русский', 'English (US)']) {
    await page.goto('/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(language);
    await page.waitForTimeout(650);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    await page.goto('/e2e-team/knowledge');
    for (const [width, height] of [
      [320, 740],
      [390, 845],
      [768, 1024],
      [844, 390],
      [1366, 768],
    ]) {
      await page.setViewportSize({ width, height });
      const menu = page.locator('.knowledge-view-options'),
        panel = page.locator('.knowledge-view-panel');
      if ((await menu.getAttribute('open')) === null) await menu.locator(':scope > summary').click();
      await expect(panel).toBeVisible();
      const bounds = await panel.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(7);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width - 7);
      expect(bounds.y).toBeGreaterThanOrEqual(7);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(height - 7);
      await expectNoPageOverflow(page);
      expect(
        await panel
          .locator('.knowledge-menu-action')
          .evaluateAll(els => els.every(el => getComputedStyle(el).justifyContent === 'flex-start' && el.scrollWidth - el.clientWidth <= 1)),
      ).toBeTruthy();
      const folders = panel.locator('[data-a="toggleKnowledgeFolderCards"]');
      if ((await folders.getAttribute('aria-pressed')) === 'false') await folders.click();
      await folders.click();
      await expect(panel).toBeVisible();
      await expect(panel.locator('[data-in="knowledgeFolderLayout"]')).toBeDisabled();
      await folders.click();
      await panel.locator('[data-in="knowledgeFolderLayout"]').selectOption('inline');
      await panel.locator('[data-in="knowledgeNoteLayout"]').selectOption('list');
      if ([390, 1366].includes(width))
        await page.screenshot({ path: `output/playwright/knowledge-view-${language === 'Русский' ? 'ru' : 'en'}-${width}-${browserName}.png` });
      await panel.locator('[data-a="closeKnowledgeViewOptions"]').click();
      await expect(menu.locator(':scope > summary')).toBeFocused();
      await page.locator('[data-a="knowledgeLibraryTools"]').click();
      await page.locator('[data-command="knowledgeArchive"]').click();
      await expect(page.getByRole('dialog').getByRole('heading')).toHaveText(language === 'Русский' ? 'Архив базы знаний' : 'Knowledge archive');
      await page.getByRole('dialog').locator('[data-a="closeModal"]').first().click();
    }
    await page.reload();
    await page.locator('.knowledge-view-options > summary').click();
    await expect(page.locator('[data-in="knowledgeNoteLayout"]')).toHaveValue('list');
    await expect(page.locator('[data-in="knowledgeFolderLayout"]')).toHaveValue('inline');
    await page.keyboard.press('Escape');
  }
});

test('mobile navigation keeps focus visible after route changes and resizing in both languages', async ({ page }) => {
  test.setTimeout(180_000);
  const hiddenFocusWarnings = [];
  page.on('console', message => {
    if (message.text().includes('Blocked aria-hidden')) hiddenFocusWarnings.push(message.text());
  });
  await signIn(page);
  for (const language of ['Русский', 'English (US)']) {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(language);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const trigger = page.locator('[data-a=openMnav]:visible').first();
      for (const route of ['files', 'knowledge', 'whiteboards', 'graph']) {
        await expect(trigger).toHaveAttribute('aria-controls', 'workspace-navigation');
        await expect(trigger).toHaveAttribute('aria-expanded', 'false');
        await trigger.click();
        await expect(trigger).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('#workspace-navigation')).toHaveAttribute('aria-modal', 'true');
        await page.locator(`.side [data-a="go"][data-r="${route}"]`).click();
        await expect(page.locator('.side')).toHaveAttribute('aria-hidden', 'true');
        await expect(page.locator('#main-content')).toBeFocused();
        await expectNoPageOverflow(page);
      }
      await trigger.click();
      await page.keyboard.press('Escape');
      await expect(trigger).toHaveAttribute('aria-expanded', 'false');
      await expect(trigger).toBeFocused();
    }
    await page.setViewportSize({ width: 1366, height: 768 });
    await expect(page.locator('.side')).not.toHaveAttribute('inert', '');
    await page.locator('.side [data-a="go"][data-r="files"]').focus();
    await expect(page.locator('.side [data-a="go"][data-r="files"]')).toBeFocused();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('.side')).toHaveAttribute('inert', '');
    await expect(page.locator('#main-content')).toBeFocused();
  }
  expect(hiddenFocusWarnings).toEqual([]);
});

test('core task flow and responsive shell work across browser engines', async ({ page, browserName }) => {
  await signIn(page);
  // Other suites share the account and can leave its server preference in EN.
  // Establish the locale used by the RU assertions before starting this flow.
  await page.goto('/e2e-team/settings/language');
  await page.locator('select[data-k="lang"]').selectOption('Русский');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await page.waitForTimeout(500);
  await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
  await page.setViewportSize({ width: 1366, height: 850 });
  await page.goto('/e2e-team');
  const accountTrigger = page.locator('.topbar .account-menu-trigger:visible');
  const connectionDot = accountTrigger.locator('.account-connection-badge');
  await expect(connectionDot).toBeVisible();
  await expect(connectionDot.locator('svg')).toHaveCount(0);
  const avatarBox = await accountTrigger.locator('.account-avatar-status').boundingBox();
  const dotBox = await connectionDot.boundingBox();
  expect(dotBox.x + dotBox.width / 2).toBeGreaterThan(avatarBox.x + avatarBox.width / 2);
  expect(dotBox.y + dotBox.height / 2).toBeGreaterThan(avatarBox.y + avatarBox.height / 2);

  await accountTrigger.click();
  await page.locator('.account-system-summary').click();
  await expect(page.locator('.account-system-grid > div')).toHaveCount(3);
  await page.keyboard.press('Escape');

  await page.locator('button[data-a="newTask"]:visible').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(Math.abs(box.x + box.width / 2 - 1366 / 2)).toBeLessThanOrEqual(3);

  await dialog.locator('[data-pop="assignee"]').click();
  await expect(page.locator('.pop:visible')).toBeVisible();
  await page.keyboard.press('Escape');
  await dialog.locator('#f-title').fill('Review');
  await dialog.locator('#f-submit').click();
  await expect(page.getByText('Review', { exact: true }).first()).toBeVisible();
  await page.getByText('Review', { exact: true }).first().click();
  const drawerAssignee = page.locator('.drawer [data-pop="assignee"]');
  await expect(drawerAssignee).toBeVisible();
  await drawerAssignee.click();
  await expect(page.locator('.pop:visible')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawerAssignee).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.drawer')).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ['projects', 'files', 'inbox', 'settings/security']) {
    await page.goto(`/e2e-team/${route}`);
    await expect(page.locator('#main-content')).toBeVisible();
    await expectNoPageOverflow(page);
  }

  await checkNarrowTeamDialog(page, 'ru', browserName);
  await page.goto('/e2e-team/settings/language');
  await page.locator('select[data-k="lang"]').selectOption('English (US)', { force: true });
  await page.waitForTimeout(700);
  await page.goto('/e2e-team/projects');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible();
  await expectNoPageOverflow(page);
  await page.goto('/e2e-team/files');
  await expect(page.getByRole('heading', { name: 'Files', exact: true })).toBeVisible();
  await expectNoPageOverflow(page);
  await checkNarrowTeamDialog(page, 'en', browserName);
  await page.goto('/e2e-team/settings/language');
  await page.locator('select[data-k="lang"]').selectOption('Русский', { force: true });
});

test('graph search keeps the mobile drawing visible and exposes details on demand', async ({ page }) => {
  test.setTimeout(120000);
  await signIn(page);
  await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
  const snapshot = (await (await page.request.get('/api/workspace-documents/knowledge')).json()).data;
  for (let i = 0; i < 3; i++)
    snapshot.knowledgeNotes.push({
      id: 'step-' + i,
      title: 'Findthis ' + i + ' ' + 'LongTitle'.repeat(12),
      formatted_markdown: 'Sample',
      tags: [],
      folderId: null,
    });
  expect((await page.request.put('/api/workspace-documents/knowledge', { data: { revision: snapshot.revision, data: snapshot } })).ok()).toBeTruthy();
  for (const language of ['Русский', 'English (US)']) {
    await page.goto('/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(language);
    await page.waitForTimeout(650);
    await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved');
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/e2e-team/graph');
    await page.locator('#graph-search').fill('Findthis');
    await page.locator('.graph-result-steps button').last().click();
    const card = page.locator('.graph-detail');
    await expect(card).toBeVisible();
    const identity = page.locator('.graph-result-identity');
    await expect(identity).toContainText('Findthis');
    const before = await identity.innerText();
    await page.locator('.graph-result-steps button').last().press('Enter');
    await expect(identity).not.toHaveText(before);
    await expect(page.locator('.graph-result-steps button').last()).toBeFocused();
    for (const [width, height] of [
      [320, 640],
      [390, 844],
      [768, 1024],
    ]) {
      await page.setViewportSize({ width, height });
      const fits = () =>
        card.evaluate(el => {
          const r = el.getBoundingClientRect();
          return r.left >= 0 && r.right <= innerWidth && el.scrollWidth <= el.clientWidth + 1;
        });
      await expect.poll(fits).toBe(true);
      if (width > 640) continue;
      await expect
        .poll(() => card.evaluate(el => el.getBoundingClientRect().top - document.querySelector('#knowledge-graph-canvas').getBoundingClientRect().top))
        .toBeGreaterThanOrEqual(200);
      await expect
        .poll(() =>
          card.evaluate(el => {
            const stage = document.querySelector('.graph-stage').getBoundingClientRect();
            const drawing = document.querySelector('.graph-surface').getBoundingClientRect();
            const gap = el.getBoundingClientRect().top - stage.bottom;
            return drawing.bottom <= stage.bottom + 1 && gap >= 0 && gap <= 20;
          }),
        )
        .toBe(true);
      const toggle = card.locator('.graph-detail-expand');
      await toggle.click();
      await expect(card.locator('[data-a="openRelatedEntity"]')).toBeVisible();
      await expect.poll(fits).toBe(true);
      await toggle.click();
      await expect(toggle).toBeFocused();
    }
    await page.setViewportSize({ width: 320, height: 640 });
    await card.locator('.graph-detail-expand').click();
    await expect(page.locator('.graph-stage')).toBeHidden();
    await expect(card.locator('.graph-return')).toBeVisible();
    await page.locator('[data-k="graphView"][data-v="list"]').click();
    await expect(card).not.toHaveClass(/is-expanded/);
    const row = page.locator('.graph-list-item[aria-pressed=true]');
    await expect(row).toBeVisible();
    await expect.poll(() => card.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(584);
    await card.locator('.graph-detail-expand').click();
    await expect
      .poll(() => row.evaluate(el => el.getBoundingClientRect().bottom - document.querySelector('.graph-detail').getBoundingClientRect().top))
      .toBeLessThanOrEqual(0);
    await page.locator('[data-k="graphView"][data-v="graph"]').click();
    await page.locator('#graph-search').fill('zz-empty-92471');
    await expect(card).toHaveCount(0);
    await page.locator('.empty-state [data-a="clearGraphQuery"]').click();
    await expect(page.locator('#graph-search')).toBeFocused();
    await expect(card).toHaveCount(0);
  }
});
