(() => {
  const maps = Array.from(document.querySelectorAll('.fb-map'));
  const proto = document.querySelector('.fb-prototypes .fb-node-item');
  const viewProto = document.querySelector('.fb-prototypes .fb-node-view');
  if (!maps.length || !proto || !viewProto) return;

  // Ledgers are stored under the key 'book'. Each record keeps its ledger ids in `links`.
  const NS = 'http://www.w3.org/2000/svg';
  let records = [];
  let ledgers = [];

  // Same database as the Financial Board App script
  let dbPromise;
  const openDb = () => {
    dbPromise = dbPromise || new Promise((resolve, reject) => {
      const req = indexedDB.open('financial-board', 1);
      req.onupgradeneeded = () => {
        ['entries', 'refs'].forEach((name) => {
          req.result.createObjectStore(name, { keyPath: 'id', autoIncrement: true });
        });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  };
  async function readEntries() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const req = db.transaction('entries', 'readonly').objectStore('entries').getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function toggleLink(recordId, ledgerId) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('entries', 'readwrite');
      const store = tx.objectStore('entries');
      let links = [];
      const req = store.get(recordId);
      req.onsuccess = () => {
        const row = req.result;
        if (!row) return;
        links = row.links || [];
        links = links.includes(ledgerId) ? links.filter((id) => id !== ledgerId) : links.concat(ledgerId);
        row.links = links;
        store.put(row);
      };
      tx.oncomplete = () => resolve(links);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  }

  const linked = (a, b) => {
    const record = a.kind === 'record' ? a : b;
    const ledger = a.kind === 'record' ? b : a;
    return (record.links || []).includes(ledger.id);
  };
  const others = (row) => (row.kind === 'record' ? ledgers : records);
  const titleOf = (row) => row.text || row.files.map((file) => file.name).join(', ');

  const views = maps.map((map) => {
    const board = map.querySelector('.fb-map-board');
    const hint = map.querySelector('.fb-map-hint');
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;';
    board.append(svg);
    const view = { map, board, hint, svg, help: hint.textContent, selected: null, nodes: [] };

    const section = map.closest('.fb-space');
    const list = section.querySelector('.fb-list');
    const tabs = Array.from(section.querySelectorAll('.fb-view'));
    const choose = (name) => {
      list.style.display = name === 'list' ? '' : 'none';
      map.style.display = name === 'map' ? 'block' : 'none';
      tabs.forEach((tab) => {
        const on = tab.dataset.view === name;
        tab.setAttribute('aria-pressed', String(on));
        tab.style.backgroundColor = on ? 'var(--dsma-ink)' : '';
        tab.style.color = on ? 'var(--dsma-paper)' : '';
      });
      paint(view);
    };
    tabs.forEach((tab) => tab.addEventListener('click', () => choose(tab.dataset.view)));
    view.choose = choose;
    new ResizeObserver(() => drawLines(view)).observe(board);
    return view;
  });

  function drawLines(view) {
    view.svg.replaceChildren();
    const box = view.board.getBoundingClientRect();
    if (!box.width) return;
    const own = view.map.dataset.kind;
    const left = view.nodes.filter((node) => node.row.kind === own);
    const right = view.nodes.filter((node) => node.row.kind !== own);
    left.forEach((a) => right.forEach((b) => {
      if (!linked(a.row, b.row)) return;
      const from = a.el.getBoundingClientRect();
      const to = b.el.getBoundingClientRect();
      const x1 = from.right - box.left;
      const y1 = from.top + from.height / 2 - box.top;
      const x2 = to.left - box.left;
      const y2 = to.top + to.height / 2 - box.top;
      const mid = (x1 + x2) / 2;
      const active = a.row.id === view.selected || b.row.id === view.selected;
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', `M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`);
      path.style.fill = 'none';
      path.style.stroke = active ? 'var(--dsma-link)' : 'var(--dsma-muted)';
      path.style.strokeWidth = active ? '3' : '1.5';
      path.style.opacity = view.selected === null || active ? '1' : '.35';
      view.svg.append(path);
    }));
  }

  function paint(view) {
    const chosen = view.nodes.find((node) => node.row.id === view.selected);
    view.nodes.forEach(({ el, row }) => {
      const on = row.id === view.selected;
      const joined = Boolean(chosen) && chosen.row.kind !== row.kind && linked(chosen.row, row);
      const count = others(row).filter((other) => linked(row, other)).length;
      el.setAttribute('aria-pressed', String(on || joined));
      el.style.backgroundColor = on ? 'var(--dsma-yellow)' : '';
      el.style.color = on ? '#14123A' : '';
      el.style.borderColor = joined ? 'var(--dsma-link)' : '';
      el.querySelector('.fb-node-meta').textContent =
        new Date(row.created).toLocaleDateString([], { dateStyle: 'medium' }) + ', '
        + (count ? count + (count === 1 ? ' link' : ' links') : 'not linked');
    });
    drawLines(view);
  }

  async function pick(view, row) {
    const chosen = view.nodes.find((node) => node.row.id === view.selected);
    if (!chosen || chosen.row.kind === row.kind) {
      view.selected = chosen && chosen.row.id === row.id ? null : row.id;
      view.hint.textContent = view.help;
      paint(view);
      return;
    }
    const record = row.kind === 'record' ? row : chosen.row;
    const ledger = row.kind === 'record' ? chosen.row : row;
    try {
      record.links = await toggleLink(record.id, ledger.id);
      view.hint.textContent = record.links.includes(ledger.id) ? 'Linked and saved.' : 'Link removed.';
      views.forEach(paint);
    } catch (error) {
      view.hint.textContent = 'Link not saved: this browser could not write to its storage.';
    }
  }

  // The Financial Board App script listens for this and opens it on the Visual board
  function viewButton(row, file) {
    const button = viewProto.cloneNode(true);
    const label = 'View ' + (file ? file.name : 'prompt');
    button.querySelector('.fb-node-view-name').textContent = label;
    button.title = label + ' on the Visual board';
    button.addEventListener('click', () => {
      document.dispatchEvent(new CustomEvent('fb:view', { detail: { row, file } }));
    });
    return button;
  }

  function build(view) {
    view.nodes = [];
    view.map.querySelectorAll('.fb-map-items').forEach((box) => {
      box.replaceChildren();
      const isRecord = box.dataset.kind === 'record';
      const rows = isRecord ? records : ledgers;
      rows.forEach((row) => {
        const item = proto.cloneNode(true);
        const el = item.querySelector('.fb-node');
        const buttons = item.querySelector('.fb-node-views');
        el.querySelector('.fb-node-title').textContent = titleOf(row);
        el.title = titleOf(row);
        el.addEventListener('click', () => pick(view, row));
        row.files.forEach((file) => buttons.append(viewButton(row, file)));
        if (row.text) buttons.append(viewButton(row));
        box.append(item);
        view.nodes.push({ el, row });
      });
      if (!rows.length) {
        const empty = document.createElement('p');
        empty.textContent = isRecord ? 'No records saved yet.' : 'No ledgers saved yet.';
        empty.style.cssText = 'margin:0;font-size:16px;line-height:1.5;color:var(--dsma-muted);';
        box.append(empty);
      }
    });
    if (!view.nodes.some((node) => node.row.id === view.selected)) view.selected = null;
    paint(view);
  }

  async function refresh() {
    try {
      const rows = (await readEntries()).reverse();
      records = rows.filter((row) => row.kind === 'record');
      ledgers = rows.filter((row) => row.kind === 'book');
      views.forEach(build);
    } catch (error) {
      views.forEach((view) => { view.hint.textContent = 'The map could not load: this browser is blocking storage.'; });
    }
  }

  // The app script redraws these lists after every save and delete
  let timer;
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 50);
  });
  views.forEach((view) => {
    observer.observe(view.map.closest('.fb-space').querySelector('.fb-list'), { childList: true });
    view.choose('list');
  });
  refresh();
})();