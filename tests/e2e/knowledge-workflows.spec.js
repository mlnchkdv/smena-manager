import { zipSync, strToU8 } from 'fflate';
import { readKnowledgeArchive } from '../../src/shared/knowledge-archive.js';
import fs from 'node:fs/promises';
import { expect, test } from './fixtures.js';
import { chooseSelect } from './controls.js';
test.setTimeout(360000);
const waitSaved = async page => {
  await page.waitForTimeout(500);
  await expect(page.locator('#sync-indicator')).toHaveAttribute('data-state', 'saved', { timeout: 15000 });
};
const openViewOptions = async page => {
  const options = page.locator('.knowledge-view-options');
  if ((await options.getAttribute('open')) === null) await options.locator(':scope > summary').click();
};
const setFolderLayout = async (page, value) => {
  await openViewOptions(page);
  await page.locator('[data-in="knowledgeFolderLayout"]').selectOption(value);
  await page.keyboard.press('Escape');
  if (value === 'block') {
    const folders = page.locator('.knowledge-folder-disclosure');
    if ((await folders.getAttribute('open')) === null) await folders.locator(':scope > summary').click();
  }
};
const expectFolderTileBounds = async page => {
  const overflow = await page.locator('.knowledge-folder-tile').evaluateAll(tiles =>
    tiles.map(tile => {
      const action = tile.querySelector('.knowledge-folder-receive');
      const card = tile.querySelector('.knowledge-folder-card');
      return Math.max(
        card ? card.getBoundingClientRect().bottom - tile.getBoundingClientRect().bottom : 0,
        action ? action.getBoundingClientRect().bottom - tile.getBoundingClientRect().bottom : 0,
      );
    }),
  );
  expect(
    overflow.every(value => value <= 2),
    `Folder content exceeds its tile: ${overflow}`,
  ).toBeTruthy();
};
test('quick capture preserves text when its file upload fails', async ({ page }) => {
  await page.goto('/');
  await page.locator('#l-access').fill('e2e-access-id-2026-secure');
  await page.locator('#login-btn').click();
  await page.locator('#o-ws:visible,.shell:visible').first().waitFor();
  if (await page.locator('#o-ws').isVisible()) {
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
  await waitSaved(page);
  const workspace = (await (await page.request.get('/api/workspace')).json()).data;
  await page.route('**/api/files/upload', route => route.fulfill({ status: 503, json: { error: 'Simulated unavailable storage' } }));
  for (const language of ['Русский', 'English (US)']) {
    await page.goto('/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(language);
    await waitSaved(page);
    await page.locator('.topbar [data-pop="create"]').click();
    await page.locator('[data-a="quickCapture"]').click();
    const title = `Capture upload failure ${language}`;
    await page.locator('[data-in="captureField"][data-field="title"]').fill(title);
    await page.locator('[data-in="captureField"][data-field="text"]').fill('Do not lose this text / Не терять этот текст');
    await page.locator('[data-in="captureField"][data-field="project"]').selectOption(workspace.projects[0].id);
    await page.locator('[data-in="captureFiles"]').setInputFiles({ name: 'unavailable.txt', mimeType: 'text/plain', buffer: Buffer.from('small test') });
    await page.locator('[data-a="saveQuickCapture"]').click();
    await page.locator('[data-a="confirmUploadReview"]').click();
    await expect(page.locator('.toast').filter({ hasText: /Материал сохранён|Capture saved/ })).toBeVisible({ timeout: 15000 });
    await waitSaved(page);
    await page.reload();
    await expect(page.locator('.shell')).toBeVisible();
    const document = (await (await page.request.get('/api/workspace-documents/knowledge')).json()).data;
    const note = document.knowledgeNotes.find(note => note.title === title);
    expect(note?.formatted_markdown).toContain('Do not lose this text / Не терять этот текст');
    expect(note?.captureStatus).toBe('unprocessed');
  }
});

test('knowledge reading editing history search and mobile folders work in Russian and English', async ({ page }) => {
  page.setDefaultTimeout(15000);
  await signInKnowledge(page);
  // Other suites share the test account and can leave its persisted locale in
  // English. Establish the locale used by the first editor assertions explicitly.
  await page.goto('/e2e-team/settings/language');
  await page.locator('select[data-k="lang"]').selectOption('Русский');
  await waitSaved(page);
  const snapshot = await (await page.request.get('/api/workspace-documents/knowledge')).json();
  const data = {
    knowledgeFolders: [
      { id: 'kb-parent', name: 'Documentation' },
      { id: 'kb-child', name: 'Guides', parentId: 'kb-parent' },
      { id: 'kb-long', name: 'Архив регламентов / Team reference folder with a long title' },
    ],
    knowledgeNotes: [
      {
        id: 'kb-a',
        title: 'Knowledge Alpha',
        category: 'Imported',
        summary: 'Original import summary',
        formatted_markdown:
          '---\ntitle: Knowledge Alpha\nsummary: Original import summary\ninternal_key: metadata-only-marker\n---\n# Guide\n\nOriginal knowledge content\n\n[[Knowledge Beta]]\n\n| Раздел / Area | Details |\n| --- | --- |\n| Команда | Team reference |',
        tags: ['team'],
        folderId: 'kb-child',
        updatedAt: new Date().toISOString(),
        updatedBy: 'e2e-admin',
      },
      { id: 'kb-b', title: 'Knowledge Beta', formatted_markdown: 'Second reference', tags: ['team'], folderId: null, updatedAt: new Date().toISOString() },
    ],
  };
  expect((await page.request.put('/api/workspace-documents/knowledge', { data: { revision: snapshot.data.revision, data } })).ok()).toBeTruthy();
  await page.goto('/e2e-team/knowledge');
  await page.locator('.knowledge-preview-open').filter({ hasText: 'Knowledge Beta' }).click();
  await page.locator('.knowledge-preview-edit').click();
  await page.locator('[data-a="setKnowledgeEditorPane"][data-pane="source"]').click();
  await page.locator('.knowledge-note-type').click();
  await chooseSelect(page, page.getByRole('dialog').locator('[data-in="noteType"]'), 'instruction');
  await page.locator('[data-in="noteProperty"][data-field="review"]').fill('2026-12-01');
  await page.getByRole('dialog').locator('.modal-f [data-a="closeModal"]').click();
  await waitSaved(page);
  await page.reload();
  await expect(page.locator('.knowledge-drawer')).toContainText('Knowledge Beta');
  await page.locator('.knowledge-note-type').click();
  await expect(page.locator('[data-in="noteProperty"][data-field="review"]')).toHaveValue('2026-12-01');
  await page.getByRole('dialog').locator('.modal-f [data-a="closeModal"]').click();
  await page.locator('.knowledge-reader-actions > summary').click();
  await page.locator('.knowledge-reader-tools [data-a="keepKnowledgeOffline"]').click();
  await expect(page.locator('.toast')).toContainText('Доступно в офлайн-библиотеке', { timeout: 20000 });
  const offline = await page.context().newPage();
  await offline.goto('/offline.html');
  await expect(offline.getByRole('button', { name: /Knowledge Beta/ })).toBeVisible();
  await page.context().setOffline(true);
  await offline.reload();
  await expect(offline.getByRole('heading', { name: 'Офлайн-библиотека', exact: true })).toBeVisible();
  await page.context().setOffline(false);
  await offline.close();
  await page.locator('.knowledge-preview-edit').click();
  await page.locator('[data-a="setKnowledgeEditorPane"][data-pane="source"]').click();
  await chooseSelect(page, page.locator('[data-in="knowledgeEditorFormat"]'), 'blocks');
  await page.locator('[data-a="editKnowledgeBlock"]').first().click();
  const blockInput = page.locator('[data-in="knowledgeBlockText"]');
  await blockInput.fill('Second reference\n\nExtra');
  await blockInput.press('End');
  await blockInput.pressSequentially(' more');
  await waitSaved(page);
  await chooseSelect(page, page.locator('[data-in="knowledgeEditorFormat"]'), 'source');
  await expect(page.locator('#knowledge-body')).toHaveValue('Second reference\n\nExtra more');
  await page.locator('#knowledge-body').fill('Second reference [[');
  await expect(page.locator('#relation-search')).toBeVisible();
  await page.locator('#relation-search').fill('Knowledge Alpha');
  await page.locator('[data-a="createRelation"][data-key="note:kb-a"]').click();
  await expect(page.locator('#knowledge-body')).toHaveValue('Second reference [[note:kb-a|Knowledge Alpha]]');
  await page.locator('#knowledge-body').fill('Second reference');
  await waitSaved(page);
  await page.locator('button[data-a="closeKnowledgeDrawer"]').click();
  await page.locator('[data-a="knowledgeLibraryTools"]').click();
  await page.locator('[data-command="knowledgeArchive"]').click();
  await expect(page.locator('.knowledge-tool-dialog h2')).toHaveText('Архив базы знаний');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('[data-a="exportKnowledgeArchive"]').click();
  const archiveDownload = await downloadPromise;
  const exported = readKnowledgeArchive(await fs.readFile(await archiveDownload.path()));
  expect(exported.payload.notes).toHaveLength(2);
  const importZip = zipSync({
    'Guides/From ZIP.md': strToU8('# From ZIP\n\nArchive body\n\n![Pixel](../assets/pixel.png)'),
    'assets/pixel.png': Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/X1kAAAAASUVORK5CYII=', 'base64'),
  });
  await page.locator('[data-in="readKnowledgeArchive"]').setInputFiles({ name: 'vault.zip', mimeType: 'application/zip', buffer: Buffer.from(importZip) });
  const core = await (await page.request.get('/api/workspace')).json();
  await page.locator('[data-in="archiveOption"][data-field="project"]').selectOption(core.data.projects[0].id);
  await page.locator('[data-a="importKnowledgeArchive"]').click();
  await page.locator('[data-a="confirmUploadReview"]').click();
  await expect(page.locator('.knowledge-tool-dialog')).toHaveCount(0, { timeout: 20000 });
  await waitSaved(page);
  await page.reload();
  const imported = await (await page.request.get('/api/workspace-documents/knowledge')).json();
  const zippedNote = imported.data.knowledgeNotes.find(n => n.title === 'From ZIP');
  expect(zippedNote).toBeTruthy();
  expect(zippedNote.formatted_markdown).toContain('../assets/pixel.png');
  const assetId = zippedNote.assets['../assets/pixel.png'];
  expect(assetId).toBeTruthy();
  expect((await page.request.get(`/api/files/${assetId}/content`)).ok()).toBeTruthy();
  const cleaned = {
    knowledgeNotes: imported.data.knowledgeNotes.filter(n => ['kb-a', 'kb-b'].includes(n.id)),
    knowledgeFolders: imported.data.knowledgeFolders.filter(f => ['kb-parent', 'kb-child', 'kb-long'].includes(f.id)),
  };
  expect((await page.request.put('/api/workspace-documents/knowledge', { data: { revision: imported.data.revision, data: cleaned } })).ok()).toBeTruthy();
  await page.reload();
  await page.locator('[data-in="knowledgeQuery"]').fill('type:instruction field:review<2026-12-02');
  await expect(page.locator('.knowledge-preview-open')).toHaveCount(1);
  await expect(page.locator('.knowledge-preview-open')).toContainText('Knowledge Beta');
  await page.locator('[data-in="knowledgeQuery"]').fill('"original knowledge"');
  await expect(page.locator('.knowledge-preview-open')).toHaveCount(1);
  await expect(page.locator('.knowledge-preview-excerpt mark')).toHaveText('Original knowledge');
  await page.locator('[data-a="knowledgeLibraryTools"]').click();
  await page.locator('[data-command="saveKnowledgeView"]').click();
  await page.locator('#prompt-in').fill('Pinned review');
  await page.locator('[data-a="promptSubmit"]').click();
  await page.reload();
  await page.locator('[data-a="knowledgeLibraryTools"]').click();
  await expect(page.locator('[data-a="openSavedKnowledgeSearch"]')).toHaveText('Pinned review');
  await page.locator('[data-a="openSavedKnowledgeSearch"]').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.knowledge-preview-open')).toHaveCount(1);
  await page.locator('.knowledge-preview-open').click();
  await expect(page.locator('.knowledge-drawer')).toContainText('Knowledge Beta');
  await expect(page.locator('.shell')).toHaveAttribute('inert', '');
  await expect(page.locator('.knowledge-quick-content').first()).not.toContainText('metadata-only-marker');
  await expect(page.locator('.knowledge-frontmatter')).not.toHaveAttribute('open');
  await page.locator('.knowledge-frontmatter>summary').click();
  await expect(page.locator('.knowledge-frontmatter pre')).toContainText('metadata-only-marker');
  await page.locator('.knowledge-frontmatter>summary').click();
  await page.locator('.knowledge-preview-edit').click();
  await page.locator('[data-a="setKnowledgeEditorPane"][data-pane="source"]').click();
  await expect(page.locator('#knowledge-body')).toHaveValue(/internal_key: metadata-only-marker/);
  if (await page.locator('[data-a="toggleKnowledgeFormatting"]').isVisible()) await page.locator('[data-a="toggleKnowledgeFormatting"]').click();
  await page.locator('[data-a="toggleKnowledgeEditorPreview"]').click();
  const originalSource = await page.locator('#knowledge-body').inputValue();
  await page.locator('#knowledge-body').fill(originalSource + '\nPreview typing check');
  await expect(page.locator('.knowledge-live-preview .knowledge-quick-content')).toContainText('Preview typing check');
  await expect(page.locator('.knowledge-live-preview .knowledge-quick-content')).not.toContainText('metadata-only-marker');
  await expect(page.locator('.knowledge-live-preview .knowledge-frontmatter>summary')).toHaveText('Метаданные исходника');
  await expect(page.locator('.knowledge-live-preview .knowledge-quick-content')).toHaveAttribute('translate', 'no');
  await page.locator('#knowledge-body').fill(originalSource);
  await page.locator('[data-a="toggleKnowledgeEditorPreview"]').click();
  await page.locator('#knowledge-title').fill('Renamed legacy Alpha');
  await page.locator('[data-a="openNoteProperties"]').last().click();
  await page.locator('#knowledge-summary').fill('Edited legacy summary');
  await page.locator('#knowledge-summary').press('Tab');
  await page.getByRole('dialog').locator('.modal-f [data-a="closeModal"]').click();
  await waitSaved(page);
  const renamedDocument = await (await page.request.get('/api/workspace-documents/knowledge')).json();
  expect(renamedDocument.data.knowledgeNotes.find(note => note.id === 'kb-a').sourceFormat).toBe('markdown');
  await page.reload();
  await expect(page.locator('.knowledge-drawer')).toContainText('Renamed legacy Alpha');
  await expect(page.locator('.knowledge-quick-content').first()).not.toContainText('metadata-only-marker');
  await expect(page.locator('.knowledge-frontmatter').first()).not.toHaveAttribute('open');
  await page.locator('.knowledge-preview-edit').click();
  await page.locator('[data-a="setKnowledgeEditorPane"][data-pane="source"]').click();
  await page.locator('.knowledge-history>summary').click();
  await openHistoryRow(page, 'first');
  await page.locator('[data-a="restoreKnowledgeVersion"]').first().click();
  await page.locator('[data-a="confirmOk"]').click();
  await waitSaved(page);
  await expect(page.locator('#knowledge-title')).toHaveValue('Knowledge Alpha');
  await openHistoryRow(page, 'first');
  await expect(page.locator('.knowledge-history-row .knowledge-quick-content').first()).not.toContainText('metadata-only-marker');
  await expect(page.locator('.knowledge-history-row .knowledge-frontmatter pre').first()).toContainText('metadata-only-marker');
  await page.locator('#knowledge-body').fill('Updated knowledge body');
  await waitSaved(page);
  await expect(page.locator('.knowledge-editor-save')).toHaveText('Сохранено');
  await page.reload();
  await expect(page.locator('.knowledge-preview-open')).toHaveCount(2);
  await expect(page.locator('.knowledge-drawer')).toContainText('Knowledge Alpha');
  await expect(page.locator('.knowledge-quick-content').first()).toContainText('Updated knowledge body');
  await page.locator('.knowledge-preview-edit').click();
  await page.locator('[data-a="setKnowledgeEditorPane"][data-pane="source"]').click();
  await page.locator('.knowledge-history>summary').click();
  await openHistoryRow(page, 'first');
  await openHistoryRow(page, 'first');
  await expect(page.locator('.knowledge-history-row .knowledge-quick-content').first()).not.toContainText('metadata-only-marker');
  await expect(page.locator('.knowledge-history-row .knowledge-frontmatter pre').first()).toContainText('metadata-only-marker');
  await expect(page.locator('[data-a="restoreKnowledgeVersion"]').first()).toBeVisible();
  // The rename/restore check adds a newer renamed snapshot; restore the
  // original import explicitly rather than assuming the newest is original.
  const originalVersion = await openHistoryRow(page, 'last');
  await originalVersion.locator('[data-a="restoreKnowledgeVersion"]').click();
  await page.locator('[data-a="confirmOk"]').click();
  await waitSaved(page);
  await page.reload();
  await expect(page.locator('.knowledge-drawer')).toContainText('Knowledge Alpha');
  await expect(page.locator('.knowledge-quick-content').first()).toContainText('Original knowledge content');
  await page.locator('button[data-a="closeKnowledgeDrawer"]').click();
  expect(await page.locator('.knowledge-content-actions').evaluate(el => parseFloat(getComputedStyle(el).columnGap))).toBeGreaterThanOrEqual(8);
  await expect(page.locator('#knowledge-search')).toHaveValue('"original knowledge"');
  await page.locator('[data-a="clearKnowledgeQuery"]').click();
  await expect(page.locator('#knowledge-search')).toHaveValue('');
  await setFolderLayout(page, 'inline');
  await page.reload();
  await expect(page.locator('#knowledge-search')).toHaveValue('');
  await expect(page.locator('[data-in="knowledgeFolderLayout"]')).toHaveValue('inline');
  await expect(page.locator('.knowledge-mixed-grid .knowledge-folder-tile')).toHaveCount(2);
  await expect(page.locator('.knowledge-mixed-grid .knowledge-preview-card')).toHaveCount(2);
  await expect(page.locator('.knowledge-content > .knowledge-folder-browser')).toHaveCount(0);
  const folderIconTops = await page
    .locator('.knowledge-mixed-grid .knowledge-folder-card > svg')
    .evaluateAll(icons => icons.map(icon => icon.getBoundingClientRect().top));
  expect(Math.abs(folderIconTops[0] - folderIconTops[1])).toBeLessThanOrEqual(1);
  await page.screenshot({ path: 'output/playwright/knowledge-mixed-local-desktop-20261022.png' });
  await openViewOptions(page);
  await page.locator('[data-a="toggleKnowledgeFolderCards"]').click();
  await expect(page.locator('[data-in="knowledgeFolderLayout"]')).toBeDisabled();
  await openViewOptions(page);
  await page.locator('[data-a="toggleKnowledgeFolderCards"]').click();
  await expect(page.locator('[data-in="knowledgeFolderLayout"]')).toHaveValue('inline');
  for (const [language, folderLabel, editLabel] of [
    ['Русский', 'Папки', 'Редактировать заметку'],
    ['English (US)', 'Folders', 'Edit note'],
  ]) {
    await page.goto('/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(language);
    await waitSaved(page);
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto('/e2e-team/knowledge');
    const rootCrumb = page.locator('.knowledge-breadcrumbs [data-a="setKnowledgeFolder"][data-folder="all"]');
    if (await rootCrumb.isVisible()) await rootCrumb.click();
    await page.locator('[data-a="knowledgeLibraryTools"]').click();
    await page.locator('[data-command="noteTemplates"]').click();
    await expect(page.locator('.knowledge-tool-dialog h2')).toHaveText(language === 'Русский' ? 'Шаблоны заметок' : 'Note templates');
    expect(await page.locator('.knowledge-tool-dialog').evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(321);
    await page.locator('.knowledge-tool-dialog [data-a="closeModal"]').last().click();
    await page.locator('[data-a="knowledgeLibraryTools"]').click();
    await page.locator('[data-command="knowledgeArchive"]').click();
    await expect(page.locator('.knowledge-tool-dialog h2')).toHaveText(language === 'Русский' ? 'Архив базы знаний' : 'Knowledge archive');
    expect(await page.locator('.knowledge-tool-dialog').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.locator('.knowledge-tool-dialog [data-a="closeModal"]').last().click();
    await expect(page.locator('[data-in="knowledgeFolderLayout"]')).toHaveAttribute(
      'aria-label',
      language === 'Русский' ? 'Отображение папок' : 'Folder display',
    );
    await setFolderLayout(page, 'block');
    await expect(page.locator('.knowledge-folder-disclosure .knowledge-folder-browser')).toBeVisible();
    await page.locator('[data-a="focusKnowledgeNotes"]').press('Enter');
    await expect(page.locator('.knowledge-preview-open').first()).toBeFocused();
    await expect(page.locator('.knowledge-drawer')).toHaveCount(0);
    await setFolderLayout(page, 'inline');
    await expect(page.locator('.knowledge-mixed-grid .knowledge-folder-card').first()).toBeVisible();
    const folderBoxes = await page.locator('.knowledge-mixed-grid .knowledge-folder-tile').evaluateAll(tiles =>
      tiles.map(el => {
        const box = el.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width };
      }),
    );
    expect(Math.abs(folderBoxes[0].y - folderBoxes[1].y)).toBeLessThan(2);
    expect(folderBoxes[1].x).toBeGreaterThan(folderBoxes[0].x + folderBoxes[0].width);
    expect((await page.locator('.knowledge-preview-card').first().boundingBox()).width).toBeGreaterThan(280);
    expect(await page.locator('html').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(2);
    await page.screenshot({ path: `output/playwright/knowledge-mixed-local-mobile-${language === 'Русский' ? 'ru' : 'en'}-20261022.png` });
    await expect(page.locator('[data-a="focusKnowledgeNotes"]')).toHaveAttribute('aria-label', language === 'Русский' ? 'К заметкам' : 'Jump to notes');
    await page.locator('[data-a="focusKnowledgeNotes"]').press('Enter');
    await expect(page.locator('.knowledge-preview-open').first()).toBeFocused();
    await expect(page.locator('.knowledge-content-actions [data-a="chooseKnowledgeFiles"]:visible')).toHaveCount(0);
    await expect(page.locator('.knowledge-create > [data-a="newKnowledgeNote"]')).toHaveAccessibleName(language === 'Русский' ? 'Новая заметка' : 'New note');
    expect((await page.locator('.knowledge-create > [data-a="newKnowledgeNote"]').boundingBox()).height).toBeGreaterThanOrEqual(44);
    await page.locator('#knowledge-import-files').setInputFiles(
      Array.from({ length: 4 }, (_, i) => ({
        name: `Mobile import ${i}.${i % 2 ? 'txt' : 'md'}`,
        mimeType: 'text/plain',
        buffer: Buffer.from(`# Mobile import ${i}\n\nТекст / Team content ${i}`),
      })),
    );
    await expect(page.locator('.knowledge-import-review li')).toHaveCount(4);
    await expect(page.locator('.knowledge-import-dialog')).toContainText(language === 'Русский' ? 'Готово к импорту' : 'Ready to import');
    for (const button of await page.locator('.knowledge-import-dialog .modal-f button').all())
      expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect((await page.locator('.knowledge-import-counts').boundingBox()).height).toBeLessThan(80);
    expect(await page.locator('.knowledge-import-dialog').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(2);
    await page.locator('.knowledge-import-dialog .modal-f [data-a="closeModal"]').click();
    await page.locator('#knowledge-selection-start').click();
    await page.locator('.knowledge-folder-card-options summary').first().click();
    await page.locator('[data-in="knowledgeSelect"]').last().focus();
    // Measure stability with the entire card visible. Selecting a clipped card
    // deliberately brings its bottom edge above mobile navigation.
    await page
      .locator('.knowledge-preview-card')
      .last()
      .evaluate(card => card.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const scrollBeforeSelection = await page.locator('.knowledge-main').evaluate(el => el.scrollTop);
    const cardBeforeSelection = (await page.locator('.knowledge-preview-card').last().boundingBox()).y;
    expect(scrollBeforeSelection).toBeGreaterThan(0);
    await page.locator('[data-in="knowledgeSelect"]').last().press('Space');
    expect(await page.locator('.knowledge-main').evaluate(el => el.scrollTop)).toBeGreaterThanOrEqual(scrollBeforeSelection - 2);
    await expect
      .poll(async () => Math.abs((await page.locator('.knowledge-preview-card').last().boundingBox()).y - cardBeforeSelection), { timeout: 1000 })
      .toBeLessThanOrEqual(2);
    await expect(page.locator('.knowledge-folder-card-options').first()).not.toHaveAttribute('open', '');
    await expectFolderTileBounds(page);
    await page.locator('.knowledge-folder-card-options summary').first().click();
    await expectFolderTileBounds(page);
    await page.locator('[data-a="clearKnowledgeSelection"]').click();
    await page.locator('.knowledge-content .knowledge-mobile-folder-button').click();
    await expect(page.locator('.knowledge-sidebar[role="dialog"]')).toBeVisible();
    await expect(page.locator('[data-in="knowledgeFolderQuery"]')).not.toBeFocused();
    await expect(page.locator('.knowledge-sidebar')).toHaveAttribute('aria-label', folderLabel);
    // Native summaries must participate in the same focus loop as the tree.
    const reached = new Set();
    for (let step = 0; step < 40; step++) {
      reached.add(await page.evaluate(() => document.activeElement?.getAttribute('data-in') || document.activeElement?.getAttribute('data-folder')));
      await page.keyboard.press('Tab');
    }
    expect(reached.has('knowledgeFolderQuery')).toBeTruthy();
    // Folder rows now have one Tab entry; arrows reach children without selecting.
    const rows = page.locator('.knowledge-folders button[data-a="setKnowledgeFolder"]');
    await rows.first().focus();
    const folderStops = new Set();
    for (let step = 0; step < 12; step++) {
      folderStops.add(await page.evaluate(() => document.activeElement?.getAttribute('data-folder')));
      await page.keyboard.press('ArrowDown');
    }
    expect(folderStops.has('kb-child')).toBeTruthy();
    await page.locator('[data-in="knowledgeFolderQuery"]').fill('Guides');
    await page.locator('.knowledge-sidebar .knowledge-folder[data-folder="kb-child"]').click();
    await expect(page.locator('#knowledge-view-title')).toBeFocused();
    await expect(page.locator('#knowledge-view-title')).toHaveAccessibleName('Guides');
    await expect(page.locator('.knowledge-sidebar[role="dialog"]')).toHaveCount(0);
    await expect(page.locator('.knowledge-preview-open')).toHaveCount(1);
    expect(await page.locator('.knowledge-main').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(2);
    await expect(page.locator('.knowledge-content .knowledge-mobile-folder-button')).toHaveText('Guides');
    await expect(page.locator('.knowledge-content .knowledge-mobile-folder-button')).toHaveAccessibleName(`${folderLabel}: Guides`);
    await page.locator('.knowledge-preview-open').click();
    await expect(page.locator('.knowledge-preview-edit')).toHaveAccessibleName(editLabel);
    await expect(page.locator('.knowledge-preview-edit')).toBeInViewport();
    await expect(page.locator('.knowledge-frontmatter>summary')).toHaveText(language === 'Русский' ? 'Метаданные исходника' : 'Source metadata');
    await expect(page.locator('.knowledge-quick-content').first()).not.toContainText('metadata-only-marker');
    await page.locator('.knowledge-frontmatter>summary').click();
    await expect(page.locator('.knowledge-frontmatter pre')).toBeVisible();
    expect((await page.locator('.knowledge-frontmatter>summary').boundingBox()).height).toBeGreaterThanOrEqual(44);
    await page.locator('.knowledge-frontmatter>summary').click();
    await expect(page.locator('.knowledge-quick-content').first().getByRole('table')).toBeVisible();
    await expect(page.locator('.knowledge-quick-content').first().getByRole('columnheader').first()).toHaveText('Раздел / Area');
    await expect.poll(async () => Math.abs((await page.locator('.knowledge-drawer').boundingBox()).x)).toBeLessThanOrEqual(1);
    const box = await page.locator('.knowledge-drawer').boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(321);
    expect(await page.locator('.knowledge-drawer').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(2);
    await page.screenshot({ path: `output/playwright/knowledge-preview-${language === 'Русский' ? 'ru' : 'en'}-320.png` });
    await page.locator('button[data-a="closeKnowledgeDrawer"]').click();
    await page.locator('.knowledge-preview-move').click();
    await expect(page.locator('#knowledge-move-search')).not.toBeFocused();
    await expect(page.locator('#mt-knowledgeMove')).toBeFocused();
    await expect(page.locator('[data-a="confirmKnowledgeMove"]')).toBeDisabled();
    await expect(page.locator('.knowledge-move-dialog')).toContainText(language === 'Русский' ? 'Перемещение заметок' : 'Move notes');
    await page.locator('[data-a="browseKnowledgeMove"][data-folder=""]').click();
    await expect(page.locator('[data-a="confirmKnowledgeMove"]')).toBeEnabled();
    expect((await page.locator('[data-a="confirmKnowledgeMove"]').boundingBox()).height).toBeGreaterThanOrEqual(44);
    const moveBox = await page.locator('.knowledge-move-dialog').boundingBox();
    expect(moveBox.x).toBeGreaterThanOrEqual(-1);
    expect(moveBox.x + moveBox.width).toBeLessThanOrEqual(321);
    expect(await page.locator('.knowledge-move-dialog').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(2);
    await page.locator('.knowledge-move-dialog [data-a="closeModal"]').first().click();
  }
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/e2e-team/knowledge');
  await page.locator('.knowledge-sidebar [data-a="setKnowledgeFolder"][data-folder="all"]').click();
  await page.locator('[data-in="knowledgeQuery"]').fill('');
  await page.locator('#knowledge-selection-start').click();
  await page.locator('[data-in="knowledgeSelect"][data-id="kb-a"]').check();
  await page.locator('.knowledge-bulk [data-a="moveKnowledgeNote"]').click();
  await expect(page.locator('[data-a="confirmKnowledgeMove"]')).toBeDisabled();
  await page.locator('[data-a="browseKnowledgeMove"][data-folder=""]').click();
  await page.locator('[data-a="confirmKnowledgeMove"]').click();
  await waitSaved(page);
  await page.reload();
  const updated = await (await page.request.get('/api/workspace-documents/knowledge')).json();
  expect(updated.data.knowledgeNotes.find(note => note.id === 'kb-a').folderId).toBeNull();
  await page.locator('#knowledge-selection-start').click();
  await page.locator('[data-in="knowledgeSelect"][data-id="kb-a"]').check();
  await page.locator('[data-in="knowledgeSelect"][data-id="kb-b"]').check();
  await expect(page.locator('[data-a="selectKnowledgePage"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.knowledge-preview-card[data-id="kb-a"]').dragTo(page.locator('.knowledge-folder-card[data-folder="kb-parent"]'));
  await waitSaved(page);
  await page.reload();
  const dragged = await (await page.request.get('/api/workspace-documents/knowledge')).json();
  expect(dragged.data.knowledgeNotes.every(note => note.folderId === 'kb-parent')).toBeTruthy();
  const indexed = await page.request.get('/api/knowledge/search?q=original%20knowledge&folder=all&offset=0');
  expect(indexed.ok()).toBeTruthy();
  expect((await indexed.json()).ids).toEqual(['kb-a']);
});

test('knowledge scale search folder paging and bulk moves work in both languages on mobile', async ({ page }) => {
  page.setDefaultTimeout(15000);
  await signInKnowledge(page);
  // Exercise bounded rendering, cross-page selection and path search at scale.
  const scaleSnapshot = await (await page.request.get('/api/workspace-documents/knowledge')).json();
  const scaleFolders = Array.from({ length: 550 }, (_, i) => ({
    id: `scale-folder-${i}`,
    name: i < 50 ? `Раздел ${String(i).padStart(3, '0')} / Section ${String(i).padStart(3, '0')}` : `Подпапка ${i} / Subfolder ${i}`,
    parentId: i < 50 ? null : `scale-folder-${(i - 50) % 50}`,
  }));
  const scaleNotes = Array.from({ length: 3000 }, (_, i) => ({
    id: `scale-note-${i}`,
    title: `Материал ${String(i).padStart(4, '0')} / Team note — подробный регламент команды с длинным названием / detailed team reference with a long title`,
    formatted_markdown: `Large batch marker. Материал команды. unique-${i}`,
    folderId: `scale-folder-${i % 550}`,
    updatedAt: '2026-10-20T00:00:00.000Z',
  }));
  expect(
    (
      await page.request.put('/api/workspace-documents/knowledge', {
        data: { revision: scaleSnapshot.data.revision, data: { knowledgeFolders: scaleFolders, knowledgeNotes: scaleNotes } },
      })
    ).ok(),
  ).toBeTruthy();
  for (const [language, target, parent] of [
    ['Русский', 549, '049'],
    ['English (US)', 548, '048'],
  ]) {
    await page.goto('/e2e-team/settings/language');
    // A cold bootstrap reads 3000 isolated document files. Windows filesystem
    // scanning can exceed the normal 15s action budget; wait for readiness
    // explicitly while keeping all subsequent interactions at that budget.
    await expect(page.locator('select[data-k="lang"]')).toBeAttached({ timeout: 45000 });
    await page.locator('select[data-k="lang"]').selectOption(language);
    await waitSaved(page);
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto('/e2e-team/knowledge');
    const rootCrumb = page.locator('.knowledge-breadcrumbs [data-a="setKnowledgeFolder"][data-folder="all"]');
    if (await rootCrumb.isVisible()) await rootCrumb.click();
    await page.locator('[data-in="knowledgeQuery"]').fill('');
    await setFolderLayout(page, language === 'Русский' ? 'block' : 'inline');
    const folderPageSize = language === 'Русский' ? 4 : 2;
    // Paging must remain usable when the activated navigation button becomes disabled.
    await expect(page.locator('.knowledge-folder-card')).toHaveCount(folderPageSize);
    await page.locator('[data-a="knowledgeFolderCardPage"][data-key="next"]').press('Enter');
    await expect(page.locator('.knowledge-folder-card').first()).toBeFocused();
    await expect(page.locator('.knowledge-folder-card').first()).toHaveAttribute('data-folder', `scale-folder-${folderPageSize}`);
    await page.locator('#knowledge-subfolder-search').fill('"Section 04"');
    await expect(page.locator('.knowledge-folder-card')).toHaveCount(folderPageSize);
    for (let i = 1; i < Math.ceil(10 / folderPageSize); i++) await page.locator('[data-a="knowledgeFolderCardPage"][data-key="next"]').press('Enter');
    await expect(page.locator('.knowledge-folder-card')).toHaveCount(2);
    await expect(page.locator('[data-a="knowledgeFolderCardPage"][data-key="next"]')).toBeDisabled();
    await expect(page.locator('.knowledge-folder-card').first()).toBeFocused();
    const pagedFolder = await page.locator('.knowledge-folder-card').first().boundingBox();
    expect(pagedFolder.y).toBeGreaterThanOrEqual(0);
    expect(pagedFolder.y + pagedFolder.height).toBeLessThanOrEqual(740);
    await page.locator('[data-a="knowledgeFolderCardPage"][data-key="previous"]').press('Enter');
    await expect(page.locator('.knowledge-folder-card').first()).toBeFocused();
    await page.locator('[data-a="clearKnowledgeFolderCardQuery"]').click();
    await expect(page.locator('#knowledge-subfolder-search')).toBeFocused();
    await expect(page.locator('.knowledge-folder-card').first()).toHaveAttribute('data-folder', 'scale-folder-0');
    await page.locator('.knowledge-filter-options > summary').click();
    await chooseSelect(page, page.locator('[data-in="knowledgeSort"]'), 'title');
    await page.keyboard.press('Escape');
    await page.locator('[data-in="knowledgeQuery"]').fill('"Large batch marker"');
    await expect(page.locator('.knowledge-preview-card')).toHaveCount(60);
    const title = page.locator('.knowledge-preview-head strong').first();
    await expect(title).toHaveAttribute('title', scaleNotes[0].title);
    // Indexed search can replace the local result while offscreen cards are skipped.
    await expect(async () => {
      const folders = page.locator('.knowledge-folder-disclosure');
      if ((await folders.count()) && (await folders.getAttribute('open')) === null) await folders.locator(':scope > summary').click();
      await page.locator('[data-a="focusKnowledgeNotes"]').click();
      const titleBox = await title.boundingBox();
      const timeBox = await page.locator('.knowledge-note-time').first().boundingBox();
      expect(titleBox?.width).toBeGreaterThan(150);
      expect(titleBox.height).toBeLessThanOrEqual(46);
      expect(timeBox.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height - 1);
      expect(
        await page
          .locator('.knowledge-preview-card')
          .first()
          .evaluate(el => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(2);
    }).toPass({ timeout: 10000 });
    await page.locator('#knowledge-selection-start').click();
    await page.locator('.knowledge-bulk-options > summary').click();
    await page.locator('[data-a="selectKnowledgePage"]').click();
    await page.locator('.knowledge-pagination [data-offset="60"]').click();
    // Once selection starts, page selection moves into the bulk actions menu.
    await page.locator('.knowledge-bulk-options > summary').click();
    await page.locator('[data-a="selectKnowledgePage"]').click();
    await expect(page.locator('.knowledge-selection-count b')).toHaveText('120');
    await page.locator('.knowledge-pagination [data-offset="0"]').click();
    await expect(page.locator('.knowledge-pagination .num')).toContainText('1–60');
    await expect(page.locator('.knowledge-selection-count b')).toHaveText('120');
    await page.locator('.knowledge-bulk [data-a="moveKnowledgeNote"]').click();
    await page.locator('#knowledge-move-search').fill(`${parent} "Subfolder ${target}"`);
    await expect(page.locator('.knowledge-move-row')).toHaveCount(1);
    await page.locator(`.knowledge-move-row[data-folder="scale-folder-${target}"]`).click();
    await page.locator('[data-a="confirmKnowledgeMove"]').click();
    await waitSaved(page);
    await page.reload();
    const movedScale = await (await page.request.get('/api/workspace-documents/knowledge')).json();
    expect(movedScale.data.knowledgeNotes).toHaveLength(3000);
    expect(movedScale.data.knowledgeNotes.filter(note => note.folderId === `scale-folder-${target}`)).toHaveLength(125);
    expect(
      movedScale.data.knowledgeNotes.filter(note => Number(note.id.replace('scale-note-', '')) < 120).every(note => note.folderId === `scale-folder-${target}`),
    ).toBeTruthy();
    await page.locator('.knowledge-content .knowledge-mobile-folder-button').click();
    await page.locator('[data-in="knowledgeFolderQuery"]').fill(`${parent} "Subfolder ${target}"`);
    await page.locator(`.knowledge-sidebar .knowledge-folder[data-folder="scale-folder-${target}"]`).click();
    await expect(page.locator('#knowledge-view-title')).toBeFocused();
    await expect(page.locator('.knowledge-preview-card')).toHaveCount(60);
    await expect(page.locator('.knowledge-folder-browser, .knowledge-notes-section-head')).toHaveCount(0);
    const options = page.locator('.knowledge-breadcrumbs .knowledge-folder-options');
    await options.locator('summary').click();
    await expect(options.locator('[data-a="newKnowledgeFolder"]')).toBeInViewport();
    await expect(options.locator('.select-btn')).toBeInViewport();
    await options.locator('summary').click();
    expect(await page.locator('.knowledge-main').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(2);
    await page.screenshot({ path: `output/playwright/knowledge-scale-move-${language === 'Русский' ? 'ru' : 'en'}-320.png` });
    await page.locator('.knowledge-folder-title-button').click();
    await page.locator('.knowledge-sidebar .knowledge-folder[data-folder="all"]').click();
    await page.locator('[data-in="knowledgeQuery"]').fill('"unique-2999"');
    await expect(page.locator('.knowledge-preview-card')).toHaveCount(1);
    await expect(page.locator('.knowledge-preview-card')).toHaveAttribute('data-id', 'scale-note-2999');
  }
});

async function openHistoryRow(page, position) {
  const rows = page.locator('.knowledge-history-row');
  const row = position === 'last' ? rows.last() : rows.first();
  await expect(row).toBeVisible();
  const load = row.locator('[data-a="loadKnowledgeVersion"]');
  if (await load.count()) await load.click();
  await expect(row.locator('details').first()).toBeVisible();
  if ((await row.locator('details').first().getAttribute('open')) === null) await row.locator('details > summary').first().click();
  await expect(row.locator('.knowledge-quick-content')).toBeVisible();
  return row;
}

async function signInKnowledge(page) {
  await page.goto('/');
  await page.locator('#l-access').fill('e2e-access-id-2026-secure');
  await page.locator('#login-btn').click();
  await page.locator('#o-ws:visible,.shell:visible').first().waitFor();
  if (await page.locator('#o-ws').isVisible()) {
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
  await waitSaved(page);
}

test('large note opens matches and version history without losing reading context', async ({ page }, testInfo) => {
  await signInKnowledge(page);
  const query = 'maturitymarker';
  const source = Array.from({ length: 256 }, (_, i) => '## Section ' + i + '\n\n' + 'Research observations. '.repeat(96)).join('\n\n');
  async function save(body) {
    const snapshot = (await (await page.request.get('/api/workspace-documents/knowledge')).json()).data;
    const note = { id: 'timed-note', title: 'Long document', formatted_markdown: body, updatedAt: new Date().toISOString() };
    const response = await page.request.put('/api/workspace-documents/knowledge', {
      data: { revision: snapshot.revision, data: { knowledgeFolders: [], knowledgeNotes: [note] } },
    });
    expect(response.ok(), await response.text()).toBeTruthy();
  }
  await save('Previous edition.\n\n' + source);
  await save(query + '\n\n' + source);
  const results = [];
  for (const [language, width] of [
    ['Русский', 320],
    ['Русский', 390],
    ['English (US)', 320],
    ['English (US)', 390],
  ]) {
    await page.setViewportSize({ width, height: 760 });
    await page.goto('/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(language);
    await waitSaved(page);
    await page.goto('/e2e-team/knowledge');
    await page.locator('[data-in="knowledgeQuery"]').fill(query);
    const open = page.locator('.knowledge-preview-card[data-id="timed-note"] .knowledge-preview-open');
    await open.waitFor();
    const start = Date.now();
    await open.click();
    await expect(page.locator('.knowledge-quick-content').first()).toContainText(query);
    const bodyMs = Date.now() - start;
    const hit = page.locator('mark[data-knowledge-match]').first();
    await expect(hit).toBeVisible();
    const matchMs = Date.now() - start;
    const scroller = page.locator('.knowledge-drawer-body');
    await scroller.evaluate(el => {
      el.scrollTop = 1000;
    });
    await page.locator('.knowledge-reader-actions > summary').click();
    const top = await scroller.evaluate(el => el.scrollTop);
    const versionStart = Date.now();
    await page.locator('[data-a="viewKnowledgeHistory"]').click();
    await openHistoryRow(page, 'first');
    const versionMs = Date.now() - versionStart;
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal')).toHaveCount(0);
    await expect(page.locator('.knowledge-find')).toContainText(query);
    await expect.poll(async () => Math.abs((await scroller.evaluate(el => el.scrollTop)) - top)).toBeLessThan(4);
    results.push({ language, width, bodyMs, matchMs, versionMs, sourceBytes: Buffer.byteLength(source) });
  }
  const output = testInfo.outputPath('note-timings.json');
  await fs.writeFile(output, JSON.stringify(results));
  await testInfo.attach('note-timings.json', { path: output, contentType: 'application/json' });
});

test('leaf folder keeps the first note and folder actions in reach on mobile and tablet', async ({ page }) => {
  await signInKnowledge(page);
  const snapshot = await (await page.request.get('/api/workspace-documents/knowledge')).json();
  const leaf = { id: 'folder-leaf', name: 'Еженедельные отчёты / Weekly reports', parentId: 'folder-parent' };
  const data = {
    knowledgeFolders: [{ id: 'folder-parent', name: 'Projects', parentId: null }, leaf],
    knowledgeNotes: [
      {
        id: 'note-demo',
        title: 'Weekly digest 21–27 Dec 2026',
        formatted_markdown: '# Weekly digest 21–27 Dec 2026\n\nNext steps',
        folderId: leaf.id,
        updatedAt: new Date().toISOString(),
      },
    ],
  };
  expect((await page.request.put('/api/workspace-documents/knowledge', { data: { revision: snapshot.data.revision, data } })).ok()).toBeTruthy();
  for (const language of ['Русский', 'English (US)']) {
    await page.goto('/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(language);
    await waitSaved(page);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/e2e-team/knowledge');
    await page.locator('.knowledge-folder-title-button').click();
    await page.locator('[data-in="knowledgeFolderQuery"]').fill('Weekly');
    await page.locator('.knowledge-sidebar .knowledge-folder[data-folder="folder-leaf"]').click();
    for (const [width, height] of [
      [320, 640],
      [390, 844],
      [768, 1024],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(page.locator('.knowledge-folder-disclosure,.knowledge-notes-section-head')).toHaveCount(0);
      await expect(page.locator('.knowledge-preview-card').first()).toBeInViewport();
      const options = page.locator('.knowledge-folder-options');
      await options.locator('summary').click();
      await expect(options.locator('[data-a="newKnowledgeFolder"]')).toBeInViewport({ ratio: 0.98 });
      await expect(options.locator('.select-btn')).toBeInViewport({ ratio: 0.98 });
      // Visibility alone does not catch the View button painted over the panel.
      expect(
        await options.locator(':scope > div').evaluate(panel => {
          const bounds = panel.getBoundingClientRect();
          const view = document.querySelector('.knowledge-view-options > summary').getBoundingClientRect();
          const left = Math.max(view.left, bounds.left),
            right = Math.min(view.right, bounds.right);
          const top = Math.max(view.top, bounds.top),
            bottom = Math.min(view.bottom, bounds.bottom);
          if (left >= right || top >= bottom) return true;
          return panel.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
        }),
      ).toBe(true);
      await page.keyboard.press('Escape');
      await expect(options).not.toHaveAttribute('open');
      await page.screenshot({ path: 'output/playwright/boards-audit/leaf-' + language.slice(0, 2) + '-' + width + '.png' });
    }
  }
});

test('clearing knowledge search after a reader return survives a catalogue reload', async ({ page }) => {
  await signInKnowledge(page);
  const snapshot = await (await page.request.get('/api/workspace-documents/knowledge')).json();
  const data = {
    knowledgeFolders: [],
    knowledgeNotes: ['Alpha', 'Beta'].map((title, i) => ({
      id: 'kb-' + i,
      title,
      formatted_markdown: 'Content ' + title,
      folderId: null,
      updatedAt: new Date().toISOString(),
    })),
  };
  expect((await page.request.put('/api/workspace-documents/knowledge', { data: { revision: snapshot.data.revision, data } })).ok()).toBeTruthy();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/e2e-team/knowledge');
  await page.locator('#knowledge-search').fill('Alpha');
  await expect(page.locator('.knowledge-preview-open')).toHaveCount(1);
  await page.locator('.knowledge-preview-open').click();
  await page.locator('button[data-a="closeKnowledgeDrawer"]').click();
  await expect(page.locator('#knowledge-search')).toHaveValue('Alpha');
  await page.locator('[data-a="clearKnowledgeQuery"]').click();
  await expect(page.locator('.knowledge-preview-open')).toHaveCount(2);
  await page.reload();
  await expect(page.locator('#knowledge-search')).toHaveValue('');
  await expect(page.locator('.knowledge-preview-open')).toHaveCount(2);
});
