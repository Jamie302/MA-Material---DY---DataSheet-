(() => {
  const button = document.querySelector('.fb-backup-button');
  const status = document.querySelector('.fb-backup-status');
  if (!button || !status) return;

  // General Ledger entries are stored under the key 'book'
  const KIND_NAMES = { book: 'general ledger' };
  const nameOf = (kind) => KIND_NAMES[kind] || kind;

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
  const readAll = (db, store) => new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  const table = new Uint32Array(256).map((_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xEDB88320 : n >>> 1;
    return n;
  });
  async function checksum(blob) {
    const step = 8 * 1024 * 1024;
    let crc = 0xFFFFFFFF;
    for (let at = 0; at < blob.size; at += step) {
      const bytes = new Uint8Array(await blob.slice(at, at + step).arrayBuffer());
      for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  // Each field is [byte size, value]
  function pack(fields) {
    const view = new DataView(new ArrayBuffer(fields.reduce((sum, f) => sum + f[0], 0)));
    let at = 0;
    fields.forEach(([size, value]) => {
      if (size === 2) view.setUint16(at, value, true);
      else view.setUint32(at, value, true);
      at += size;
    });
    return view.buffer;
  }

  // Uncompressed ZIP with UTF-8 names
  async function zip(items) {
    const total = items.reduce((sum, item) => sum + item.blob.size + 1024, 0);
    if (total > 0xFFFFFFFF || items.length > 65535) throw new Error('too-large');
    const now = new Date();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const body = [];
    const index = [];
    let offset = 0;
    let indexSize = 0;
    for (const { path, blob } of items) {
      const name = new TextEncoder().encode(path);
      const shared = [[2, 20], [2, 0x0800], [2, 0], [2, time], [2, date],
        [4, await checksum(blob)], [4, blob.size], [4, blob.size], [2, name.length], [2, 0]];
      body.push(pack([[4, 0x04034B50], ...shared]), name, blob);
      index.push(pack([[4, 0x02014B50], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), name);
      offset += 30 + name.length + blob.size;
      indexSize += 46 + name.length;
    }
    const end = pack([[4, 0x06054B50], [2, 0], [2, 0], [2, items.length], [2, items.length], [4, indexSize], [4, offset], [2, 0]]);
    return new Blob([...body, ...index, end], { type: 'application/zip' });
  }

  const safe = (name) => name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(-120);
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

  button.addEventListener('click', async () => {
    button.disabled = true;
    status.textContent = 'Preparing backup';
    let db;
    try {
      db = await openDb();
      const [entries, refs] = await Promise.all([readAll(db, 'entries'), readAll(db, 'refs')]);
      if (!entries.length && !refs.length) {
        status.textContent = 'Nothing to back up yet. Save an entry first.';
        return;
      }
      const files = [];
      const keep = (file, folder, i) => {
        const path = folder + '/' + (i + 1) + '-' + safe(file.name);
        files.push({ path, blob: file });
        return { name: file.name, type: file.type, size: file.size, lastModified: file.lastModified, path };
      };
      const savedEntries = entries.map((row) => ({
        id: row.id,
        kind: row.kind,
        created: new Date(row.created).toISOString(),
        text: row.text,
        // Ids of the ledgers a record is mapped to, without deleted ones
        links: (row.links || []).filter((id) => entries.some((other) => other.id === id)),
        files: row.files.map((file, i) => keep(file, 'files/' + nameOf(row.kind).replace(/ /g, '-') + '-' + row.id, i)),
      }));
      const references = refs.map((row, i) => keep(row.file, 'references', i));
      const json = JSON.stringify({ app: 'financial-board', version: 1, exported: new Date().toISOString(), entries: savedEntries, references }, null, 2);
      const text = savedEntries.map((row) => [
        nameOf(row.kind).toUpperCase() + ' ' + row.id + ', ' + new Date(row.created).toLocaleString(),
        row.text,
        ...row.links.map((id) => 'Linked to: general ledger ' + id),
        ...row.files.map((file) => 'File: ' + file.path),
      ].filter(Boolean).join('\r\n')).join('\r\n\r\n');
      const backup = await zip([
        { path: 'entries.json', blob: new Blob([json]) },
        { path: 'entries.txt', blob: new Blob(['\uFEFF' + text]) },
        ...files,
      ]);
      const day = new Date();
      const stamp = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
      const url = URL.createObjectURL(backup);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'financial-board-' + stamp + '.zip';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      status.textContent = 'Backup ready: ' + plural(entries.length, 'entry', 'entries') + ' and ' + plural(files.length, 'file', 'files') + '. Check your downloads.';
    } catch (error) {
      status.textContent = error && error.message === 'too-large'
        ? 'Backup not made: your files add up to more than 4 GB.'
        : 'Backup not made: the browser could not read your saved files.';
    } finally {
      if (db) db.close();
      button.disabled = false;
    }
  });
})();