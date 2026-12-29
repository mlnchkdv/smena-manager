// Enhance ordinary anchor links; every panel remains readable without JavaScript.
const tablist = document.querySelector('.demo-tabs');
const tabs = [...(tablist?.querySelectorAll('a') || [])];
if (tabs.length) {
  tablist.setAttribute('role', 'tablist');
  const strip = document.createElement('div');
  strip.className = 'demo-strip';
  tablist.before(strip);
  const more = document.createElement('select');
  const moreLabel = document.documentElement.lang === 'ru' ? 'Ещё' : 'More';
  more.className = 'demo-more';
  more.setAttribute('aria-label', document.documentElement.lang === 'ru' ? 'Другие разделы' : 'More sections');
  strip.append(tablist, more);
  function fitTabs(active) {
    for (const item of tabs) item.hidden = false;
    more.hidden = true;
    const style = getComputedStyle(tablist);
    const gap = parseFloat(style.columnGap) || 0;
    const width = tablist.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const sizes = tabs.map(item => Math.ceil(item.getBoundingClientRect().width) + gap);
    if (sizes.reduce((a, b) => a + b, 0) - gap <= width) return;
    more.hidden = false;
    let remaining = width - more.offsetWidth - sizes[tabs.indexOf(active)];
    const prompt = new Option(moreLabel, '', true, true);
    prompt.disabled = true;
    more.replaceChildren(prompt);
    tabs.forEach((item, i) => {
      if (item === active) return;
      if (sizes[i] <= remaining) {
        remaining -= sizes[i];
        return;
      }
      item.hidden = true;
      more.add(new Option(item.textContent, item.hash));
    });
  }
  more.addEventListener('change', () =>
    select(
      tabs.find(item => item.hash === more.value),
      true,
      true,
    ),
  );
  const refreshTabs = () => fitTabs(tabs.find(item => item.getAttribute('aria-selected') === 'true') || tabs[0]);
  new ResizeObserver(refreshTabs).observe(strip);
  document.fonts.ready.then(refreshTabs);
  const guide = document.createElement('p');
  guide.className = 'demo-guide';
  guide.setAttribute('aria-live', 'polite');
  document.querySelector('.demo-panels').before(guide);
  const ru = document.documentElement.lang === 'ru';
  const actions = document.createElement('div');
  actions.className = 'demo-continue';
  const next = document.createElement('a');
  const restart = document.createElement('button');
  restart.type = 'button';
  restart.textContent = ru ? 'Начать заново' : 'Start over';
  actions.append(restart, next);
  document.querySelector('.demo-panels').after(actions);
  next.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const target = tabs.find(item => item.hash === next.hash);
    if (!target) return;
    event.preventDefault();
    select(target, false, true);
    focusDemo();
  });
  restart.addEventListener('click', () => {
    history.pushState(null, '', tabs[0].hash);
    // Each demo owns its own in-memory edits. Restart all examples together.
    location.reload();
  });
  function select(tab, focus = false, updateUrl = false) {
    for (const item of tabs) {
      const selected = item === tab;
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
      const panel = document.getElementById(item.getAttribute('aria-controls'));
      if (!selected && !panel.hidden) for (const menu of panel.querySelectorAll('.demo-view-options[open]')) menu.open = false;
      panel.hidden = !selected;
      panel.classList.toggle('demo-is-active', selected);
    }
    guide.textContent = document.getElementById(tab.getAttribute('aria-controls')).dataset.tipText || '';
    guide.hidden = !guide.textContent;
    fitTabs(tab);
    if (focus) tab.focus();
    const following = tabs[tabs.indexOf(tab) + 1];
    next.hidden = !following;
    if (following) {
      next.href = following.hash;
      next.textContent =
        (ru ? 'Далее · ' : 'Next · ') + (following.id === 'tab-knowledge' ? (ru ? 'База знаний' : 'Knowledge base') : following.textContent.trim()) + ' →';
    }
    if (updateUrl && tab.hash !== location.hash) history.pushState(null, '', tab.hash);
  }
  for (const tab of tabs) {
    const id = tab.hash.slice(1);
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', id);
    const panel = document.getElementById(id);
    panel.setAttribute('role', 'tabpanel');
    panel.tabIndex = 0;
    tab.addEventListener('click', event => {
      event.preventDefault();
      select(tab, false, true);
    });
    tab.addEventListener('keydown', event => {
      let index = tabs.indexOf(tab);
      if (event.key === 'ArrowRight') index = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') index = (index + tabs.length - 1) % tabs.length;
      else if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = tabs.length - 1;
      else return;
      event.preventDefault();
      select(tabs[index], true, true);
    });
  }
  const focusDemo = () => {
    const active = tabs.find(tab => tab.getAttribute('aria-selected') === 'true') || tabs[0];
    const target = active;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
  };
  document.querySelectorAll('a[href="#demo"]').forEach(link =>
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (location.hash !== '#demo') history.pushState(null, '', '#demo');
      focusDemo();
    }),
  );
  const selectFromHash = () => {
    if (location.hash === '#demo') {
      select(tabs[0]);
      focusDemo();
      return;
    }
    const requested = tabs.find(tab => tab.hash === location.hash);
    if (requested) {
      select(requested);
      focusDemo();
    } else if (!location.hash) select(tabs[0]);
  };
  window.addEventListener('hashchange', selectFromHash);
  document.querySelectorAll('.hero-paths a, .demo-steps a, [data-demo-entry]').forEach(link =>
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const tab = tabs.find(tab => tab.hash === link.hash);
      if (!tab) return;
      event.preventDefault();
      if (location.hash !== tab.hash) history.pushState(null, '', tab.hash);
      select(tab);
      focusDemo();
      if (link.hasAttribute('data-demo-task')) document.querySelector('#panel-projects [data-demo-action="task"]')?.click();
    }),
  );
  select(tabs.find(tab => tab.hash === location.hash) || tabs[0]);
  if (location.hash === '#demo' || tabs.some(tab => tab.hash === location.hash)) focusDemo();
}

const russian = document.documentElement.lang === 'ru';
const words = (en, ru) => (russian ? ru : en);
const themeButton = document.querySelector('[data-product-theme]');
function themeState() {
  const dark =
    document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  themeButton.setAttribute('aria-pressed', String(dark));
  themeButton.setAttribute('aria-label', words('Dark theme', '\u0422\u0451\u043c\u043d\u0430\u044f \u0442\u0435\u043c\u0430'));
  document.querySelector('meta[name="theme-color"]').content = dark ? '#1a1a19' : '#fbfaf8';
}
themeState();
themeButton.addEventListener('click', () => {
  const dark = themeButton.getAttribute('aria-pressed') !== 'true';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  try {
    localStorage.setItem('smena.product.theme', dark ? 'dark' : 'light');
  } catch {
    /* Optional preference. */
  }
  themeState();
});
const languageLink = document.querySelector('.language');
languageLink.addEventListener('click', () => {
  languageLink.hash = location.hash;
});

// Every example has its own synthetic state. No API, auth or workspace imports.
for (const example of document.querySelectorAll('[data-product-example]')) {
  const status = text => {
    example.querySelector('.example-status').textContent =
      text +
      ' ' +
      words(
        'Demo: changes are not saved.',
        '\u0414\u0435\u043c\u043e: \u0438\u0437\u043c\u0435\u043d\u0435\u043d\u0438\u044f \u043d\u0435 \u0441\u043e\u0445\u0440\u0430\u043d\u044f\u044e\u0442\u0441\u044f.',
      );
  };
  const dialog = example.querySelector('dialog');
  let dialogOpener;
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    dialog.querySelectorAll('video,audio').forEach(media => media.pause());
    dialogOpener?.focus({ preventScroll: true });
  });
  const show = (content, title, opener) => {
    const body = dialog.querySelector('.example-dialog-body');
    dialog.querySelector('.modal-h h2').textContent = title;
    body.replaceChildren(content);
    dialogOpener = opener;
    dialog.showModal();
  };
  const researchSteps = [...example.querySelectorAll('[data-demo-action="research-stage"]')];
  const viewNoteVersion = key => {
    const body = example.querySelector('[data-demo-note-body]');
    const historical = key === 'previous';
    body.textContent = body.dataset[key];
    example.querySelector('[data-demo-note-history]').hidden = !historical;
    for (const control of example.querySelectorAll('[data-demo-action="note-edit"], [data-demo-type]')) control.disabled = historical;
  };
  const showResearchStage = stage => {
    for (const step of researchSteps) {
      const selected = step.dataset.stage === stage;
      step.setAttribute('aria-pressed', String(selected));
      step.classList.toggle('on', selected);
    }
    for (const view of example.querySelectorAll('[data-demo-research-view]')) view.hidden = view.dataset.demoResearchView !== stage;
  };
  if (researchSteps.length) showResearchStage(researchSteps[0].dataset.stage);
  example.addEventListener('click', event => {
    const button = event.target.closest('[data-demo-action]');
    if (!button) return;
    const action = button.dataset.demoAction;
    if (action === 'demoView') {
      const mode = button.dataset.v;
      for (const choice of button.closest('.seg').querySelectorAll('button')) {
        choice.setAttribute('aria-pressed', String(choice === button));
        choice.classList.toggle('on', choice === button);
      }
      const targets = { 'board-layout': '.board', 'bookmark-layout': '.bookmark-grid', 'canvas-layout': '.canvas-trial' };
      const surface = example.querySelector(targets[button.dataset.k] || '.demo-graph');
      surface.classList.toggle('is-list', mode === 'list');
      return;
    }
    if (action === 'research-stage') {
      showResearchStage(button.dataset.stage);
      status(button.textContent.trim());
    }
    if (action === 'task') {
      const columns = [...example.querySelectorAll('.bcol')];
      const card = button.closest('.kcard');
      const article = document.createElement('article');
      const title = button.querySelector('.kcard-title').textContent;
      const label = document.createElement('label');
      label.className = 'field';
      label.textContent = words('Status', 'Статус');
      const select = document.createElement('select');
      select.className = 'select';
      columns.forEach((column, index) => {
        const option = document.createElement('option');
        option.value = index;
        option.textContent = column.querySelector('.bcol-h>span:nth-child(2)').textContent;
        select.append(option);
      });
      select.value = String(columns.indexOf(button.closest('.bcol')));
      label.append(select);
      const description = document.createElement('p');
      description.textContent = words(
        'Goal: make the next delivery clear. Review the result and move the task when it is ready.',
        'Цель: сделать следующий результат понятным. Проверьте работу и смените статус, когда всё готово.',
      );
      const apply = document.createElement('button');
      apply.className = 'btn btn-primary';
      apply.textContent = words('Apply in demo', 'Применить в демо');
      apply.onclick = () => {
        const before = card.getBoundingClientRect(),
          next = columns[Number(select.value)];
        next.querySelector('.bcol-b').append(card);
        const after = card.getBoundingClientRect();
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
          card.animate([{ transform: `translate(${before.x - after.x}px,${before.y - after.y}px)` }, { transform: 'none' }], {
            duration: 160,
            easing: 'ease-out',
          });
        for (const column of columns) column.querySelector('.cnt').textContent = column.querySelectorAll('.kcard').length;
        status(title + ' → ' + select.selectedOptions[0].textContent);
        dialog.close();
        button.focus();
      };
      article.append(description, label, apply);
      show(article, title, button);
    } else if (action === 'favorite' || action === 'queue' || action === 'graph-simple') {
      const pressed = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', String(pressed));
      if (action === 'favorite')
        status(
          pressed
            ? words(
                'Added to demo favorites.',
                '\u0414\u043e\u0431\u0430\u0432\u043b\u0435\u043d\u043e \u0432 \u0438\u0437\u0431\u0440\u0430\u043d\u043d\u043e\u0435 \u0434\u0435\u043c\u043e.',
              )
            : words(
                'Removed from demo favorites.',
                '\u0423\u0431\u0440\u0430\u043d\u043e \u0438\u0437 \u0438\u0437\u0431\u0440\u0430\u043d\u043d\u043e\u0433\u043e \u0434\u0435\u043c\u043e.',
              ),
        );
      if (action === 'queue') {
        button.textContent = pressed
          ? words('Resume', '\u041f\u0440\u043e\u0434\u043e\u043b\u0436\u0438\u0442\u044c')
          : words('Pause', '\u041f\u0430\u0443\u0437\u0430');
        status(
          pressed
            ? words('Sample queue paused.', '\u041e\u0447\u0435\u0440\u0435\u0434\u044c \u0434\u0435\u043c\u043e \u043d\u0430 \u043f\u0430\u0443\u0437\u0435.')
            : words(
                'Sample queue resumed.',
                '\u041e\u0447\u0435\u0440\u0435\u0434\u044c \u0434\u0435\u043c\u043e \u043f\u0440\u043e\u0434\u043e\u043b\u0436\u0435\u043d\u0430.',
              ),
        );
      }
      if (action === 'graph-simple') {
        example.querySelector('.demo-graph').classList.toggle('is-simple', pressed);
        status(
          pressed
            ? words('Simplified graph.', '\u0423\u043f\u0440\u043e\u0449\u0451\u043d\u043d\u044b\u0439 \u0433\u0440\u0430\u0444.')
            : words('Detailed graph.', '\u041f\u043e\u0434\u0440\u043e\u0431\u043d\u044b\u0439 \u0433\u0440\u0430\u0444.'),
        );
      }
    } else if (action === 'note-edit') {
      const body = example.querySelector('[data-demo-note-body]');
      const label = document.createElement('label');
      label.className = 'field';
      label.textContent = words('Note text', 'Текст заметки');
      const textarea = document.createElement('textarea');
      textarea.className = 'textarea';
      textarea.rows = 7;
      textarea.maxLength = 2000;
      textarea.value = body.dataset.current;
      const apply = document.createElement('button');
      apply.className = 'btn btn-primary';
      apply.textContent = words('Save in demo', 'Сохранить в демо');
      apply.onclick = () => {
        if (textarea.value !== body.dataset.current) body.dataset.previous = body.dataset.current;
        body.textContent = body.dataset.current = textarea.value;
        status(words('Demo note saved. Earlier text remains in history.', 'Заметка демо сохранена. Прежний текст остался в истории.'));
        dialog.close();
      };
      label.append(textarea);
      const section = document.createElement('div');
      section.append(label, apply);
      show(section, words('Edit note', 'Изменить заметку'), button);
    } else if (action === 'note-current') {
      viewNoteVersion('current');
      example.querySelector('[data-demo-action="note-edit"]').focus();
    } else if (action === 'note-version') {
      const versions = document.createElement('div');
      versions.className = 'demo-version-list';
      for (const [key, label] of [
        ['current', words('Current version', 'Текущая версия')],
        ['previous', words('Previous version', 'Предыдущая версия')],
      ]) {
        const choice = document.createElement('button');
        choice.type = 'button';
        choice.className = 'btn btn-secondary';
        choice.textContent = label;
        choice.onclick = () => {
          viewNoteVersion(key);
          status(label);
          dialog.close();
        };
        versions.append(choice);
      }
      show(versions, words('Version history', 'История версий'), button);
    } else if (action === 'archive') {
      const article = document.createElement('article');
      article.className = 'example-archive-viewer';
      const toolbar = document.createElement('div');
      toolbar.className = 'example-toolbar';
      const label = document.createElement('label');
      label.className = 'field';
      label.textContent = words('Saved version', 'Сохранённая версия');
      const version = document.createElement('select');
      version.className = 'select';
      for (const [value, name] of [
        ['current', words('17 Nov · HTML archive', '17 ноября · HTML-архив')],
        ['previous', words('12 Nov · earlier version', '12 ноября · прежняя версия')],
      ]) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = name;
        version.append(option);
      }
      label.append(version);
      toolbar.append(label);
      const html = document.createElement('button'),
        text = document.createElement('button');
      html.className = text.className = 'btn btn-secondary';
      html.textContent = words('Saved HTML', 'Сохранённый HTML');
      text.textContent = words('Text', 'Текст');
      toolbar.append(html, text);
      const frame = document.createElement('iframe');
      frame.className = 'example-archive-frame';
      // These frames load only the scriptless, bundled demo pages.
      frame.setAttribute('sandbox', 'allow-same-origin');
      frame.tabIndex = -1;
      frame.title = words('Saved page example', 'Пример сохранённой страницы');
      const preview = document.createElement('div');
      preview.className = 'example-archive-preview';
      preview.tabIndex = 0;
      preview.setAttribute('role', 'region');
      preview.setAttribute('aria-label', frame.title);
      preview.append(frame);
      preview.addEventListener('click', () => preview.focus({ preventScroll: true }));
      const reader = document.createElement('div');
      reader.className = 'example-archive-text';
      const progress = document.createElement('p');
      progress.className = 'hint';
      progress.setAttribute('role', 'status');
      progress.textContent = words('Loading the saved page…', 'Загружаем сохранённую страницу…');
      let htmlMode = true;
      let frameReady = false;
      const sizeFrame = () => {
        if (preview.hidden || !preview.clientWidth || !frame.contentDocument?.body) return;
        frame.style.height = '1px';
        frame.style.height = frame.contentDocument.body.scrollHeight + 'px';
      };
      let measuredWidth = 0;
      const resize = new ResizeObserver(([entry]) => {
        if (entry.contentRect.width === measuredWidth) return;
        measuredWidth = entry.contentRect.width;
        sizeFrame();
      });
      resize.observe(preview);
      dialog.addEventListener('close', () => resize.disconnect(), { once: true });
      const updateArchiveMode = () => {
        preview.hidden = !htmlMode || !frameReady;
        progress.hidden = !htmlMode || frameReady;
        reader.hidden = htmlMode;
        html.setAttribute('aria-pressed', String(htmlMode));
        text.setAttribute('aria-pressed', String(!htmlMode));
        sizeFrame();
      };
      frame.addEventListener('load', () => {
        const document = frame.contentDocument;
        if (document?.URL !== frame.src) return;
        frameReady = true;
        updateArchiveMode();
      });
      const load = () => {
        frameReady = false;
        updateArchiveMode();
        frame.src = `/product-saved-page-${russian ? 'ru' : 'en'}${version.value === 'previous' ? '-previous' : ''}.html`;
        reader.replaceChildren(example.querySelector(`[data-demo-archive="${version.value}"]`).content.cloneNode(true));
        reader.querySelector('small').textContent = version.selectedOptions[0].textContent;
      };
      html.onclick = () => {
        htmlMode = true;
        updateArchiveMode();
      };
      text.onclick = () => {
        htmlMode = false;
        updateArchiveMode();
      };
      version.onchange = load;
      load();
      const report = document.createElement('p');
      report.className = 'hint';
      report.textContent = words(
        'Demo archive · HTML + styles · scripts disabled. The original website is not requested.',
        'Архив демо · HTML и стили · скрипты отключены. Оригинальный сайт не запрашивается.',
      );
      article.append(toolbar, report, progress, preview, reader);
      show(article, words('Saved page', 'Сохранённая страница'), button);
    } else if (action === 'file') {
      const article = document.createElement('article');
      const title = button.querySelector('strong').textContent;
      const p = document.createElement('p');
      p.textContent = words(
        'This is a sample preview. The workspace opens supported documents and media with download and version controls.',
        '\u042d\u0442\u043e \u043f\u0440\u0438\u043c\u0435\u0440 \u043f\u0440\u043e\u0441\u043c\u043e\u0442\u0440\u0430. \u0412 \u043f\u0440\u043e\u0441\u0442\u0440\u0430\u043d\u0441\u0442\u0432\u0435 \u043f\u043e\u0434\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u0435\u043c\u044b\u0435 \u0434\u043e\u043a\u0443\u043c\u0435\u043d\u0442\u044b \u0438 \u043c\u0435\u0434\u0438\u0430 \u043e\u0442\u043a\u0440\u044b\u0432\u0430\u044e\u0442\u0441\u044f \u0441 \u0443\u043f\u0440\u0430\u0432\u043b\u0435\u043d\u0438\u0435\u043c \u0441\u043a\u0430\u0447\u0438\u0432\u0430\u043d\u0438\u0435\u043c \u0438 \u0432\u0435\u0440\u0441\u0438\u044f\u043c\u0438.',
      );
      article.append(p);
      if (button.dataset.kind === 'MD') {
        const pre = document.createElement('pre');
        pre.textContent =
          '# ' +
          title +
          '\n\n' +
          words(
            'Goal: collect project materials in one workspace.',
            '\u0426\u0435\u043b\u044c: \u0441\u043e\u0431\u0440\u0430\u0442\u044c \u043c\u0430\u0442\u0435\u0440\u0438\u0430\u043b\u044b \u043f\u0440\u043e\u0435\u043a\u0442\u0430 \u0432 \u043e\u0434\u043d\u043e\u043c \u043f\u0440\u043e\u0441\u0442\u0440\u0430\u043d\u0441\u0442\u0432\u0435.',
          );
        article.append(pre);
      } else if (button.dataset.kind === 'MP4') {
        const video = document.createElement('video');
        video.controls = true;
        video.playsInline = true;
        video.preload = 'metadata';
        video.src = '/product-demo.mp4';
        video.className = 'example-video';
        article.append(video);
        p.textContent = words(
          'A real, four-second synthetic video. Use playback, volume and fullscreen controls. Your files are never accessed by this demo.',
          'Настоящее синтетическое видео на четыре секунды. Попробуйте воспроизведение, громкость и полный экран. Демо не обращается к вашим файлам.',
        );
      } else {
        const list = document.createElement('ul');
        for (const name of ['brief.md', 'references/', 'assets/cover.png', 'delivery/checklist.md']) {
          const item = document.createElement('li');
          item.textContent = name;
          list.append(item);
        }
        article.append(list);
        p.textContent = words(
          'Sample ZIP contents. Folder paths remain intact when collecting project files.',
          'Пример содержимого ZIP. При сборе файлов проекта структура папок сохраняется.',
        );
      }
      show(article, title, button);
    } else if (action === 'closeModal') {
      dialog.querySelectorAll('video,audio').forEach(media => media.pause());
      dialog.close();
    } else if (action === 'graph-node') {
      for (const node of example.querySelectorAll('[data-node]')) node.setAttribute('aria-pressed', String(node === button));
      for (const [i, node] of [...example.querySelectorAll('.demo-graph svg>g:not(.graph-lines)')].entries())
        node.classList.toggle('is-selected', i === Number(button.dataset.node));
      const neighbours = Number(button.dataset.node) === 0 ? 4 : [1, 2].includes(Number(button.dataset.node)) ? 2 : 1;
      status(
        button.textContent +
          ': ' +
          neighbours +
          ' ' +
          words('direct connections.', '\u043f\u0440\u044f\u043c\u044b\u0445 \u0441\u0432\u044f\u0437\u0435\u0439.'),
      );
    }
  });
  const fileFilter = example.querySelector('[data-demo-filter]');
  const fileQuery = example.querySelector('[data-demo-file-query]');
  if (fileFilter && fileQuery) {
    const reset = example.querySelector('[data-demo-file-reset]');
    const updateFiles = () => {
      const query = fileQuery.value.trim().toLocaleLowerCase();
      let visible = 0;
      for (const file of example.querySelectorAll('[data-kind]')) {
        const shown = (fileFilter.value === 'all' || fileFilter.value === file.dataset.kind) && file.title.toLocaleLowerCase().includes(query);
        file.closest('tr').hidden = !shown;
        if (shown) visible++;
      }
      example.querySelector('[data-demo-file-empty]').hidden = visible > 0;
      reset.hidden = !fileQuery.value && fileFilter.value === 'all';
      status(words('Files found: ', 'Файлов найдено: ') + visible);
    };
    fileFilter.addEventListener('change', updateFiles);
    fileQuery.addEventListener('input', updateFiles);
    reset.addEventListener('click', () => {
      fileFilter.value = 'all';
      fileQuery.value = '';
      updateFiles();
      fileQuery.focus();
    });
  }
  example.querySelector('[data-demo-type]')?.addEventListener('change', event => {
    let properties = example.querySelector('[data-demo-properties]');
    if (!properties) {
      properties = document.createElement('p');
      properties.dataset.demoProperties = '';
      properties.className = 'example-note-properties';
      example.querySelector('.example-note').append(properties);
    }
    properties.textContent =
      event.target.selectedIndex === 1
        ? words('Meeting · Decisions · Next steps', 'Встреча · Решения · Следующие шаги')
        : event.target.selectedIndex === 2
          ? words('Research · Hypothesis · Result · Source', 'Исследование · Гипотеза · Результат · Источник')
          : words('Note · Summary · Related materials', 'Заметка · Краткое описание · Связанные материалы');
    status(words('Type: ', 'Тип: ') + event.target.value);
  });
  example.querySelector('[data-demo-search]')?.addEventListener('input', event => {
    let matches = 0;
    for (const card of example.querySelectorAll('.bookmark-card')) {
      const found = card.textContent.toLocaleLowerCase().includes(event.target.value.toLocaleLowerCase().trim());
      card.hidden = !found;
      if (found) matches++;
    }
    example.querySelector('.example-empty').hidden = matches > 0;
  });
}

// Pointer and keyboard interactions, clamped again whenever the viewport changes.
for (const example of document.querySelectorAll('[data-product-example="1"]')) {
  const start = example.querySelector('[data-demo-start]'),
    pause = example.querySelector('[data-demo-action="queue"]');
  const progress = example.querySelector('[role="progressbar"]'),
    value = example.querySelector('.example-upload>b');
  let amount = 0,
    last = 0,
    frame;
  function tick(now) {
    if (pause.getAttribute('aria-pressed') === 'true') {
      last = 0;
      return;
    }
    if (last) amount = Math.min(100, amount + Math.min(150, now - last) / 50);
    last = now;
    progress.setAttribute('aria-valuenow', String(Math.round(amount)));
    progress.querySelector('i').style.setProperty('--p', amount / 100);
    value.textContent = Math.round(amount) + '%';
    if (amount < 100) frame = requestAnimationFrame(tick);
    else {
      start.disabled = false;
      start.textContent = words('Replay', 'Повторить');
      pause.disabled = true;
      example.querySelector('.example-status').textContent = words(
        'Demo upload completed. No files were sent.',
        'Загрузка демо завершена. Файлы никуда не отправлялись.',
      );
    }
  }
  start.onclick = () => {
    cancelAnimationFrame(frame);
    amount = 0;
    last = 0;
    pause.disabled = false;
    pause.setAttribute('aria-pressed', 'false');
    pause.textContent = words('Pause', 'Пауза');
    start.disabled = true;
    frame = requestAnimationFrame(tick);
  };
  pause.addEventListener('click', () => {
    cancelAnimationFrame(frame);
    last = 0;
    if (pause.getAttribute('aria-pressed') === 'false') frame = requestAnimationFrame(tick);
  });
}
for (const example of document.querySelectorAll('[data-product-example="5"]')) {
  const svg = example.querySelector('.demo-graph svg'),
    nodes = [...svg.querySelectorAll('[data-demo-graph-node]')],
    path = svg.querySelector('.graph-lines path');
  const physics = example.querySelector('[data-demo-physics]');
  if (!physics) continue;
  const edges = [
    [0, 1],
    [0, 2],
    [0, 3],
    [0, 4],
    [1, 2],
  ];
  let drag;
  const positions = () =>
    nodes.map(node => ({ x: Number(node.querySelector('circle').getAttribute('cx')), y: Number(node.querySelector('circle').getAttribute('cy')) }));
  const point = event => {
    const box = svg.getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width) * 700, y: ((event.clientY - box.top) / box.height) * 260 };
  };
  function move(index, dx, dy, before) {
    const connected = physics.getAttribute('aria-pressed') === 'true';
    const current = before.map((p, i) => ({
      x: Math.max(35, Math.min(665, p.x + dx * (i === index ? 1 : connected ? 0.4 : 0))),
      y: Math.max(30, Math.min(215, p.y + dy * (i === index ? 1 : connected ? 0.4 : 0))),
    }));
    nodes.forEach((node, i) => {
      const { x, y } = current[i];
      node.querySelector('circle').setAttribute('cx', x);
      node.querySelector('circle').setAttribute('cy', y);
      node.querySelector('text').setAttribute('x', x);
      node.querySelector('text').setAttribute('y', y + 37);
    });
    path.setAttribute('d', edges.map(([a, b]) => `M${current[a].x} ${current[a].y}L${current[b].x} ${current[b].y}`).join(''));
  }
  physics.onclick = () => {
    const enabled = physics.getAttribute('aria-pressed') !== 'true';
    physics.setAttribute('aria-pressed', String(enabled));
    physics.textContent = enabled ? words('Physics on', 'Физика вкл.') : words('Physics off', 'Физика выкл.');
  };
  nodes.forEach((node, index) => {
    node.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      drag = { index, start: point(event), before: positions(), id: event.pointerId };
      node.setPointerCapture(event.pointerId);
      node.focus();
      event.preventDefault();
    });
    node.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId || drag.index !== index) return;
      const p = point(event);
      move(index, p.x - drag.start.x, p.y - drag.start.y, drag.before);
    });
    node.addEventListener('pointerup', event => {
      if (drag?.id === event.pointerId) {
        const end = point(event);
        if (Math.hypot(end.x - drag.start.x, end.y - drag.start.y) < 5) example.querySelector(`[data-demo-action="graph-node"][data-node="${index}"]`).click();
      }
      drag = null;
    });
    node.addEventListener('pointercancel', () => {
      if (drag) move(index, 0, 0, drag.before);
      drag = null;
    });
    node.addEventListener('keydown', event => {
      if (event.key === 'Escape' && drag) {
        move(index, 0, 0, drag.before);
        drag = null;
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        example.querySelector(`[data-demo-action="graph-node"][data-node="${index}"]`).click();
        return;
      }
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const step = event.shiftKey ? 24 : 8;
      move(
        index,
        event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0,
        event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0,
        positions(),
      );
    });
  });
}
for (const canvas of document.querySelectorAll('[data-product-canvas]')) {
  const stage = canvas.querySelector('.canvas-trial-stage');
  const nodes = [...stage.querySelectorAll('[data-demo-node]')];
  const svg = stage.querySelector('svg'),
    path = svg.querySelector('path');
  const connections = canvas.querySelector('[data-demo-connections]');
  const outline = canvas.querySelector('.demo-canvas-list');
  const canvasView = canvas.querySelector('[data-v="canvas"]');
  const clamp = (n, low, high) => Math.max(low, Math.min(Math.max(low, high), n));
  let drag;
  const position = node => ({ x: node.offsetLeft, y: node.offsetTop, w: node.offsetWidth, h: node.offsetHeight });
  function draw() {
    const box = stage.getBoundingClientRect();
    if (!box.width) return;
    svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    path.setAttribute(
      'd',
      nodes
        .map((node, i) => {
          const r = node.getBoundingClientRect();
          return `${i ? 'L' : 'M'}${r.left - box.left + r.width / 2} ${r.top - box.top + r.height / 2}`;
        })
        .join(' '),
    );
  }
  function update(node, resize, dx, dy, start) {
    const width = stage.clientWidth,
      height = stage.clientHeight;
    node.dataset.positioned = 'true';
    node.style.right = 'auto';
    node.style.left = (start.x / width) * 100 + '%';
    if (resize) {
      node.style.width = clamp(start.w + dx, 96, width - start.x - 4) + 'px';
      node.style.height = clamp(start.h + dy, 90, height - start.y - 4) + 'px';
    } else {
      node.style.left = (clamp(start.x + dx, 4, width - start.w - 4) / width) * 100 + '%';
      node.style.top = (clamp(start.y + dy, 4, height - start.h - 4) / height) * 100 + '%';
    }
    draw();
  }
  function bind(node) {
    for (const control of node.querySelectorAll('button')) {
      const resize = control.classList.contains('trial-node-resize');
      control.addEventListener('pointerdown', event => {
        if (event.button !== 0 || drag) return;
        drag = { node, resize, ...position(node), px: event.clientX, py: event.clientY, id: event.pointerId };
        control.setPointerCapture(event.pointerId);
        control.focus({ preventScroll: true });
        event.preventDefault();
      });
      control.addEventListener('pointermove', event => {
        if (drag?.node === node && drag.id === event.pointerId) update(node, resize, event.clientX - drag.px, event.clientY - drag.py, drag);
      });
      const end = event => {
        if (drag?.id === event.pointerId) drag = null;
      };
      control.addEventListener('pointerup', end);
      control.addEventListener('lostpointercapture', end);
      control.addEventListener('pointercancel', event => {
        if (drag?.id === event.pointerId) {
          update(node, resize, 0, 0, drag);
          drag = null;
        }
      });
      control.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        const step = event.shiftKey ? 20 : 8;
        update(
          node,
          resize,
          event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0,
          event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0,
          position(node),
        );
      });
    }
  }
  nodes.forEach(bind);
  function renderOutline() {
    outline.replaceChildren(
      ...nodes.map(node => {
        const item = document.createElement('li');
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'btn btn-ghost';
        open.textContent = node.querySelector('strong').textContent;
        open.onclick = () => {
          canvasView.click();
          node.querySelector('.trial-node-title').focus();
        };
        item.append(open);
        return item;
      }),
    );
  }
  renderOutline();
  connections.addEventListener('click', () => {
    const shown = connections.getAttribute('aria-pressed') !== 'true';
    connections.setAttribute('aria-pressed', String(shown));
    svg.hidden = !shown;
    draw();
  });
  const add = canvas.querySelector('[data-demo-action="canvas-add"]');
  add.addEventListener('click', () => {
    if (nodes.length >= 6) return;
    add.closest('details').open = false;
    canvasView.click();
    const node = nodes[0].cloneNode(true);
    node.dataset.added = 'true';
    node.dataset.demoNode = String(nodes.length);
    const title = words('New idea', '\u041d\u043e\u0432\u0430\u044f \u0438\u0434\u0435\u044f') + ' ' + (nodes.length + 1);
    node.querySelector('strong').textContent = title;
    node
      .querySelector('.trial-node-title')
      .setAttribute('aria-label', words('Move: ', '\u041f\u0435\u0440\u0435\u043c\u0435\u0441\u0442\u0438\u0442\u044c: ') + title);
    node
      .querySelector('.trial-node-resize')
      .setAttribute('aria-label', words('Resize: ', '\u0418\u0437\u043c\u0435\u043d\u0438\u0442\u044c \u0440\u0430\u0437\u043c\u0435\u0440: ') + title);
    node.style.left = 10 + nodes.length * 7 + '%';
    node.style.top = 15 + nodes.length * 8 + '%';
    stage.append(node);
    nodes.push(node);
    bind(node);
    renderOutline();
    draw();
    node.querySelector('button').focus();
    add.disabled = nodes.length >= 6;
  });
  canvas.querySelector('[data-demo-reset]').addEventListener('click', () => {
    for (let i = nodes.length - 1; i >= 0; i--) {
      if (nodes[i].dataset.added) {
        nodes[i].remove();
        nodes.splice(i, 1);
      } else {
        nodes[i].removeAttribute('style');
        delete nodes[i].dataset.positioned;
      }
    }
    add.disabled = false;
    renderOutline();
    connections.setAttribute('aria-pressed', 'true');
    svg.hidden = false;
    fit();
  });
  function fit() {
    if (!stage.clientWidth) return;
    for (const node of nodes) {
      if (!node.dataset.positioned && !node.dataset.added) continue;
      const p = position(node);
      node.style.width = Math.min(p.w, stage.clientWidth - 8) + 'px';
      node.style.left = (clamp(p.x, 4, stage.clientWidth - node.offsetWidth - 4) / stage.clientWidth) * 100 + '%';
      node.style.height = Math.min(p.h, stage.clientHeight - 8) + 'px';
      node.style.top = (clamp(p.y, 4, stage.clientHeight - node.offsetHeight - 4) / stage.clientHeight) * 100 + '%';
    }
    draw();
  }
  new ResizeObserver(fit).observe(stage);
  draw();
}

const navigationToggle = document.querySelector('.product-nav-toggle');
document.addEventListener('click', event => {
  for (const menu of document.querySelectorAll('.demo-view-options[open]')) if (!menu.contains(event.target)) menu.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || document.querySelector('.example-dialog[open]')) return;
  const menu = event.target.closest('.demo-view-options[open]');
  if (!menu) return;
  menu.open = false;
  menu.querySelector('summary').focus();
});
if (navigationToggle) {
  const navigation = document.getElementById(navigationToggle.getAttribute('aria-controls'));
  navigationToggle.hidden = false;
  const closeNavigation = () => navigationToggle.setAttribute('aria-expanded', 'false');
  navigationToggle.addEventListener('click', () =>
    navigationToggle.setAttribute('aria-expanded', String(navigationToggle.getAttribute('aria-expanded') !== 'true')),
  );
  const compact = matchMedia('(max-width: 1050px)');
  const actions = navigation.parentElement.querySelector('.header-actions');
  const signIn = actions.querySelector('.button');
  const arrange = () => {
    closeNavigation();
    if (compact.matches) navigation.append(themeButton, languageLink);
    else {
      actions.insertBefore(themeButton, signIn);
      actions.insertBefore(languageLink, signIn);
    }
  };
  arrange();
  compact.addEventListener('change', arrange);
  navigation.addEventListener('click', event => {
    if (event.target.closest('a')) closeNavigation();
  });
  document.addEventListener('pointerdown', event => {
    if (!navigation.contains(event.target) && !navigationToggle.contains(event.target)) closeNavigation();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && navigationToggle.getAttribute('aria-expanded') === 'true') {
      closeNavigation();
      navigationToggle.focus();
    }
  });
}
