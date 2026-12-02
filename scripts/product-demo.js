import { icons } from 'lucide';
import { esc } from '../src/shared/html-escape.js';
import { modalHeading } from '../src/shared/modal-heading.js';
import { segmentedControl } from '../src/ui/segmented-control.js';

export function archiveSample(c, previous) {
  const ru = c.other === '/product-en.html';
  return {
    title: previous ? (ru ? 'Общая память команды' : 'A shared team memory') : ru ? 'Работайте с контекстом.' : 'Work with context.',
    body: c.bookmarkBody,
    heading: ru ? 'От источника к решению' : 'From source to decision',
    detail: ru
      ? 'Сохраните полезную страницу, свяжите её с заметкой и используйте в следующей задаче.'
      : 'Save a useful page, connect it to a note and use it in the next task.',
    steps: [c.demoTabs[3], c.demoTabs[2], c.demoTabs[0]],
  };
}

function ic(name, size = 16) {
  let nodes = icons[name];
  if (nodes[0] === 'svg') nodes = nodes[2];
  return `<svg class="i" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${nodes
    .map(
      ([tag, attrs]) =>
        `<${tag} ${Object.entries(attrs)
          .filter(([key]) => key !== 'key')
          .map(([key, value]) => `${key}="${esc(value)}"`)
          .join(' ')}/>`,
    )
    .join('')}</svg>`;
}

// Same component classes, hierarchy, icons and source CSS as the application.
// Only invented fixture data and local demo actions; never imports the app store.
export function productDemo(c, index, compact = false) {
  const ru = c.other === '/product-en.html';
  const T = (en, russian) => (ru ? russian : en);
  const button = (action, label, icon = '', primary = false) =>
    `<button type="button" class="btn ${primary ? 'btn-primary' : 'btn-secondary'}" data-demo-action="${action}">${icon ? ic(icon) : ''}${label}</button>`;
  const heading = text =>
    `<div class="example-heading"><span class="picon" style="--c:var(--accent)">${ic(['FolderKanban', 'Files', 'Library', 'Bookmark', 'PanelsTopLeft', 'Network', 'FlaskConical'][index])}</span><strong>${text}</strong></div>`;
  const view = (key, label, value, items) => segmentedControl({ key, label, value, items, action: 'demoView', demo: true });
  const viewLabel = T('View', 'Вид');
  let body = '';
  if (index === 0) {
    const layouts = view('board-layout', viewLabel, 'board', [
      ['board', T('Board', 'Доска')],
      ['list', T('List', 'Список')],
    ]);
    body = `${heading(c.project)}<div class="example-toolbar">${layouts}</div><div class="board" data-demo-board>${[c.plan, c.work, c.done].map((name, i) => `<section class="bcol"><div class="bcol-h"><span class="status-dot status-${i}"></span><span>${name}</span><span class="cnt">1</span></div><div class="bcol-b"><article class="kcard"><div class="top"><button class="title board-card-open" type="button" data-demo-action="task" data-task="${i}"><span class="kcard-title">${esc(c.tasks[i])}</span></button></div><div class="meta example-card-meta"><span class="meta-mini">${ic('MessageSquare', 12)} ${i + 1}</span><span class="av sm" aria-label="${T('Demo member', 'Участник демо')}">A</span></div></article></div></section>`).join('')}</div>`;
  } else if (index === 1) {
    const types = ['MP4', 'ZIP', 'MD'];
    const sizes = ['24.8 MB', '148 MB', '2.4 KB'];
    const columns = [T('Name', 'Название'), T('Project', 'Проект'), T('Type', 'Тип'), T('Size', 'Размер')];
    const fileRows = c.fileNames
      .map(
        (name, i) =>
          `<tr><td><div class="workspace-file-title"><button type="button" class="workspace-file-name" data-demo-action="file" data-kind="${types[i]}" title="${esc(name)}"><span class="ftype" style="--c:var(--accent)">${ic(['Film', 'FileArchive', 'FileText'][i], 14)}</span><span class="trunc"><strong>${esc(name)}</strong></span></button></div></td><td class="demo-file-detail">${c.project}</td><td class="demo-file-detail muted">${types[i]}</td><td class="demo-file-detail muted num">${sizes[i]}</td></tr>`,
      )
      .join('');
    body = `${heading(T('Files', 'Файлы'))}<div class="example-toolbar workspace-files-toolbar"><label class="example-search">${ic('Search')}<input type="search" class="input" data-demo-file-query aria-label="${T('Search files', 'Искать файлы')}" placeholder="${T('Search files', 'Искать файлы')}"></label><label><span class="sr">${T('File type', 'Тип файлов')}</span><select class="select" data-demo-filter><option value="all">${T('All types', 'Все типы')}</option><option value="MP4">${T('Video', 'Видео')}</option><option value="ZIP">${T('Archives', 'Архивы')}</option><option value="MD">${T('Documents', 'Документы')}</option></select></label></div><div class="demo-files"><table class="workspace-file-table"><thead><tr>${columns.map((column, i) => `<th scope="col"${i ? ' class="demo-file-detail"' : ''}>${column}</th>`).join('')}</tr></thead><tbody>${fileRows}</tbody></table><p class="example-empty" data-demo-file-empty hidden>${T('No files match these filters', 'Файлы по этим фильтрам не найдены')}</p><button class="btn btn-secondary" type="button" data-demo-file-reset hidden>${T('Clear filters', 'Сбросить фильтры')}</button></div><div class="example-upload"><span>${ic('Upload')} ${T('Upload queue', 'Очередь загрузок')}</span><span class="prog" role="progressbar" aria-label="${T('Upload progress', 'Ход загрузки')}" aria-valuenow="0" aria-valuemin="0" aria-valuemax="100"><i style="--p:0"></i></span><b>0%</b><button class="btn btn-primary" data-demo-start>${T('Start upload', 'Начать загрузку')}</button><button class="btn btn-secondary" data-demo-action="queue" aria-pressed="false" disabled>${T('Pause', 'Пауза')}</button></div>`;
  } else if (index === 2) {
    const previous = T(
      'First draft: clarify the main user workflow before adding more settings.',
      'Первый черновик: уточнить основной сценарий перед добавлением настроек.',
    );
    body = `${heading(T('Knowledge base', 'База знаний'))}<article class="example-note knowledge-reader-sample"><div class="example-toolbar knowledge-reader-tools">${button('note-edit', T('Edit', 'Изменить'), 'Pencil')}${button('note-version', T('Version history', 'История версий'), 'History')}</div><h3>${c.noteTitle}</h3><div class="example-toolbar" data-demo-note-history hidden><span class="badge">${T('Previous version', 'Предыдущая версия')}</span>${button('note-current', T('Back to current version', 'Вернуться к текущей'), 'ArrowLeft')}</div><div class="knowledge-editor-meta-row"><label class="field"><span class="sr">${T('Note type', 'Тип заметки')}</span><select class="select knowledge-note-type" data-demo-type><option>${c.noteType}</option><option>${T('Meeting', 'Встреча')}</option><option>${T('Research', 'Исследование')}</option></select></label></div><div class="knowledge-body"><p data-demo-note-body data-current="${esc(c.noteBody)}" data-previous="${esc(previous)}">${c.noteBody}</p></div><div class="example-links">${ic('Network')} ${c.noteLinks}</div></article>`;
  } else if (index === 3) {
    const covers = [
      T('Work with context.', '\u0420\u0430\u0431\u043e\u0442\u0430\u0439\u0442\u0435 \u0441 \u043a\u043e\u043d\u0442\u0435\u043a\u0441\u0442\u043e\u043c.'),
      T('Keep the reasoning.', '\u0421\u043e\u0445\u0440\u0430\u043d\u044f\u0439\u0442\u0435 \u0440\u0435\u0448\u0435\u043d\u0438\u044f.'),
      T(
        'Make the next step clear.',
        '\u0423\u043f\u0440\u043e\u0449\u0430\u0439\u0442\u0435 \u0441\u043b\u0435\u0434\u0443\u044e\u0449\u0438\u0439 \u0448\u0430\u0433.',
      ),
    ];
    const cards = [
      c.bookmarkTitle,
      T(
        'Guide: a shared team memory',
        '\u0413\u0438\u0434: \u043e\u0431\u0449\u0430\u044f \u043f\u0430\u043c\u044f\u0442\u044c \u043a\u043e\u043c\u0430\u043d\u0434\u044b',
      ),
      T(
        'Checklist: from idea to delivery',
        '\u0427\u0435\u043a-\u043b\u0438\u0441\u0442: \u043e\u0442 \u0438\u0434\u0435\u0438 \u0434\u043e \u0440\u0435\u0437\u0443\u043b\u044c\u0442\u0430\u0442\u0430',
      ),
    ]
      .slice(0, compact ? 1 : 3)
      .map(
        (title, i) =>
          `<article class="bookmark-card"><button class="bookmark-thumbnail" data-demo-action="archive" aria-label="${T('View saved page', 'Открыть сохранённую страницу')}"><span class="example-page-cover"><small>RESEARCH / 01</small><strong>${esc(covers[i])}</strong><span>example.org</span></span></button><div class="bookmark-card-top"><div class="bookmark-card-heading"><button class="bookmark-title" data-demo-action="archive">${esc(title)}</button><span class="bookmark-host">example.org</span></div></div><p class="bookmark-description">${c.bookmarkBody}</p><div class="bookmark-preview-row"><span class="bookmark-save-state">${ic('Archive', 13)} ${T('HTML saved', 'HTML сохранён')}</span><button class="btn btn-ghost btn-sm" data-demo-action="archive">${T('View archive', 'Открыть архив')}</button></div><div class="bookmark-card-foot"><span class="bookmark-read-state">${T('To read', 'Прочитать')}</span><button class="ibtn" data-demo-action="favorite" aria-label="${T('Favorite sample bookmark', 'Избранное для закладки демо')}" aria-pressed="false">${ic('Star')}</button></div></article>`,
      )
      .join('');
    body = `${heading(T('Bookmarks', 'Закладки'))}<div class="example-toolbar"><label class="example-search">${ic('Search')}<input class="input" type="search" data-demo-search placeholder="${T('Search bookmarks', 'Поиск закладок')}" aria-label="${T('Search demo bookmarks', 'Поиск закладок в демо')}"></label>${view(
      'bookmark-layout',
      viewLabel,
      'grid',
      [
        ['grid', T('Grid', 'Плитка')],
        ['list', T('List', 'Список')],
      ],
    )}</div><div class="bookmark-library"><div class="bookmark-grid">${cards}</div></div><p class="example-empty" hidden>${T('No matches. Try another search.', 'Ничего не найдено. Измените запрос.')}</p>${[
      'current',
      'previous',
    ]
      .map(key => {
        const sample = archiveSample(c, key === 'previous');
        return `<template data-demo-archive="${key}"><article class="example-saved-page"><small></small><h3>${sample.title}</h3><p>${sample.body}</p><h4>${sample.heading}</h4><p>${sample.detail}</p><ol>${sample.steps.map(step => `<li>${step}</li>`).join('')}</ol></article></template>`;
      })
      .join('')}`;
  } else if (index === 4) {
    body = `<div class="canvas-trial" data-product-canvas><div class="canvas-trial-tools">${view('canvas-layout', viewLabel, 'canvas', [
      ['canvas', T('Canvas', 'Холст')],
      ['list', T('List', 'Список')],
    ])}<details class="ui-menu whiteboard-add demo-view-options"><summary class="btn btn-primary">${ic('Plus')} ${T('Add', 'Добавить')}</summary><div>${button('canvas-add', T('Text card', 'Текстовая карточка'), 'FileText')}</div></details><button class="btn btn-secondary" type="button" data-demo-connections aria-pressed="true">${T('Connections', 'Связи')}</button><button class="btn btn-ghost" type="button" data-demo-reset>${T('Reset', 'Сбросить')}</button></div><div class="canvas-trial-stage"><svg aria-hidden="true"><path/></svg>${c.canvasNodes.map((name, i) => `<div class="trial-node trial-node-${i}" data-demo-node="${i}"><button class="trial-node-title" type="button" aria-label="${esc(T('Move: ', 'Переместить: ') + name)}"><strong>${name}</strong></button><span>${[c.demoTabs[3], c.noteType, c.demoTabs[0]][i]}</span><button class="trial-node-resize" type="button" aria-label="${esc(T('Resize: ', 'Изменить размер: ') + name)}">${ic('MoveDiagonal2')}</button></div>`).join('')}</div><ul class="demo-canvas-list" aria-label="${T('Cards', 'Карточки')}"></ul><p class="canvas-trial-hint">${T('Drag a title or corner. Keyboard: arrow keys, Shift for larger steps.', 'Тяните за заголовок или угол. Клавиатура: стрелки, Shift — больший шаг.')}</p></div>`;
  } else if (index === 5) {
    body = `${heading(T('Graph', 'Граф'))}<div class="example-toolbar graph-toolbar">${view('graph-layout', viewLabel, 'graph', [
      ['graph', T('Graph', 'Граф')],
      ['list', T('List', 'Список')],
    ])}<details class="ui-menu demo-view-options"><summary class="btn btn-secondary">${ic('SlidersHorizontal')} ${viewLabel}</summary><div>${button('graph-simple', T('Simplified view', '\u0423\u043f\u0440\u043e\u0449\u0451\u043d\u043d\u044b\u0439 \u0432\u0438\u0434'), 'CircleDot')}<button class="btn btn-secondary" data-demo-physics aria-pressed="false">${T('Physics off', '\u0424\u0438\u0437\u0438\u043a\u0430 \u0432\u044b\u043a\u043b.\u0020')}</button></div></details></div><div class="demo-graph graph-stage"><svg viewBox="0 0 700 260" role="group" aria-label="${T('Graph', 'Граф')}"><g class="graph-lines"><path d="M350 120L160 55M350 120L150 205M350 120L555 55M350 120L555 205M160 55L150 205"/></g>${[
      [350, 120],
      [160, 55],
      [150, 205],
      [555, 55],
      [555, 205],
    ]
      .map(
        ([x, y], i) =>
          `<g data-demo-graph-node="${i}" role="button" tabindex="0" aria-label="${esc(c.graphNames[i])}"><circle cx="${x}" cy="${y}" r="${i === 0 ? 22 : 12}" class="graph-color-${i}"/><text x="${x}" y="${y + 37}" text-anchor="middle">${c.graphNames[i]}</text></g>`,
      )
      .join(
        '',
      )}</svg></div><div class="example-graph-nodes" aria-label="${T('Select graph node', 'Выбрать узел графа')}">${c.graphNames.map((name, i) => `<button class="btn btn-secondary" data-demo-action="graph-node" data-node="${i}" aria-pressed="false">${name}</button>`).join('')}</div>`;
  } else {
    const stages = [
      [
        'experiment',
        T('Experiment', 'Эксперимент'),
        T('Can a lower render scale speed up preview?', 'Ускорит ли уменьшение масштаба предпросмотр?'),
        T(
          'Compare the same scene at 100% and 75% internal scale. Set a success criterion before running either version.',
          'Сравните одну сцену при внутреннем масштабе 100% и 75%. Задайте критерий успеха до запуска обеих версий.',
        ),
      ],
      [
        'protocol',
        T('Protocol', 'Протокол'),
        T('Three viewpoints, one output size', 'Три ракурса, одно выходное разрешение'),
        T(
          'Keep the dataset, views and output size fixed. Record median frame time and image similarity, with a CSV and reference frames.',
          'Зафиксируйте набор данных, ракурсы и выходное разрешение. Запишите медианное время кадра и сходство изображений, приложите CSV и кадры.',
        ),
      ],
      [
        'runs',
        T('Compare runs', 'Сравнить запуски'),
        T('A · 100% → B · 75%', 'A · 100% → B · 75%'),
        T(
          'The only planned change is render scale. Both runs are planned. Frame time and image similarity are awaiting measurements.',
          'Запланировано одно изменение — масштаб рендера. Оба запуска ожидают выполнения. Время кадра и сходство изображений предстоит измерить.',
        ),
      ],
      [
        'article',
        T('Short article', 'Мини-статья'),
        T('Draft findings', 'Черновик выводов'),
        T(
          'The draft groups the hypothesis, protocol and runs. Next, record the measurements and use them to support a decision.',
          'Черновик объединяет гипотезу, протокол и запуски. Следующий шаг — записать замеры и обосновать решение.',
        ),
      ],
    ];
    body = `${heading(T('Research journal', 'Журнал исследований'))}<div class="research-demo-nav seg" role="group" aria-label="${T('Research steps', 'Шаги исследования')}">${stages.map(([id, label]) => `<button type="button" data-demo-action="research-stage" data-stage="${id}" aria-pressed="false">${esc(label)}</button>`).join('')}</div><div class="research-preview">${stages.map(([id, label, title, description]) => `<section data-demo-research-view="${id}" class="research-demo-card"><header class="research-record-head"><div><p class="hint">${esc(label)} · ${T('Revision 1', 'Редакция 1')}</p><h3>${esc(title)}</h3><div class="research-status-line"><span class="badge">${T('Not reviewed', 'Не проверено')}</span></div></div></header><dl class="research-hypothesis"><dt>${id === 'experiment' ? T('Hypothesis', 'Гипотеза') : ''}</dt><dd>${esc(description)}</dd></dl></section>`).join('')}</div>`;
  }
  const titleId = `example-title-${index}-${compact ? 'feature' : 'demo'}`;
  const modal = modalHeading({ title: T('Preview', 'Просмотр'), titleId, closeIcon: ic('X'), closeLabel: T('Close', 'Закрыть'), demo: true });
  return `<div class="product-demo" data-product-example="${index}">${body}<p class="example-status" role="status" aria-live="polite">${T('Demo. Changes are not saved.', 'Демонстрация. Изменения не сохраняются.')}</p><dialog class="modal lg example-dialog" aria-labelledby="${titleId}">${modal}<div class="modal-b example-dialog-body"></div></dialog></div>`;
}
