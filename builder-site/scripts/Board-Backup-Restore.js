(() => {
  const button = document.querySelector('.fb-restore-button');
  const input = document.querySelector('.fb-restore-file');
  const status = document.querySelector('.fb-backup-status');
  const download = document.querySelector('.fb-backup-button');
  if (!button || !input || !status) return;

  const KINDS = ['case', 'example', 'scenario', 'record', 'book'];
  const DONE_KEY = 'fb-restore-message';
  const DROP_TEXT = 'Drop files here or choose them';
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const fail = (code) => { throw new Error(code); };

  // The board reloads after a restore, so the result is shown on the next load
  try {
    const message = sessionStorage.getItem(DONE_KEY);
    if (message) {
      sessionStorage.removeItem(DONE_KEY);
      status.textContent = message;
      setTimeout(() => button.scrollIntoView({ block: 'center' }), 400);
    }
  } catch (error) { /* session storage is optional */ }

  // Same database as the Financial Board App script
  const openDb = () => new Promise((resolve, reject) => {
    const req = indexedDB.open('financial-board', 1);
    req.onupgradeneeded = () => {
      ['entries', 'refs'].forEach((name) => {
        req.result.createObjectStore(name, { keyPath: 'id', autoIncrement: true });
      });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  const viewOf = async (blob) => new DataView(await blob.arrayBuffer());

  // Returns a map of path to { method, packed, size, offset }
  async function readIndex(zip) {
    const tailStart = Math.max(0, zip.size - 65557);
    const tail = await viewOf(zip.slice(tailStart));
    let end = tail.byteLength - 22;
    while (end >= 0 && tail.getUint32(end, true) !== 0x06054B50) end--;
    if (end < 0) fail('not-zip');
    const count = tail.getUint16(end + 10, true);
    const size = tail.getUint32(end + 12, true);
    const start = tail.getUint32(end + 16, true);
    if (start + size > zip.size) fail('damaged');
    const view = await viewOf(zip.slice(start, start + size));
    const items = new Map();
    let at = 0;
    for (let i = 0; i < count; i++) {
      if (at + 46 > view.byteLength || view.getUint32(at, true) !== 0x02014B50) fail('damaged');
      const nameSize = view.getUint16(at + 28, true);
      const path = new TextDecoder().decode(new Uint8Array(view.buffer, at + 46, nameSize));
      items.set(path, {
        method: view.getUint16(at + 10, true),
        packed: view.getUint32(at + 20, true),
        size: view.getUint32(at + 24, true),
        offset: view.getUint32(at + 42, true),
      });
      at += 46 + nameSize + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    return items;
  }

  async function extract(zip, item) {
    if (!item) fail('damaged');
    const head = await viewOf(zip.slice(item.offset, item.offset + 30));
    if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034B50) fail('damaged');
    const start = item.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
    let blob = zip.slice(start, start + item.packed);
    // Backups are uncompressed, but one zipped again by hand is not
    if (item.method === 8) {
      blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    } else if (item.method !== 0) fail('damaged');
    if (blob.size !== item.size) fail('damaged');
    return blob;
  }

  async function readBackup(zip) {
    const items = await readIndex(zip);
    const jsonPath = Array.from(items.keys()).find((path) => path === 'entries.json' || path.endsWith('/entries.json'));
    if (!jsonPath) fail('not-backup');
    const folder = jsonPath.slice(0, -'entries.json'.length);
    let data;
    try {
      data = JSON.parse(await (await extract(zip, items.get(jsonPath))).text());
    } catch (error) {
      fail('damaged');
    }
    if (!data || data.app !== 'financial-board' || !Array.isArray(data.entries)) fail('not-backup');
    if (data.version !== 1) fail('version');

    const load = async (info) => new File(
      [await extract(zip, items.get(folder + info.path))],
      info.name,
      { type: info.type || '', lastModified: info.lastModified }
    );
    const entries = [];
    for (const row of data.entries) {
      const created = Date.parse(row.created);
      if (!KINDS.includes(row.kind) || Number.isNaN(created)) fail('damaged');
      const files = [];
      for (const info of row.files || []) files.push(await load(info));
      entries.push({ oldId: row.id, links: row.links || [], row: { kind: row.kind, text: row.text || '', files, created } });
    }
    const refs = [];
    for (const info of data.references || []) refs.push(await load(info));
    return { entries, refs };
  }

  // Text is left out: an entry edited since the backup is still the same entry
  const entryKey = (row) => JSON.stringify([row.kind, row.created]);
  const fileKey = (file) => JSON.stringify([file.name, file.size, file.lastModified]);

  // One transaction: either everything is restored or nothing changes
  const write = (db, backup) => new Promise((resolve, reject) => {
    const tx = db.transaction(['entries', 'refs'], 'readwrite');
    const entries = tx.objectStore('entries');
    const refs = tx.objectStore('refs');
    const result = { added: 0, skipped: 0, refs: 0 };
    const newIds = new Map();

    entries.getAll().onsuccess = (event) => {
      const known = new Map(event.target.result.map((row) => [entryKey(row), row.id]));
      backup.entries.forEach(({ oldId, row }) => {
        const existing = known.get(entryKey(row));
        if (existing !== undefined) {
          newIds.set(oldId, existing);
          result.skipped++;
          return;
        }
        result.added++;
        entries.add(row).onsuccess = (done) => newIds.set(oldId, done.target.result);
      });
      // Runs after every add above, when all new ids are known
      entries.getAll().onsuccess = (done) => {
        const rows = new Map(done.target.result.map((row) => [row.id, row]));
        backup.entries.forEach(({ oldId, links }) => {
          const row = rows.get(newIds.get(oldId));
          const ids = links.map((id) => newIds.get(id)).filter((id) => id !== undefined);
          if (!row || !ids.length) return;
          row.links = Array.from(new Set((row.links || []).concat(ids)));
          entries.put(row);
        });
      };
    };
    refs.getAll().onsuccess = (event) => {
      const known = new Set(event.target.result.map((row) => fileKey(row.file)));
      backup.refs.forEach((file) => {
        if (known.has(fileKey(file))) return;
        result.refs++;
        refs.add({ file });
      });
    };
    tx.oncomplete = () => resolve(result);
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('storage'));
  });

  const MESSAGES = {
    'not-zip': 'Not restored: that file is not a ZIP.',
    'not-backup': 'Not restored: that ZIP is not a Financial Board backup.',
    damaged: 'Not restored: the backup is damaged or a file is missing from it. Nothing was changed.',
    version: 'Not restored: that backup uses a format this board cannot read.',
  };

  const hasDraft = () => Boolean(document.querySelector('.fb-list .fb-editor'))
    || Array.from(document.querySelectorAll('form.fb-form')).some((form) =>
      form.querySelector('.fb-prompt').value.trim()
      || form.querySelector('.fb-drop-text').textContent.trim() !== DROP_TEXT);

  button.addEventListener('click', () => {
    if (hasDraft()) {
      status.textContent = 'You have an unsaved prompt, file or edit. Save or clear it first, because restoring reloads the board.';
      return;
    }
    input.click();
  });

  input.addEventListener('change', async () => {
    const zip = input.files[0];
    input.value = '';
    if (!zip) return;
    button.disabled = true;
    if (download) download.disabled = true;
    status.textContent = 'Restoring ' + zip.name;
    let db;
    try {
      const backup = await readBackup(zip);
      db = await openDb();
      const result = await write(db, backup);
      const message = 'Restored ' + plural(result.added, 'entry', 'entries') + ' and '
        + plural(result.refs, 'reference file', 'reference files') + '.'
        + (result.skipped ? ' ' + plural(result.skipped, 'entry was', 'entries were') + ' already here.' : '');
      status.textContent = message;
      if (hasDraft()) {
        status.textContent = message + ' Save what you are writing, then reload the page to see them.';
        return;
      }
      try { sessionStorage.setItem(DONE_KEY, message); } catch (error) { /* optional */ }
      location.reload();
    } catch (error) {
      status.textContent = (error && MESSAGES[error.message])
        || (error && error.name === 'QuotaExceededError'
          ? 'Not restored: this browser is out of storage space. Nothing was changed.'
          : 'Not restored: the browser could not read the file or write to its storage.');
    } finally {
      if (db) db.close();
      button.disabled = false;
      if (download) download.disabled = false;
    }
  });
})();