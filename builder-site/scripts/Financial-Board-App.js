(() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const stage = $('.fb-stage');
  const protos = $('.fb-prototypes');
  if (!stage || !protos) return;

  const viewer = $('.fb-viewer');
  const stageEmpty = $('.fb-stage-empty');
  const refName = $('.fb-ref-name');
  const strip = $('.fb-strip');
  const DROP_TEXT = 'Drop files here or choose them';
  // General Ledger entries are stored under the key 'book'
  const KIND_NAMES = { book: 'ledger' };
  const clone = (cls) => $('.' + cls, protos).cloneNode(true);

  // Storage: everything stays in this browser
  let dbPromise;
  function openDb() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open('financial-board', 1);
        req.onupgradeneeded = () => {
          req.result.createObjectStore('entries', { keyPath: 'id', autoIncrement: true });
          req.result.createObjectStore('refs', { keyPath: 'id', autoIncrement: true });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }
  async function run(store, mode, work) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const req = work(tx.objectStore(store));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error || req.error);
    });
  }
  const all = (store) => run(store, 'readonly', (s) => s.getAll());
  const add = (store, row) => run(store, 'readwrite', (s) => s.add(row));
  const remove = (store, id) => run(store, 'readwrite', (s) => s.delete(id));
  // Reads the stored row first, so its date and ledger links are kept.
  // Resolves to undefined when the entry no longer exists.
  const change = (id, values) => run('entries', 'readwrite', (s) => {
    const req = s.get(id);
    req.addEventListener('success', () => {
      if (req.result) s.put(Object.assign({}, req.result, values));
    });
    return req;
  });
  const problem = (error) => error && error.name === 'QuotaExceededError'
    ? 'Not saved: this browser is out of storage space. Try smaller files.'
    : 'Not saved: this browser is blocking storage. Private windows often do.';

  // Visual board viewer, drawn here and in the second window
  let current = null;
  let currentUrl = '';
  let screenWin = null;
  const fill = 'position:absolute;inset:0;width:100%;height:100%;box-sizing:border-box;border:0;';

  // Storage returns a new copy of a file on every read, so compare details, not objects
  const isOpen = (file) => Boolean(current) && file.name === current.name
    && file.size === current.size && file.lastModified === current.lastModified;

  // An entry's prompt as a text file, so the viewer can show it
  const promptFile = (row) => {
    const kind = KIND_NAMES[row.kind] || row.kind;
    return new File([row.text], kind.charAt(0).toUpperCase() + kind.slice(1) + ' prompt.txt',
      { type: 'text/plain', lastModified: row.created });
  };

  function kindOf(file) {
    const name = file.name.toLowerCase();
    if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
    if (file.type.startsWith('image/')) return 'image';
    if (file.type.startsWith('video/')) return 'video';
    if (file.type.startsWith('audio/')) return 'audio';
    if (/\.(txt|csv|tsv|md|json|log)$/.test(name)) return 'text';
    return 'other';
  }

  function draw(doc, target) {
    target.replaceChildren();
    const file = current;
    const kind = kindOf(file);
    let el;
    if (kind === 'pdf') {
      el = doc.createElement('iframe');
      el.src = currentUrl;
      el.title = file.name;
      el.style.cssText = fill + 'background:#FFFFFF;';
    } else if (kind === 'image') {
      el = doc.createElement('img');
      el.src = currentUrl;
      el.alt = file.name;
      el.style.cssText = fill + 'object-fit:contain;padding:16px;';
    } else if (kind === 'video' || kind === 'audio') {
      el = doc.createElement(kind);
      el.src = currentUrl;
      el.controls = true;
      el.style.cssText = kind === 'video' ? fill : 'position:absolute;left:20px;right:20px;top:45%;width:calc(100% - 40px);';
    } else if (kind === 'text') {
      el = doc.createElement('pre');
      el.tabIndex = 0;
      el.style.cssText = fill + 'margin:0;padding:20px;overflow:auto;color:#FFFFFF;font-size:14px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere;';
      file.text().then((text) => { el.textContent = text; });
    } else {
      el = doc.createElement('div');
      el.style.cssText = 'padding:32px;color:#FFFFFF;font-size:16px;line-height:1.6;';
      const note = doc.createElement('p');
      note.textContent = 'This file type cannot be shown here. Download it to open it in its own app.';
      const link = doc.createElement('a');
      link.href = currentUrl;
      link.download = file.name;
      link.textContent = 'Download ' + file.name;
      link.style.cssText = 'color:#FFD21F;overflow-wrap:anywhere;';
      el.append(note, link);
    }
    target.append(el);
  }

  function drawScreen() {
    if (!screenWin || screenWin.closed) return;
    const doc = screenWin.document;
    const target = doc.getElementById('fb-screen');
    if (!target) return;
    doc.title = current ? current.name : 'Visual board';
    if (current) return draw(doc, target);
    const p = doc.createElement('p');
    p.textContent = 'Open a file on the board and it appears here.';
    p.style.cssText = 'margin:0;padding:32px;font-size:20px;';
    target.replaceChildren(p);
  }

  function show(file, scroll) {
    const old = currentUrl;
    current = file;
    currentUrl = '';
    if (file) {
      const body = kindOf(file) === 'pdf' ? new Blob([file], { type: 'application/pdf' }) : file;
      currentUrl = URL.createObjectURL(body);
      draw(document, viewer);
    } else {
      viewer.replaceChildren();
    }
    viewer.style.display = file ? 'block' : 'none';
    stageEmpty.style.display = file ? 'none' : 'block';
    refName.textContent = file ? file.name : 'No file open';
    drawScreen();
    if (old) URL.revokeObjectURL(old);
    if (scroll && window.matchMedia('(max-width: 1023px)').matches) {
      $('.fb-reference').scrollIntoView({ block: 'start' });
    }
  }

  // Sent by the Record Ledger Mapping script. Without a file, the prompt is shown.
  document.addEventListener('fb:view', (event) => {
    const { row, file } = event.detail;
    show(file || promptFile(row), true);
  });

  $('.fb-popout').addEventListener('click', () => {
    const height = Math.min(1200, screen.availHeight || 1200);
    screenWin = window.open('', 'financial-board-screen', 'popup,width=900,height=' + height);
    if (!screenWin) {
      refName.textContent = 'Allow pop-ups to open the second screen';
      return;
    }
    const doc = screenWin.document;
    doc.body.replaceChildren();
    doc.documentElement.lang = 'en';
    doc.body.style.cssText = 'margin:0;background:#0C0A30;color:#FFFFFF;font-family:Commissioner,sans-serif;';
    const target = doc.createElement('div');
    target.id = 'fb-screen';
    target.style.cssText = 'position:relative;width:100%;height:100vh;overflow:auto;';
    doc.body.append(target);
    drawScreen();
    screenWin.focus();
  });

  // Reference strip
  async function renderRefs() {
    const rows = await all('refs');
    strip.replaceChildren();
    strip.style.display = rows.length ? 'flex' : 'none';
    rows.forEach((row) => {
      const tile = clone('fb-tile');
      const open = $('.fb-tile-open', tile);
      const cross = $('.fb-tile-remove', tile);
      open.textContent = row.file.name;
      open.title = row.file.name;
      open.addEventListener('click', () => show(row.file));
      cross.setAttribute('aria-label', 'Remove ' + row.file.name);
      cross.addEventListener('click', async () => {
        await remove('refs', row.id);
        if (isOpen(row.file)) show(null);
        renderRefs();
      });
      strip.append(tile);
    });
  }

  async function addRefs(files) {
    if (!files.length) return;
    const last = files[files.length - 1];
    try {
      for (const file of files) await add('refs', { file });
      await renderRefs();
      show(last);
    } catch (error) {
      show(last);
      refName.textContent = problem(error);
    }
  }

  // Entries being edited, by id. Redrawing the lists keeps these as they are.
  const editing = new Map();

  function startEdit(entry, row) {
    const editor = clone('fb-editor');
    const text = $('.fb-edit-text', editor);
    const box = $('.fb-edit-files', editor);
    const input = $('.fb-edit-input', editor);
    const status = $('.fb-edit-status', editor);
    const save = $('.fb-edit-save', editor);
    const cancel = $('.fb-edit-cancel', editor);
    const hidden = ['.fb-entry-actions', '.fb-entry-text', '.fb-entry-files'].map((sel) => {
      const el = $(sel, entry);
      const display = el.style.display;
      el.style.display = 'none';
      return () => { el.style.display = display; };
    });
    let files = row.files.slice();

    const drawFiles = () => {
      box.replaceChildren();
      box.style.display = files.length ? '' : 'none';
      files.forEach((file) => {
        const chip = clone('fb-edit-file');
        $('.fb-edit-file-name', chip).textContent = file.name;
        chip.title = 'Remove ' + file.name;
        chip.setAttribute('aria-label', 'Remove ' + file.name);
        chip.addEventListener('click', () => {
          files = files.filter((other) => other !== file);
          drawFiles();
          status.textContent = file.name + ' will be removed when you save.';
          text.focus();
        });
        box.append(chip);
      });
    };
    const addFiles = (more) => {
      if (!more.length) return;
      files = files.concat(more);
      drawFiles();
      status.textContent = '';
    };

    input.addEventListener('change', () => {
      const more = Array.from(input.files);
      input.value = '';
      addFiles(more);
    });
    dropZone($('.fb-edit-drop', editor), addFiles);

    cancel.addEventListener('click', () => {
      editing.delete(row.id);
      editor.remove();
      hidden.forEach((restore) => restore());
      $('.fb-edit', entry).focus();
    });

    editor.addEventListener('submit', async (event) => {
      event.preventDefault();
      const value = text.value.trim();
      if (!value && !files.length) {
        status.textContent = 'Write a prompt or keep at least one file.';
        text.focus();
        return;
      }
      save.disabled = cancel.disabled = true;
      status.textContent = 'Saving';
      try {
        const kept = files.slice();
        const found = await change(row.id, { text: value, files: kept });
        if (!found) {
          status.textContent = 'Not saved: this entry was deleted in another tab.';
          return;
        }
        editing.delete(row.id);
        if (row.files.some((file) => !kept.includes(file) && isOpen(file))) show(null);
        // Keep an open prompt in step with the edit
        if (isOpen(promptFile(row))) show(value ? promptFile(Object.assign({}, row, { text: value })) : null);
        await renderEntries();
        const fresh = $('.fb-list .fb-entry[data-entry="' + row.id + '"] .fb-edit');
        if (fresh) fresh.focus();
      } catch (error) {
        status.textContent = problem(error);
      } finally {
        save.disabled = cancel.disabled = false;
      }
    });

    text.value = row.text;
    drawFiles();
    entry.append(editor);
    editing.set(row.id, entry);
    text.focus();
  }

  // Workspaces
  async function renderEntries() {
    const rows = (await all('entries')).reverse();
    $$('.fb-list').forEach((list) => {
      const kind = list.dataset.kind;
      const mine = rows.filter((row) => row.kind === kind);
      $$('.fb-entry', list).forEach((el) => el.remove());
      $('.fb-empty', list).style.display = mine.length ? 'none' : 'block';
      const count = $('.fb-count[data-kind="' + kind + '"]');
      if (count) count.textContent = mine.length;
      mine.forEach((row) => {
        if (editing.has(row.id)) {
          list.append(editing.get(row.id));
          return;
        }
        const entry = clone('fb-entry');
        entry.dataset.entry = row.id;
        $('.fb-entry-date', entry).textContent = new Date(row.created).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
        const text = $('.fb-entry-text', entry);
        text.textContent = row.text;
        if (!row.text) text.style.display = 'none';
        const box = $('.fb-entry-files', entry);
        row.files.forEach((file) => {
          const button = clone('fb-file');
          $('.fb-file-name', button).textContent = file.name;
          button.title = 'Open on the Visual board';
          button.addEventListener('click', () => show(file, true));
          box.append(button);
        });
        if (!row.files.length) box.style.display = 'none';
        $('.fb-edit', entry).addEventListener('click', () => startEdit(entry, row));
        $('.fb-delete', entry).addEventListener('click', async () => {
          if (!window.confirm('Delete this ' + (KIND_NAMES[kind] || kind) + ' and its files from the board?')) return;
          await remove('entries', row.id);
          if (row.files.concat(promptFile(row)).some(isOpen)) show(null);
          renderEntries();
        });
        list.append(entry);
      });
    });
  }

  function dropZone(zone, onFiles) {
    zone.addEventListener('dragover', (event) => {
      event.preventDefault();
      zone.style.outline = '3px solid #FFD21F';
    });
    zone.addEventListener('dragleave', () => { zone.style.outline = ''; });
    zone.addEventListener('drop', (event) => {
      event.preventDefault();
      zone.style.outline = '';
      onFiles(Array.from(event.dataTransfer.files));
    });
  }
  // A missed drop must not replace the board with the file
  ['dragover', 'drop'].forEach((type) => document.addEventListener(type, (event) => event.preventDefault()));

  $$('form.fb-form').forEach((form) => {
    const kind = form.dataset.kind;
    const input = $('.fb-files', form);
    const label = $('.fb-drop-text', form);
    const prompt = $('.fb-prompt', form);
    const status = $('.fb-status', form);
    const save = $('.fb-save', form);
    let pending = [];
    const setFiles = (files) => {
      pending = files;
      label.textContent = files.length
        ? files.length + (files.length === 1 ? ' file ready: ' : ' files ready: ') + files.map((f) => f.name).join(', ')
        : DROP_TEXT;
      status.textContent = '';
    };
    input.addEventListener('change', () => setFiles(Array.from(input.files)));
    dropZone($('.fb-drop', form), (files) => { if (files.length) setFiles(files); });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const text = prompt.value.trim();
      if (!text && !pending.length) {
        status.textContent = 'Write a prompt or add a file first.';
        prompt.focus();
        return;
      }
      save.disabled = true;
      status.textContent = 'Saving';
      try {
        await add('entries', { kind, text, files: pending, created: Date.now() });
        form.reset();
        setFiles([]);
        await renderEntries();
        status.textContent = 'Saved.';
      } catch (error) {
        status.textContent = problem(error);
      }
      save.disabled = false;
    });
  });

  const refInput = $('.fb-ref-files');
  refInput.addEventListener('change', () => {
    const files = Array.from(refInput.files);
    refInput.value = '';
    addRefs(files);
  });
  dropZone($('.fb-reference'), addRefs);

  Promise.all([renderEntries(), renderRefs()]).catch((error) => {
    const note = $('.fb-note');
    if (note) note.textContent = problem(error);
  });
})();