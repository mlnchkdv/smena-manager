import { A, IN, KEY } from '../actions/actions.js';
import { fileCollectionTarget } from '../shared/file-collection.js';
import { D, S, proj, visibleProjects } from '../core/store.js';
import { uid } from '../core/utils.js';
import { render } from '../shell/render.js';
import { openModal, closeModal, fileModalRenderers } from '../overlays/modals.js';
import { fileFolderForm, fileMoveForm } from '../ui/file-organization-modals.js';
import { streamSelectedFiles, startPreparedFileStream, cancelFileStream } from '../core/file-stream-download.js';
import { mutate, toast } from '../ui/toast.js';
import { canEditProject } from '../shared/project-access.js';
import { canEditFile } from '../shared/file-access.js';
import { captureFileLocation, restoreFileLocation, saveFilePreferences, saveFileFilterPresets, fileFolderView } from '../core/file-preferences.js';
import { writeLayoutPreference } from '../core/view-layout-preferences.js';
import { filePresetFilters, reorderFilePreset } from '../shared/file-presets.js';
import { confirmDestination, getSessionGeneration } from '../core/api.js';
import { activeFileFolder, archiveFileFolder, moveFilesToFolder, moveFileFolder, restoreFileFolder, saveFileFolder } from '../shared/file-organization.js';
import { navigateCollection, collectionLocationAllowed } from '../core/collection-navigation.js';

Object.assign(fileModalRenderers, { fileFolderForm, fileMove: fileMoveForm });

const owner = () => ({ owner: S.ui.currentUser?.id, workspace: D().ws?.id || D().ws?.url });
A.browseFileFolders = async () => {
  const scope = S.ui.route === 'project' ? S.ui.params.id : null;
  const session = getSessionGeneration(),
    route = JSON.stringify([S.ui.route, S.ui.params]);
  const module = await import('./file-folder-browser.js');
  if (session === getSessionGeneration() && route === JSON.stringify([S.ui.route, S.ui.params])) module.openFileFolderBrowser(scope);
};
const modalFor = type => {
  const modal = S.ui.modals.at(-1);
  const current = owner();
  return modal?.type === type && modal.owner === current.owner && modal.workspace === current.workspace ? modal : null;
};
const change = run => {
  try {
    return mutate(run);
  } catch (error) {
    toast(error.message, { kind: 'err' });
    return false;
  }
};

document.addEventListener(
  'toggle',
  event => {
    if (event.target?.matches?.('.files-details') && event.target.isConnected) S.ui.fileDetailsOpen = event.target.open;
    if (event.target?.matches?.('.files-filter-options.is-mobile') && event.target.isConnected) S.ui.fileFiltersOpen = event.target.open;
  },
  true,
);
A.downloadSelectedFiles = async () => {
  const initial = owner(),
    generation = getSessionGeneration(),
    ids = [...(S.ui.fileSelection || [])];
  try {
    const module = await import('../core/file-download.js');
    const current = owner();
    if (initial.owner === current.owner && initial.workspace === current.workspace && generation === getSessionGeneration())
      await module.downloadSelectedFiles(ids);
  } catch {
    toast('Unable to create the ZIP.', { kind: 'err' });
  }
};
A.streamSelectedFiles = streamSelectedFiles;
A.startPreparedFileStream = startPreparedFileStream;
A.cancelFileStream = cancelFileStream;
A.retryFileStream = () => streamSelectedFiles(S.ui.fileNativeTransfer?.ids);
A.cancelFileZip = () => {
  const state = S.ui.fileDownload;
  if (['ready', 'expired'].includes(state?.phase)) {
    state.dispose();
    S.ui.fileDownload = null;
    render();
  } else state?.controller.abort();
};
A.toggleFileRecursive = () => {
  S.ui.fileRecursive = !S.ui.fileRecursive;
  render();
};
A.saveFileFilter = () => {
  const initial = owner();
  const filters = filePresetFilters(S.ui);
  openModal({
    type: 'prompt',
    title: 'Save file filters',
    label: 'Name',
    value: '',
    run: value => {
      const current = owner();
      if (current.owner !== initial.owner || current.workspace !== initial.workspace || !value.trim()) return;
      const presets = S.ui.fileFilterPresets || [];
      if (presets.length >= 12) return toast('Save up to 12 file filters. Remove an unused filter first.', { kind: 'info' });
      S.ui.fileFilterPresets = [...presets, { id: uid('fp'), name: value.trim().slice(0, 60), ...filters }];
      S.ui.fileSelectedPreset = S.ui.fileFilterPresets.at(-1).id;
      if (!saveFileFilterPresets()) toast('Device storage is unavailable. Filters will not survive reload.', { kind: 'err' });
      render();
    },
  });
};
IN.fileFilterPreset = el => {
  S.ui.fileSelectedPreset = el.value;
  const preset = S.ui.fileFilterPresets?.find(item => item.id === el.value);
  if (!preset) return render();
  const project = proj(preset.project);
  const locked = S.ui.route === 'project' ? S.ui.params.id : null;
  if (
    (locked && preset.project !== locked) ||
    (preset.project !== 'all' && !visibleProjects().some(item => item.id === preset.project)) ||
    (preset.folder && !activeFileFolder(project, preset.folder))
  ) {
    S.ui.fileSelectedPreset = '';
    toast('This saved filter is unavailable in the current project or folder.', { kind: 'info' });
    return render();
  }
  Object.assign(S.ui, {
    fileProject: preset.project,
    fileFolder: preset.folder,
    fileQ: preset.query,
    fileType: preset.type,
    fileSort: preset.sort,
    fileRecursive: preset.recursive,
    fileFolderOffset: 0,
    fileFolderQuery: '',
    fileFoldersArchived: false,
  });
  render();
};
A.removeFileFilter = () => {
  S.ui.fileFilterPresets = (S.ui.fileFilterPresets || []).filter(item => item.id !== S.ui.fileSelectedPreset);
  S.ui.fileSelectedPreset = '';
  if (!saveFileFilterPresets()) toast('Device storage is unavailable. Filters will not survive reload.', { kind: 'err' });
  render();
};
const persistFilters = () => {
  if (!saveFileFilterPresets()) toast('Device storage is unavailable. Filters will not survive reload.', { kind: 'err' });
  render();
};
A.updateFileFilter = () => {
  const preset = S.ui.fileFilterPresets?.find(item => item.id === S.ui.fileSelectedPreset);
  if (!preset) return;
  Object.assign(preset, filePresetFilters(S.ui));
  persistFilters();
};
A.renameFileFilter = () => {
  const preset = S.ui.fileFilterPresets?.find(item => item.id === S.ui.fileSelectedPreset),
    initial = owner();
  if (!preset) return;
  openModal({
    type: 'prompt',
    title: 'Rename filter',
    label: 'Name',
    value: preset.name,
    run: value => {
      const current = owner();
      if (current.owner !== initial.owner || current.workspace !== initial.workspace || !value.trim()) return;
      const saved = S.ui.fileFilterPresets?.find(item => item.id === preset.id);
      if (saved) saved.name = value.trim().slice(0, 60);
      persistFilters();
    },
  });
};
A.reorderFileFilter = el => {
  S.ui.fileFilterPresets = reorderFilePreset(S.ui.fileFilterPresets || [], S.ui.fileSelectedPreset, Number(el.dataset.direction));
  persistFilters();
};

// A reader opened from search may have advanced to a different file.
let reveal;
const revealScope = () => JSON.stringify([getSessionGeneration(), owner(), S.ui.route, S.ui.params.id]);
export function currentFileReveal() {
  if (
    reveal &&
    (reveal.scope !== revealScope() || reveal.project !== S.ui.fileProject || reveal.folder !== S.ui.fileFolder || S.ui.fileQ || S.ui.fileType !== 'all')
  )
    reveal = null;
  return reveal?.id;
}
A.showPreviewInFolder = () => {
  const modal = S.ui.modals.at(-1),
    ctx = modal?.previewContext;
  if (modal?.type !== 'filePreview' || !ctx?.pageKey || ctx.owner !== getSessionGeneration() || ctx.workspace !== S.ui.activeWorkspace) return;
  const file = D().files.find(f => f.id === modal.file.id);
  if (!file || !collectionLocationAllowed('files', { values: { fileProject: file.project, fileFolder: file.folderId } }))
    return toast('This file is unavailable or access changed.', { kind: 'err' });
  const scope = revealScope();
  const previous = currentFileReveal() ? reveal.previous : captureFileLocation();
  const open = () => {
    if (scope !== revealScope() || S.ui.modals.length || !document.querySelector('.files-page')) return;
    reveal = { id: file.id, project: file.project, folder: file.folderId || null, previous, scope };
    restoreFileLocation({
      fileProject: file.project,
      fileFolder: reveal.folder,
      fileQ: '',
      fileType: 'all',
      fileRecursive: false,
      fileFolderOffset: 0,
      fileFolderQuery: '',
      fileSelectedPreset: null,
    });
    S.ui.fileFoldersArchived = false;
    render();
    requestAnimationFrame(() => {
      if (currentFileReveal() !== file.id) return;
      const target =
        document.querySelector('.files-page [data-ctx="file"][data-id="' + CSS.escape(file.id) + '"] [data-a="previewFile"]') ||
        document.querySelector('.file-reveal button');
      target?.scrollIntoView({ block: 'center' });
      target?.focus({ preventScroll: true });
    });
  };
  if (history.state?.fromFileCatalog) {
    window.addEventListener('popstate', () => queueMicrotask(open), { once: true });
    closeModal(true);
  } else {
    closeModal();
    open();
  }
};
A.returnFromFileReveal = () => {
  if (!currentFileReveal()) return;
  const { previous } = reveal;
  reveal = null;
  if (!collectionLocationAllowed('files', { values: previous })) return render();
  restoreFileLocation(previous);
  render();
  document.querySelector('#workspace-file-q')?.focus({ preventScroll: true });
};
A.openFileFolder = el => {
  if (!collectionLocationAllowed('files', { values: { fileProject: el.dataset.project || 'all', fileFolder: el.dataset.folder || null } })) return;
  navigateCollection(
    'files',
    () => {
      S.ui.fileProject = el.dataset.project || 'all';
      S.ui.fileFolder = el.dataset.folder || null;
      S.ui.fileFoldersArchived = false;
      S.ui.fileFolderOffset = 0;
      S.ui.fileFolderQuery = '';
      S.ui.fileQ = '';
    },
    render,
  );
  document.querySelector('.files-folder-crumbs button')?.focus({ preventScroll: true });
};
A.toggleFileFolderArchive = () => {
  S.ui.fileFoldersCollapsed = false;
  S.ui.fileFoldersHasChoice = true;
  S.ui.fileFoldersArchived = !S.ui.fileFoldersArchived;
  S.ui.fileFolder = null;
  S.ui.fileFolderOffset = 0;
  S.ui.fileFolderQuery = '';
  render();
};
IN.filePageSize = el => {
  S.ui.filePageSize = [25, 50, 100].includes(Number(el.value)) ? Number(el.value) : 100;
  saveFilePreferences();
  render();
};
A.filePageJump = el => A.listPage({ dataset: { key: el.dataset.key, page: Math.max(0, Number(el.value) - 1) } });
A.fileFolderJump = el => A.fileFolderPage({ dataset: { offset: Math.max(0, Number(el.value) - 1) * Number(el.dataset.size) } });
KEY.filePageJump = A.filePageJump;
KEY.fileFolderJump = A.fileFolderJump;
KEY.saveFileFolder = () => A.saveFileFolder();
A.toggleFileFolderLayout = () => {
  if (innerWidth <= 640) {
    writeLayoutPreference('fileFoldersMobileCompact', !fileFolderView().compact);
    S.ui.fileFolderOffset = 0;
    render();
    return;
  }
  S.ui.fileFolderLayout = S.ui.fileFolderLayout === 'compact' ? 'tiles' : 'compact';
  S.ui.fileFolderOffset = 0;
  saveFilePreferences();
  render();
};
A.toggleFileFolders = () => {
  if (innerWidth <= 640) {
    writeLayoutPreference('fileFoldersMobileCollapsed', !fileFolderView().collapsed);
    render();
    return;
  }
  S.ui.fileFoldersCollapsed = !fileFolderView().collapsed;
  S.ui.fileFoldersHasChoice = true;
  saveFilePreferences();
  render();
};
IN.fileFolderQuery = el => {
  S.ui.fileFolderQuery = el.value;
  S.ui.fileFolderOffset = 0;
  render();
};
A.fileFolderPage = el => {
  S.ui.fileFolderOffset = Math.max(0, Number(el.dataset.offset) || 0);
  render();
  const first = document.querySelector('button.files-folder-open');
  first?.focus({ preventScroll: true });
  first?.scrollIntoView({ block: 'nearest' });
};
A.focusFileFolderResults = () => {
  const results = document.getElementById('file-folder-search-results');
  if (!results) return;
  results.open = true;
  const summary = results.querySelector('summary');
  summary?.scrollIntoView({ block: 'nearest' });
  summary?.focus({ preventScroll: true });
};
A.focusFileResults = () => {
  const file = document.querySelector('.workspace-file-open,.workspace-file-name');
  file?.focus({ preventScroll: true });
  file?.scrollIntoView({ block: 'start' });
};
// Size changes affect the bounded folder page too. Debounce orientation and
// browser resizing; never reset auth, selection, filters or stored preferences.
let folderResizeTimer;
let lastFileWidth = innerWidth,
  lastFileHeight = innerHeight;
window.addEventListener('resize', () => {
  const heightOnly = lastFileWidth === innerWidth;
  const grew = innerHeight > lastFileHeight;
  lastFileWidth = innerWidth;
  lastFileHeight = innerHeight;
  clearTimeout(folderResizeTimer);
  // A full render replaces the focused field and asks WebView to reopen the IME.
  const input = document.activeElement;
  if (heightOnly && /SmenaAndroid/.test(navigator.userAgent) && input?.matches('#workspace-file-q')) {
    if (grew) input.blur();
    return;
  }
  folderResizeTimer = setTimeout(() => {
    // Closing a preview renders the catalogue at the new size. Until then,
    // rebuilding the modal would discard the draft page number and its error.
    if (S.ui.modals.some(modal => modal.type === 'filePreview' && modal.preview?.kind === 'pdf')) return;
    if (!S.ui.auth && (S.ui.route === 'files' || (S.ui.route === 'project' && S.ui.params.tab === 'files'))) render();
  }, 150);
});
A.newFileFolder = () => {
  const project =
    proj(S.ui.fileProject) || proj(S.ui.fileUploadProject) || visibleProjects().find(project => canEditProject(project, D().me, S.ui.currentUser?.role));
  if (!canEditProject(project, D().me, S.ui.currentUser?.role)) return;
  openModal({ type: 'fileFolderForm', projectId: project.id, parentId: activeFileFolder(project, S.ui.fileFolder)?.id || null, name: '', ...owner() });
};
A.renameFileFolder = el => {
  const project = proj(el.dataset.project);
  const folder = activeFileFolder(project, el.dataset.folder);
  if (!folder || !canEditProject(project, D().me, S.ui.currentUser?.role)) return;
  openModal({ type: 'fileFolderForm', projectId: project.id, parentId: folder.parentId, id: folder.id, name: folder.name, ...owner() });
};
IN.fileFolderName = el => {
  const modal = modalFor('fileFolderForm');
  if (modal) modal.name = el.value;
};
IN.fileFolderProject = el => {
  const modal = modalFor('fileFolderForm');
  if (!modal || modal.id || modal.parentId) return;
  modal.projectId = el.value;
  render();
};
A.saveFileFolder = () => {
  const modal = modalFor('fileFolderForm');
  if (!modal) return;
  const id = modal.id || uid('ff');
  if (!change(() => saveFileFolder(D(), { projectId: modal.projectId, id, name: modal.name, parentId: modal.parentId }, S.ui.currentUser?.role))) return;
  closeModal();
  if (!modal.id) A.openFileFolder({ dataset: { project: modal.projectId, folder: id } });
};
A.archiveFileFolder = el => {
  if (change(() => archiveFileFolder(D(), el.dataset.project, el.dataset.folder, S.ui.currentUser?.role)))
    toast('Folder archived. Restore it from Archived folders.');
};
A.restoreFileFolder = el => {
  if (change(() => restoreFileFolder(D(), el.dataset.project, el.dataset.folder, S.ui.currentUser?.role))) A.openFileFolder(el);
};
A.moveFileToFolder = el => {
  S.ui.pop = null;
  const ids = el.dataset.id ? [el.dataset.id] : S.ui.fileSelection || [];
  const files = D().files.filter(file => ids.includes(file.id));
  if (!files.length || files.length !== ids.length || files.some(file => !canEditFile(file, D(), S.ui.currentUser?.role))) return render();
  if (new Set(files.map(file => file.project)).size !== 1) return toast('Choose files from one project to move them.', { kind: 'info' });
  openModal({ type: 'fileMove', projectId: files[0].project, ids, folderId: files[0].folderId || null, query: '', offset: 0, ...owner() });
};
A.moveFileFolder = el => {
  const project = proj(el.dataset.project),
    folder = activeFileFolder(project, el.dataset.folder);
  if (!folder || !canEditProject(project, D().me, S.ui.currentUser?.role)) return;
  openModal({ type: 'fileMove', projectId: project.id, folderMoveId: folder.id, ids: [], folderId: folder.parentId || null, query: '', offset: 0, ...owner() });
};
IN.fileMoveQuery = el => {
  const modal = modalFor('fileMove');
  if (!modal) return;
  modal.query = el.value;
  modal.offset = 0;
  render();
};
A.selectFileMoveTarget = el => {
  const modal = modalFor('fileMove');
  if (!modal) return;
  modal.folderId = el.dataset.folder || null;
  render();
};
A.fileMovePage = el => {
  const modal = modalFor('fileMove');
  if (!modal) return;
  modal.offset = Math.max(0, Number(el.dataset.offset) || 0);
  render();
  document.querySelector('.file-move-folders')?.scrollTo(0, 0);
};
A.confirmFileMove = async () => {
  const modal = modalFor('fileMove');
  if (!modal || modal.checking) return;
  const id = modal.folderId;
  modal.checking = true;
  try {
    if (
      id &&
      !(await confirmDestination(id, modal.projectId, modal.folderMoveId ? 1 : modal.ids.length, () => modalFor('fileMove') === modal && id === modal.folderId))
    )
      return;
  } finally {
    modal.checking = false;
  }
  if (
    !change(() =>
      modal.folderMoveId
        ? moveFileFolder(D(), modal.projectId, modal.folderMoveId, modal.folderId, S.ui.currentUser?.role)
        : moveFilesToFolder(D(), modal.ids, modal.projectId, modal.folderId, S.ui.currentUser?.role),
    )
  )
    return;
  S.ui.fileSelection = (S.ui.fileSelection || []).filter(id => !modal.ids.includes(id));
  closeModal();
  toast(modal.folderMoveId ? 'Folder moved.' : 'Files moved.', {
    action: 'Open destination',
    onAction: () => {
      const current = owner();
      if (modal.owner === current.owner && modal.workspace === current.workspace)
        A.openFileFolder({ dataset: { project: modal.projectId, folder: modal.folderId || '' } });
    },
  });
};

A.clearFileCriterion = el => {
  const fields = { project: ['fileProject', 'all'], type: ['fileType', 'all'], sort: ['fileSort', 'date'] };
  const item = fields[el.dataset.field];
  if (!item) return;
  const selector = '[data-a="clearFileCriterion"]';
  const index = [...document.querySelectorAll(selector)].indexOf(el);
  IN[item[0]]({ value: item[1] });
  const remaining = document.querySelectorAll(selector);
  const target = remaining[index] || remaining[index - 1] || document.getElementById('workspace-file-q');
  target?.focus({ preventScroll: true });
  if (target?.id === 'workspace-file-q') target.setSelectionRange(target.value.length, target.value.length);
};

const collectTarget = () => {
  const target = S.ui.fileCollectDestination;
  return fileCollectionTarget(D(), S.ui.currentUser, target) ? target : null;
};
A.changeFileCollectionDestination = () => {
  S.ui.fileCollectDestination = null;
  if (S.ui.fileSelection?.length) A.moveFileToFolder({ dataset: {} });
  else A.browseFileFolders();
};
A.collectExistingFolderFiles = () => {
  const project = proj(S.ui.fileProject),
    folder = activeFileFolder(project, S.ui.fileFolder);
  if (!folder || !canEditProject(project, D().me, S.ui.currentUser?.role)) return;
  S.ui.fileCollectDestination = { ...owner(), project: project.id, folder: folder.id };
  S.ui.fileSelection = [];
  A.openFileFolder({ dataset: { project: project.id, folder: '' } });
};
A.moveCollectedFolderFiles = async () => {
  const target = collectTarget(),
    ids = [...(S.ui.fileSelection || [])];
  if (!target || !ids.length) return;
  if (
    target.folder &&
    !(await confirmDestination(
      target.folder,
      target.project,
      ids.length,
      () => collectTarget() === target && JSON.stringify(ids) === JSON.stringify(S.ui.fileSelection),
    ))
  )
    return;
  if (!change(() => moveFilesToFolder(D(), ids, target.project, target.folder, S.ui.currentUser?.role))) return;
  S.ui.fileCollectDestination = null;
  S.ui.fileSelection = [];
  A.openFileFolder({ dataset: target });
};
A.cancelFileCollection = () => {
  const target = collectTarget();
  S.ui.fileCollectDestination = null;
  S.ui.fileSelection = [];
  if (target) A.openFileFolder({ dataset: target });
  else render();
};
