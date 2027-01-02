(() => {
  const stage = document.querySelector('.fb-stage');
  const viewer = document.querySelector('.fb-viewer');
  const bar = document.querySelector('.fb-zoom');
  if (!stage || !viewer || !bar) return;

  const zoomOut = bar.querySelector('.fb-zoom-out');
  const zoomIn = bar.querySelector('.fb-zoom-in');
  const reset = bar.querySelector('.fb-zoom-reset');
  const level = bar.querySelector('.fb-zoom-level');
  // 1 fits the whole image on the board
  const MIN = 1;
  const MAX = 6;
  const STEP = 0.5;
  let img = null;
  let zoom = 1;

  // x and y are the point in the stage that stays still while zooming
  function setZoom(next, x = stage.clientWidth / 2, y = stage.clientHeight / 2) {
    if (!img) return;
    next = Math.min(MAX, Math.max(MIN, next));
    const ratio = next / zoom;
    const left = (stage.scrollLeft + x) * ratio - x;
    const top = (stage.scrollTop + y) * ratio - y;
    zoom = next;
    img.style.width = img.style.height = zoom * 100 + '%';
    img.style.cursor = zoom > 1 ? 'grab' : '';
    stage.scrollLeft = left;
    stage.scrollTop = top;
    level.textContent = zoom === 1 ? 'Fit' : Math.round(zoom * 100) + '%';
    [[zoomOut, zoom <= MIN], [zoomIn, zoom >= MAX]].forEach(([button, off]) => {
      button.setAttribute('aria-disabled', String(off));
      button.style.opacity = off ? '.45' : '';
    });
  }

  function dragToPan(event) {
    if (event.pointerType !== 'mouse' || event.button !== 0 || zoom === 1) return;
    event.preventDefault();
    const el = event.currentTarget;
    const start = { x: event.clientX, y: event.clientY, left: stage.scrollLeft, top: stage.scrollTop };
    const move = (e) => {
      stage.scrollLeft = start.left - (e.clientX - start.x);
      stage.scrollTop = start.top - (e.clientY - start.y);
    };
    const stop = () => {
      el.removeEventListener('pointermove', move);
      el.style.cursor = zoom > 1 ? 'grab' : '';
    };
    el.setPointerCapture(event.pointerId);
    el.style.cursor = 'grabbing';
    el.addEventListener('pointermove', move);
    el.addEventListener('lostpointercapture', stop, { once: true });
  }

  // The Financial Board App script replaces the viewer's content for each file
  function sync() {
    img = viewer.querySelector(':scope > img');
    bar.style.display = img ? 'flex' : 'none';
    zoom = 1;
    stage.scrollLeft = stage.scrollTop = 0;
    if (!img) return;
    img.draggable = false;
    img.style.right = img.style.bottom = 'auto';
    img.style.maxWidth = img.style.maxHeight = 'none';
    img.addEventListener('pointerdown', dragToPan);
    setZoom(1);
  }

  zoomOut.addEventListener('click', () => setZoom(zoom - STEP));
  zoomIn.addEventListener('click', () => setZoom(zoom + STEP));
  reset.addEventListener('click', () => setZoom(1));

  // Ctrl or Cmd with the wheel, and trackpad pinch
  stage.addEventListener('wheel', (event) => {
    if (!img || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    const box = stage.getBoundingClientRect();
    const delta = Math.max(-50, Math.min(50, event.deltaY));
    setZoom(zoom * Math.exp(-delta * 0.006), event.clientX - box.left, event.clientY - box.top);
  }, { passive: false });

  new MutationObserver(sync).observe(viewer, { childList: true });
  sync();
})();