import { compactFileTitle } from '../ui/compact-title.js';
import { getSessionGeneration } from '../core/api.js';
import { isHtmlFile } from '../shared/file-preview-policy.js';
import { materialLocationLabel } from '../shared/material-location-label.js';
import { fileCollectionPanel } from '../ui/file-collection.js';
import { materialFavorite } from '../ui/material-favorite.js';
import { actionLabel } from '../ui/action-label.js';
import { filterCriteria, filterSummaryLabel } from '../ui/filter-criteria.js';
import { ago, esc } from '../core/utils.js';
import '../ui/file-translations.js';
import { ic } from '../core/icons.js';
import { D, S, canSee, mem, pColor, proj, task, visibleProjects } from '../core/store.js';
import { FT, av, empty, filePrev, fsize } from '../ui/helpers.js';
import { listWindow } from '../shared/list-window.js';
import { paginationHtml } from '../ui/pagination.js';
import { isRussian, t as tr } from '../core/i18n.js';
import { canEditProject } from '../shared/project-access.js';
import { activeFileFolder, fileFolderPath } from '../shared/file-organization.js';
import { createFileIndex, filterIndexedFiles, normalizeFileSearch } from '../shared/file-index.js';
import { searchTerms } from '../shared/search-query.js';
import { fileFolderBrowser, fileFolderSearchResults, visibleFileFolderKeys } from '../ui/file-folders.js';
import { fileSelectButton, fileSelectionBar, syncFileSelection, fileDownloadProgress } from '../ui/file-selection.js';
import { filePreferences, fileContext as selectFileContext, restoreFileContextPage, rememberFileContextPage } from '../core/file-preferences.js';
import { filePresetsHtml } from '../ui/file-presets.js';
import { fileTransferPanel } from '../ui/file-transfer.js';
import { fileExportsPanel } from '../ui/file-exports.js';
import { currentFileReveal } from '../features/files.js';
import '../features/file-selection.js';
import { demandFilePage } from '../features/file-catalog-demand.js';
import { filePagePending } from '../ui/file-page-state.js';
import { catalogFilterFooter, collectionHeader, collectionToolbar } from '../ui/collection-layout.js';
import { disclosureAttributes } from '../ui/disclosure.js';
import { uploadsHtml } from '../ui/file-uploads.js';

function fileMeta(file) {
  return isHtmlFile(file) ? FT.html : FT[file.type] || FT.other;
}
function fileMatchHint(file) {
  const terms = searchTerms(normalizeFileSearch(S.ui.fileQ || ''));
  if (!terms.length) return '';
  return `<small class="file-match-hint">${tr(terms.every(term => normalizeFileSearch(file.name).includes(term)) ? 'Name match' : 'Metadata match')}</small>`;
}

function projectChip(file) {
  const project = proj(file.project);
  return project
    ? `<button class="workspace-file-project trunc" data-a="go" data-r="project" data-id="${project.id}" data-tab="files" title="${esc(project.name)}"><span style="--c:${pColor(project)}"></span>${esc(project.name)}</button>`
    : '';
}

function folderChip(file) {
  const folder = activeFileFolder(proj(file.project), file.folderId);
  if (!folder) return '';
  const path = fileFolderPath(proj(file.project), folder.id)
    .map(item => item.name)
    .join(' / ');
  return `<button class="workspace-file-folder trunc" data-a="openFileFolder" data-project="${esc(file.project)}" data-folder="${esc(folder.id)}" title="${esc(path)}">${ic('folder', 12)}<span class="trunc" translate="no">${esc(folder.name)}</span></button>`;
}

function fileContext(file) {
  const project = proj(file.project);
  return [project?.name, ...fileFolderPath(project, file.folderId).map(folder => folder.name)].filter(Boolean).join(' / ');
}

function textFileLocation(file, linkedTask) {
  if (!S.ui.fileQ && S.ui.fileProject === file.project && (S.ui.fileFolder || '') === (file.folderId || '') && !linkedTask) return '';

  const project = proj(file.project);
  const path = [project?.name, ...fileFolderPath(project, file.folderId).map(folder => folder.name)].filter(Boolean).join(' / ');
  return `<details class="ui-menu workspace-file-location" ${disclosureAttributes(`file-location:${file.id}`)}><summary title="${esc(path)}">${ic('folder', 13)}<span class="trunc" translate="no">${esc(materialLocationLabel(path) || tr('No folder'))}</span><span class="sr"> · ${esc(tr('Show full path'))}</span>${ic('chevron-down', 12)}</summary><div><p translate="no">${esc(path)}</p>${projectChip(file)}${folderChip(file)}${linkedTask ? `<button class="btn btn-ghost" data-a="openTask" data-id="${esc(linkedTask.id)}">${ic('link', 13)}${esc(linkedTask.key)}</button>` : ''}</div></details>`;
}

function fileCard(file) {
  const author = mem(file.by);
  const linkedTask = file.task ? task(file.task) : null;
  const extension = String(file.name || '')
    .split('.')
    .pop()
    .toLowerCase();
  const textual =
    isHtmlFile(file) ||
    [
      'txt',
      'md',
      'markdown',
      'json',
      'csv',
      'log',
      'zip',
      'rar',
      '7z',
      'tar',
      'gz',
      'bz2',
      'xz',
      'doc',
      'docx',
      'xls',
      'xlsx',
      'ppt',
      'pptx',
      'rtf',
      'odt',
      'ods',
    ].includes(extension);
  const preview = textual
    ? `<span class="workspace-file-text-type" aria-hidden="true">${ic(fileMeta(file).i, 23)}<small translate="no">${esc(isHtmlFile(file) ? 'HTML' : extension === 'markdown' ? 'MD' : extension.toUpperCase())}</small></span>`
    : filePrev(file);
  return `<article aria-labelledby="file-card-title-${esc(file.id)}" class="fcard workspace-file-card${currentFileReveal() === file.id ? ' is-revealed' : ''}${textual ? ' textual' : ''}" data-ctx="file" data-id="${file.id}">
    ${fileSelectButton(file)}
    <button class="workspace-file-open" aria-label="${esc(tr('Open') + ' ' + file.name + ' · ' + fsize(file.bytes, file.size) + ' · ' + (author?.name || tr('Unknown member')))}" data-a="previewFile" data-id="${file.id}"><span class="sr">${tr('Open')} </span>
      ${preview}
      <span class="fi"><span id="file-card-title-${esc(file.id)}" aria-label="${esc(file.name)}" class="fn trunc" translate="no" title="${esc(file.name)}">${compactFileTitle(file.name, textual)}</span><span class="fm trunc"><span translate="no">${esc(fsize(file.bytes, file.size))}</span> · ${ago(file.at)} · <span ${author ? 'translate="no"' : ''}>${esc(author?.name || 'Unknown member')}</span></span>${fileMatchHint(file)}</span>
    </button>
    <div class="workspace-file-card-foot"><div class="workspace-file-card-context">${textFileLocation(file, linkedTask)}</div><span class="sp"></span>${materialFavorite('file', file)}<button class="ibtn ibtn-xs" data-a="ctxBtn" data-ctx="file" data-id="${file.id}" aria-label="${actionLabel('File options', file.name, fileContext(file))}" title="${actionLabel('File options', file.name, fileContext(file))}">${ic('ellipsis', 13)}</button></div>
  </article>`;
}

function fileTable(files, projectId) {
  const scope = JSON.stringify([getSessionGeneration(), S.ui.currentUser?.id, D().ws.id || D().ws.url, projectId, isRussian()]);
  return `<div class="panel workspace-file-table-wrap"><table class="perm-t workspace-file-table"><thead><tr><th>Name</th><th>Project</th><th>Type</th><th>Size</th><th>Uploaded by</th><th>Date</th><th></th></tr></thead><tbody data-file-list="${esc(scope)}">${files
    .map(file => {
      const meta = fileMeta(file);
      const author = mem(file.by);
      return `<tr data-ctx="file" data-id="${file.id}" class="${currentFileReveal() === file.id ? 'is-revealed' : ''}"><td data-label="${tr('Name')}"><div class="workspace-file-title">${fileSelectButton(file)}<div class="min0 grow"><button class="workspace-file-name" data-a="previewFile" data-id="${file.id}" title="${esc(file.name)}"><span class="ftype" style="--c:${meta.c}">${ic(meta.i, 14)}</span><span class="trunc" translate="no">${compactFileTitle(file.name)}</span></button>${file.folderId ? textFileLocation(file, null) : ''}${fileMatchHint(file)}</div></div><details class="file-row-details" ${disclosureAttributes(`file-row:${file.id}`)}><summary>${esc(tr(meta.n))} · ${esc(fsize(file.bytes, file.size))}<span class="sr"> · ${tr('Details')}</span></summary><dl><dt>${tr('Name')}</dt><dd class="file-full-name" translate="no">${esc(file.name)}</dd><dt translate="no">${isRussian() ? 'Путь' : 'Path'}</dt><dd class="file-full-path" translate="no">${esc(fileContext(file) || tr('No folder'))}</dd><dt>${tr('Size')}</dt><dd translate="no">${esc(fsize(file.bytes, file.size))}</dd><dt>${tr('Uploaded by')}</dt><dd>${esc(author?.name || tr('Unknown member'))}</dd><dt>${tr('Date')}</dt><dd translate="no">${file.at && Number.isFinite(new Date(file.at).valueOf()) ? esc(new Date(file.at).toLocaleString(isRussian() ? 'ru-RU' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })) : '—'}</dd></dl><button class="btn btn-ghost" data-a="openFromFileDetails" data-id="${esc(file.id)}" aria-label="${esc(tr('Open') + ' · ' + file.name + ' · ' + fileContext(file))}" translate="no">${isRussian() ? 'Открыть файл' : 'Open file'}</button></details></td><td data-label="${tr('Project')}">${projectChip(file) || '—'}</td><td data-label="${tr('Type')}" class="muted">${esc(tr(meta.n))}</td><td data-label="${tr('Size')}" class="num muted">${esc(fsize(file.bytes, file.size))}</td><td data-label="${tr('Uploaded by')}"><span class="row workspace-file-author">${av(file.by, 'sm', false)}<span class="trunc" ${author ? 'translate="no"' : ''}>${esc(author?.name || 'Unknown member')}</span></span></td><td data-label="${tr('Date')}" class="muted">${ago(file.at)}</td><td class="workspace-file-actions"><button class="ibtn ibtn-sm" data-a="ctxBtn" data-ctx="file" data-id="${file.id}" aria-label="${actionLabel('File options', file.name, fileContext(file))}" title="${actionLabel('File options', file.name, fileContext(file))}">${ic('ellipsis', 14)}</button></td></tr>`;
    })
    .join('')}</tbody></table></div>`;
}

export function pageFiles(projectId = null) {
  void import('../core/file-upload-queue.js').then(module => module.restoreUploadQueue()).catch(() => {});
  filePreferences();
  selectFileContext(projectId);
  const projects = visibleProjects().filter(project => canSee(project) && (!projectId || project.id === projectId));
  const projectIds = new Set(projects.map(project => project.id));
  const writable = projects.filter(project => canEditProject(project, D().me, S.ui.currentUser?.role));
  const writableIds = new Set(writable.map(project => project.id));
  const index = createFileIndex(D(), projects, Object.fromEntries(Object.entries(FT).map(([key, meta]) => [key, `${meta.n} ${tr(meta.n)}`])));
  const allFiles = index.files;
  const query = String(S.ui.fileQ || '')
    .trim()
    .toLowerCase();
  const typeFilter = Object.hasOwn(FT, S.ui.fileType) ? S.ui.fileType : 'all';
  S.ui.fileType = typeFilter;
  const requestedFolder = S.ui.fileFolder,
    requestedProject = S.ui.fileProject;
  const projectFilter = projectId || (projectIds.has(S.ui.fileProject) ? S.ui.fileProject : 'all');
  S.ui.fileProject = projectFilter;
  const currentFolder = activeFileFolder(proj(projectFilter), S.ui.fileFolder);
  if (!currentFolder) S.ui.fileFolder = null;
  syncFileSelection(allFiles, projectId);
  const sort = S.ui.fileSort || 'date';
  const preference = S.ui.fileView || 'auto';
  const uploadProject =
    currentFolder || projectFilter !== 'all'
      ? writableIds.has(projectFilter)
        ? projectFilter
        : ''
      : writableIds.has(S.ui.fileUploadProject)
        ? S.ui.fileUploadProject
        : writable[0]?.id || '';
  S.ui.fileUploadProject = uploadProject;

  let files = filterIndexedFiles(index, { project: projectFilter, folder: currentFolder?.id, recursive: S.ui.fileRecursive, type: typeFilter, query, sort });

  const pageSize = S.ui.filePageSize || 100;
  const pageKey = `files:${projectId || 'workspace'}:${projectFilter}:${currentFolder?.id || ''}:${Boolean(S.ui.fileRecursive)}:${typeFilter}:${sort}:${query}:${pageSize}`;
  restoreFileContextPage(pageKey, (projectId || requestedProject === projectFilter) && (!requestedFolder || !!currentFolder));
  const remote = demandFilePage(
    {
      context: projectId || 'all',
      project: projectFilter,
      folder: currentFolder?.id || '',
      recursive: Boolean(S.ui.fileRecursive),
      type: typeFilter,
      query,
      sort,
      limit: pageSize,
      offset: (S.ui.listPages?.[pageKey] || 0) * pageSize,
      countFolders: query ? [] : visibleFileFolderKeys(projectFilter, currentFolder, index),
    },
    pageKey,
  );
  if (remote?.knownIds) files = files.filter(file => remote.knownIds.has(file.id)).slice(0, pageSize);
  else if (remote) files = (remote.files || []).map(file => index.files.find(item => item.id === file.id)).filter(Boolean);
  const provisional = !!(remote?.knownIds && files.length);
  const window = remote
    ? { items: files, page: remote.page || 0, pages: remote.pages || 1, total: remote.total || 0 }
    : listWindow(files, S.ui.listPages?.[pageKey], pageSize);
  const revealId = currentFileReveal();
  const revealed =
    revealId && allFiles.find(file => file.id === revealId && file.project === projectFilter && (file.folderId || null) === (currentFolder?.id || null));
  const imageCatalog = typeFilter === 'img' || (window.total === window.items.length && window.total > 0 && window.items.every(file => file.type === 'img'));
  const view = preference === 'auto' ? (imageCatalog ? 'grid' : 'list') : preference;
  rememberFileContextPage(pageKey, window.page, !remote || (!remote.loading && !remote.error));
  const allTotal = remote?.allTotal ?? (remote?.loading ? '—' : allFiles.length);
  const totalBytes = remote?.totalBytes ?? (remote?.loading ? null : index.totalBytes);
  const totalSize = totalBytes === null ? '—' : fsize(totalBytes);
  const projectCount = remote?.projectCount ?? (remote?.loading ? '—' : index.projectsWithFiles.size);
  if (remote) index.count = (project, folder) => remote.folderCounts?.find(row => row[0] === project && row[1] === folder)?.[2] ?? '—';
  const criteria = [
    ...(!projectId && projectFilter !== 'all' ? [{ key: 'project', label: 'Project', value: proj(projectFilter)?.name || projectFilter }] : []),
    ...(typeFilter !== 'all' ? [{ key: 'type', label: 'Type', value: tr(FT[typeFilter]?.n || 'Other files') }] : []),
    ...(sort !== 'date' ? [{ key: 'sort', label: 'Sort', value: tr({ name: 'Name', size: 'Size', project: 'Project' }[sort] || 'Newest') }] : []),
  ];
  const readOnly = !uploadProject;
  const canShareText = ['admin', 'editor'].includes(S.ui.currentUser?.role);
  const filtered = Boolean(query || typeFilter !== 'all' || projectFilter !== 'all');
  const searched = Boolean(query || typeFilter !== 'all');
  const emptySearch = searched && !remote?.loading && window.total === 0;
  const folderMatches = query && fileFolderSearchResults(projectFilter, currentFolder, index, query, S.ui.fileRecursive);
  const maxSize = fsize(S.ui.filePolicy?.maxFileSizeBytes || 4 * 1024 * 1024);
  const exportPanel = fileExportsPanel();
  const activeExports =
    S.ui.fileSelection?.length ||
    S.ui.fileExportCreating ||
    S.ui.fileExportRunning ||
    S.ui.fileExportError ||
    S.ui.fileExports?.some(job => ['pending', 'processing', 'failed'].includes(job.phase));

  const scopeLabel =
    query || typeFilter !== 'all' ? 'Search results' : currentFolder ? 'In this folder' : projectFilter !== 'all' ? 'In this project' : 'Total files';
  const scopeSummary = `<span>${tr(scopeLabel)}: ${remote?.loading ? '—' : window.total}</span>${currentFolder || projectFilter !== 'all' || searched ? `<span> · ${tr(projectId ? 'Project total' : 'Workspace total')}: ${allTotal}</span>` : ''}`;
  const uploadPath = [proj(uploadProject)?.name, ...fileFolderPath(proj(uploadProject), currentFolder?.id).map(folder => folder.name)]
    .filter(Boolean)
    .join(' / ');
  const uploadTarget = id =>
    writable.length === 1
      ? `<span class="files-fixed-project" id="${id}" data-project="${esc(uploadProject)}" title="${esc(uploadPath)}"><span>Upload to:</span> <strong translate="no">${esc(uploadPath)}</strong></span>`
      : `<label class="files-upload-target" for="${id}"><span>Upload to:</span><select class="select" ${currentFolder || projectFilter !== 'all' ? 'disabled' : ''} id="${id}" data-in="fileUploadProject" aria-label="Upload to project" title="${esc(uploadPath)}">${writable.map(project => `<option value="${esc(project.id)}" ${uploadProject === project.id ? 'selected' : ''} translate="no">${esc(project.id === uploadProject ? uploadPath : project.name)}</option>`).join('')}</select></label>`;
  const actionsScope = esc(JSON.stringify([getSessionGeneration(), D().ws.id || D().ws.url, projectId || '', isRussian()]));
  const statistics = projectId
    ? ''
    : `<details class="files-statistics" ${disclosureAttributes('files:statistics')}><summary class="btn btn-ghost btn-sm">${ic('chart-no-axes-column', 15)}File statistics</summary><section class="files-summary" aria-label="File statistics">
      <div><span class="files-summary-icon">${ic('files', 16)}</span><span><small>Total files</small><b>${allTotal}</b></span></div>
      <div><span class="files-summary-icon">${ic('hard-drive', 16)}</span><span><small>Storage used</small><b>${totalSize}</b></span></div>
      <div><span class="files-summary-icon">${ic('folder-kanban', 16)}</span><span><small>Projects with files</small><b>${projectCount}</b></span></div>
    </section></details>`;
  const details = `<details class="files-details ui-menu" ${S.ui.fileDetailsOpen ? 'open' : ''}><summary class="ibtn" data-file-actions-trigger="${actionsScope}" aria-label="File actions" title="File actions">${ic('ellipsis', 16)}<span class="files-actions-label">Actions</span></summary><div class="files-details-panel" data-keep="file-actions:${actionsScope}"><h2 class="files-actions-title">File actions</h2>${statistics}<button class="btn btn-ghost btn-sm" data-a="openMediaBackups" translate="no">${isRussian() ? 'Независимые копии файлов' : 'Independent file copies'}</button><section class="files-presets" aria-label="Saved file filters">${filePresetsHtml()}<span class="sp"></span>${currentFolder ? `<button class="btn btn-ghost btn-sm" data-a="toggleFileRecursive" aria-pressed="${Boolean(S.ui.fileRecursive)}">${ic('folders', 15)}Include subfolders</button><span class="hint">${S.ui.fileRecursive ? 'Showing this folder tree.' : 'Showing direct files only.'}</span>` : ''}</section>${activeExports ? '' : exportPanel}</div></details>`;
  const uploadMenu = `<details class="files-upload-menu ui-menu" ${disclosureAttributes('files:upload:' + (projectId || 'workspace'))}><summary id="file-upload-trigger" class="btn btn-primary" data-file-actions-trigger="${actionsScope}:upload">${ic('upload', 14)}<span>Upload</span>${ic('chevron-down', 13)}</summary><div>
    <div class="files-upload-menu-target">${projectId ? `<p><span>Upload to:</span> <strong translate="no">${esc(uploadPath)}</strong></p>` : uploadTarget('files-upload-project-compact')}</div>
    <button class="btn btn-ghost" data-a="chooseStoredFiles" data-picker="workspace-files-upload" aria-describedby="file-upload-limits">${ic('file-up', 16)}Upload files</button>
    ${/SmenaAndroid/.test(globalThis.navigator?.userAgent) && !globalThis.SmenaTree ? '<p class="hint">' + (isRussian() ? 'Для загрузки папок обновите приложение.' : 'Update the app to upload folders.') + '</p>' : `<button class="btn btn-ghost" data-a="chooseStoredFiles" data-picker="workspace-folder-upload" aria-describedby="file-upload-limits">${ic('folder-up', 16)}Upload folder</button>`}
    <p id="file-upload-limits" class="hint"><span>Upload limits</span>: ${maxSize} <span>per file</span>. <span>Up to 500 files in the queue.</span>${S.ui.filePolicy?.directUploadEnabled ? ' <span>Large files upload directly to Google Drive in chunks.</span>' : ''}</p>
  </div></details>
  <input id="workspace-files-upload" type="file" multiple hidden data-in="uploadFiles" data-project="${esc(uploadProject)}" data-folder="${esc(currentFolder?.id || '')}">
  <input id="workspace-folder-upload" type="file" multiple ${globalThis.SmenaTree ? 'accept="application/x-smena-tree"' : 'webkitdirectory'} hidden data-in="uploadFiles" data-project="${esc(uploadProject)}" data-folder="${esc(currentFolder?.id || '')}">`;
  return `<div class="files-page layout-catalog ${projectId ? 'project-files-page' : ''}" data-preview-page-key="${esc(pageKey)}" data-preview-page="${window.page}" data-preview-pages="${window.pages}" ${uploadProject ? `data-dropzone="${esc(uploadProject)}" data-folder="${esc(currentFolder?.id || '')}"` : ''}>
    ${collectionHeader(
      `${projectId ? `<div class="files-context-summary"><h2 class="sr">Files</h2><span><span class="files-scope-label">${tr(scopeLabel)}</span><span class="files-short-label">Files</span>: ${remote?.loading ? '—' : window.total}</span><span class="files-project-total muted">${totalSize}</span></div>` : `<div><h1>Files</h1><p>${scopeSummary} · ${totalSize}</p></div>`}
      ${readOnly || !projects.length ? '' : `<div class="files-upload-actions">${projectId ? '' : uploadTarget('files-upload-project')}${uploadMenu}</div>`}
      ${details}
    `,
      'files-page-head',
    )}




    ${globalThis.smenaIncoming && globalThis.SmenaShare ? `<section class="panel panel-b" translate="no"><p>${globalThis.smenaIncoming === 'text' && canShareText ? (isRussian() ? 'Выберите, как сохранить материал.' : 'Choose how to save this item.') : readOnly ? (isRussian() ? 'Для загрузки нужен доступный проект.' : 'Uploading requires a writable project.') : isRussian() ? 'Получено через Android. Проверьте проект и папку перед загрузкой.' : 'Shared from Android. Review the project and folder before uploading.'}</p><p data-share-destination style="overflow-wrap:anywhere">${esc(D().ws.name)}${readOnly ? '' : ' / ' + esc(uploadPath)}</p><div class="row wrap">${globalThis.smenaIncoming === 'text' && canShareText ? `${globalThis.smenaShareKind === 'link' ? `<button class="btn btn-secondary" data-a="chooseStoredFiles" data-picker="android-share" data-share="bookmark">${isRussian() ? 'В закладки' : 'Save as bookmark'}</button>` : ''}<button class="btn btn-secondary" data-a="chooseStoredFiles" data-picker="android-share" data-share="note">${isRussian() ? 'В заметки' : 'Import as note'}</button>` : globalThis.smenaShareKind === 'caption' ? `<p class="hint">${isRussian() ? 'Подпись будет добавлена как caption.txt' : 'Caption included as caption.txt'}</p>` : ''}${readOnly ? '' : `<button class="btn btn-primary" data-a="chooseStoredFiles" data-picker="android-share" data-share="review">${isRussian() ? 'Проверить файлы' : 'Review files'}</button>`}<button class="btn btn-secondary" data-a="chooseStoredFiles" data-picker="android-share" data-share="discard">${isRussian() ? 'Отмена' : 'Cancel'}</button></div><input id="android-share" hidden type="file" multiple accept="application/x-smena-share" data-in="uploadFiles" data-project="${esc(uploadProject)}" data-folder="${esc(currentFolder?.id || '')}"></section>` : ''}
    ${revealed ? `<div class="file-reveal" translate="no"><button class="btn btn-ghost" data-a="returnFromFileReveal">${ic('arrow-left', 14)}${isRussian() ? 'К исходному списку' : 'Back to results'}</button><span class="trunc" title="${esc(fileContext(revealed))}">${esc(fileContext(revealed))}</span>${window.items.some(item => item.id === revealed.id) ? '' : `<button class="btn btn-secondary trunc" data-a="previewFile" data-id="${esc(revealed.id)}">${esc(revealed.name)}</button>`}</div>` : ''}
    ${fileCollectionPanel()}
    ${uploadsHtml()}
    ${collectionToolbar(
      `
      <div class="inwrap workspace-file-search">${ic('search', 14)}<input class="input" id="workspace-file-q" data-in="fileQ" placeholder="Search files" value="${esc(S.ui.fileQ || '')}" aria-label="Search files">${query ? `<button class="ibtn workspace-file-search-clear" data-a="clearFileQuery" aria-label="Clear search" title="Clear search">${ic('x', 14)}</button>` : ''}</div>
      <details class="ui-menu files-search-help"><summary class="ibtn" aria-label="File search tips" title="File search tips">${ic('info', 14)}</summary><div><p>Use quotes for an exact phrase, for example "Report 2".</p><p>Words must all match. Search includes names, folders, projects and people.</p></div></details>
      <details class="files-filter-options ${(document.querySelector('.main')?.clientWidth || innerWidth) <= 850 ? 'ui-menu is-mobile' : 'is-desktop'}" ${(document.querySelector('.main')?.clientWidth || innerWidth) > 850 || S.ui.fileFiltersOpen ? 'open' : ''}><summary id="files-filter-toggle" class="btn btn-secondary" aria-controls="files-filter-fields" aria-label="${filterSummaryLabel('File filters', criteria.length)}" title="${filterSummaryLabel('File filters', criteria.length)}">${ic('filter', 14)}<span class="hide-m">Filters</span>${criteria.length ? `<span class="cnt">${criteria.length}</span>` : ''}</summary><div id="files-filter-fields">
      ${projectId ? '' : `<label class="file-filter-caption" for="workspace-file-project" translate="no">${isRussian() ? 'Проект' : 'Project'}</label><select class="select" id="workspace-file-project" data-in="fileProject"><option value="all">All projects</option>${projects.map(project => `<option value="${project.id}" ${projectFilter === project.id ? 'selected' : ''} translate="no">${esc(project.name)}</option>`).join('')}</select>`}
      <label class="file-filter-caption" for="workspace-file-type" translate="no">${isRussian() ? 'Тип' : 'Type'}</label><select class="select" id="workspace-file-type" data-in="fileType"><option value="all">All types</option>${Object.entries(
        FT,
      )
        .filter(([key]) => key !== 'other')
        .map(([key, meta]) => `<option value="${key}" ${typeFilter === key ? 'selected' : ''}>${meta.n}</option>`)
        .join('')}<option value="other" ${typeFilter === 'other' ? 'selected' : ''}>Other files</option></select>
      <label class="file-filter-caption" for="workspace-file-sort" translate="no">${isRussian() ? 'Сортировка' : 'Sort'}</label><select class="select" id="workspace-file-sort" data-in="fileSort">${[
        ['date', 'Newest'],
        ['name', 'Name'],
        ['size', 'Size'],
        ['project', 'Project'],
      ]
        .map(([value, label]) => `<option value="${value}" ${sort === value ? 'selected' : ''}>${label}</option>`)
        .join('')}</select>
      <span class="file-view-caption hint">${isRussian() ? 'Вид' : 'View'}</span><div class="seg files-view-switch" role="group" aria-label="File view">${[
        ['auto', 'sparkles', isRussian() ? 'Автоматически' : 'Automatic view'],
        ['grid', 'layout-grid', 'Grid view'],
        ['list', 'list', 'List view'],
      ]
        .map(
          ([value, icon, label]) =>
            `<button class="${preference === value ? 'on' : ''}" data-a="set" data-k="fileView" data-v="${value}" aria-label="${esc(tr(label))}" aria-pressed="${preference === value}">${ic(icon, 13)}<span translate="no">${(isRussian() ? { auto: 'Авто', grid: 'Плитка', list: 'Список' } : { auto: 'Auto', grid: 'Grid', list: 'List' })[value]}</span></button>`,
        )
        .join('')}</div>${catalogFilterFooter('resetFilePanelFilters', criteria.length)}</div></details>
    `,
      'File filters',
      'files-toolbar workspace-files-toolbar',
    )}

    ${filterCriteria(criteria, 'clearFileCriterion')}
    ${folderMatches ? `<button class="btn btn-secondary btn-sm file-folder-results-jump" data-a="focusFileFolderResults" aria-controls="file-folder-search-results" translate="no">${ic('folder', 16)}${isRussian() ? 'Папки' : 'Folders'} · ${folderMatches.count}</button>` : ''}
    ${filtered && (!projectId || query || typeFilter !== 'all' || currentFolder) ? `<div class="files-filter-summary"><span role="status" aria-live="polite">${remote?.loading ? 'Loading files…' : `<span>Files found</span>: <b>${window.total}</b> / ${allTotal}`}</span>${currentFolder ? '<button class="btn btn-ghost btn-sm" data-a="searchAllFiles">Search all folders</button>' : ''}${!query || criteria.length || currentFolder ? `<button class="btn btn-ghost btn-sm" data-a="clearFileFilters">${ic('x', 13)}<span>Clear filters</span></button>` : ''}${query && !S.ui.fileSelecting && window.items.length ? `<div class="files-search-selection"><button class="btn btn-ghost btn-sm" data-a="startFileSelection" aria-label="${tr('Select files')}">${ic('list-checks', 16)}<span>${tr('Select files')}</span></button></div>` : ''}</div>` : ''}

    ${
      readOnly || !projects.length
        ? ''
        : `<label class="dropzone workspace-files-dropzone" data-dropzone="${uploadProject}" data-folder="${currentFolder?.id || ''}">${ic('upload-cloud', 18)}<span>Drop files here or <span class="link">browse</span> — up to ${maxSize} each</span><input type="file" multiple hidden data-in="uploadFiles" data-project="${uploadProject}" data-folder="${currentFolder?.id || ''}"></label>`
    }
    ${query || emptySearch ? '' : fileFolderBrowser(projects, projectFilter, currentFolder, files.length > 0, index, !!(remote?.countsLoading || remote?.loading) && !remote.error, !S.ui.fileSelecting && window.items.length > 0)}
    ${remote?.countsError ? `<p class="hint" role="alert">${tr('File counts are unavailable.')} <button class="btn btn-ghost btn-sm" data-a="retryFileCatalog">${tr('Try again')}</button></p>` : ''}
    <section class="files-operations" aria-label="File operations">
    ${fileDownloadProgress()}
    ${fileTransferPanel()}
    ${activeExports ? exportPanel : ''}</section>
    ${provisional ? '' : fileSelectionBar(window.items, files, remote)}
    ${
      remote?.loading && !remote.refreshing && !provisional
        ? filePagePending(remote, view, !filtered)
        : files.length
          ? view === 'grid'
            ? `<div class="fgrid workspace-file-grid">${window.items.map(fileCard).join('')}</div>`
            : fileTable(window.items, projectId)
          : empty(
              searched ? 'search-x' : projects.length ? 'folder-open' : 'folder-plus',
              searched
                ? query && typeFilter === 'pdf'
                  ? isRussian()
                    ? `По запросу «${S.ui.fileQ.trim()}» среди PDF ничего нет`
                    : `No PDF files match “${S.ui.fileQ.trim()}”`
                  : 'No files match these filters'
                : currentFolder
                  ? 'This folder is empty'
                  : projectFilter !== 'all' && projects.length
                    ? 'This project has no files yet'
                    : projects.length
                      ? 'No files yet'
                      : projectId
                        ? 'Access to these files is unavailable.'
                        : 'Create a project first',
              searched
                ? [
                    query && typeFilter !== 'pdf' ? '«' + S.ui.fileQ.trim() + '»' : '',
                    typeFilter !== 'all' && !(query && typeFilter === 'pdf') ? tr(FT[typeFilter]?.n || 'Other files') : '',
                    proj(projectFilter)?.name,
                    currentFolder?.name,
                    projectFilter === 'all' ? (isRussian() ? 'Все проекты' : 'All projects') : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : projects.length
                  ? readOnly
                    ? 'Editors can upload the first shared file.'
                    : currentFolder
                      ? 'Upload files or choose existing ones.'
                      : 'Upload the first document, design, or team asset.'
                  : 'Files are organized by project, so create one before uploading.',
              searched && typeFilter !== 'all'
                ? `<button class="btn btn-secondary" data-a="clearFileCriterion" data-field="type" translate="no">${isRussian() ? 'Искать во всех типах' : 'Search all file types'}</button>`
                : !searched && !projectId && S.ui.currentUser?.role !== 'viewer' && !projects.length
                  ? `<button class="btn btn-primary" data-a="newProject">${ic('plus', 14)}Create project</button>`
                  : currentFolder && !readOnly && !searched
                    ? `<button class="btn btn-primary" data-a="chooseStoredFiles" data-picker="workspace-files-upload">${ic('upload', 14)}${tr('Upload here')}</button><button class="btn btn-secondary" data-a="collectExistingFolderFiles">${tr('Choose existing files')}</button>`
                    : '',
              currentFolder && !searched ? 'files-empty-folder' : '',
              1,
            )
    }
    ${window.total > 25 && !provisional ? `<div class="files-pagination"><label class="files-page-size"><span>Files per page</span><select class="select" id="files-page-size" data-in="filePageSize" aria-label="Files per page">${[25, 50, 100].map(size => `<option value="${size}" ${size === pageSize ? 'selected' : ''}>${size}</option>`).join('')}</select></label>${paginationHtml(window, pageKey)}${window.pages > 1 ? `<label class="files-page-size"><span>Go to page</span><input class="input files-page-input" id="files-page-jump" aria-label="Go to file page" type="number" min="1" max="${window.pages}" value="${window.page + 1}" data-key-enter="filePageJump" data-key="${esc(pageKey)}"></label>` : ''}</div>` : ''}
    ${folderMatches?.content || ''}
    ${remote?.refreshing ? `<div class="catalog-context-status" role="status"><span>${tr(remote.error || 'Updating files. The last loaded page remains visible.')}</span>${remote.error ? '<button class="btn btn-secondary btn-sm" data-a="retryFileCatalog">Try again</button>' : ''}</div>` : ''}
  </div>`;
}
