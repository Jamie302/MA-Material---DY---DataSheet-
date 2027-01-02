(() => {
  const board = document.querySelector('.fb-reference');
  const button = document.querySelector('.fb-full');
  if (!board || !button) return;

  const enterIcon = button.querySelector('.fb-full-enter');
  const exitIcon = button.querySelector('.fb-full-exit');
  const label = button.querySelector('.fb-full-label');
  // Used where the browser has no full screen mode for page sections, such as iPhone
  const COVER = {
    position: 'fixed', inset: '0', width: '100%', height: '100dvh',
    'min-height': '0', 'z-index': '100',
  };
  let covering = false;

  const active = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  const isFull = () => covering || active() === board;

  function sync() {
    const on = isFull();
    const text = on ? 'Exit full screen' : 'Full screen';
    enterIcon.style.display = on ? 'none' : 'inline-flex';
    exitIcon.style.display = on ? 'inline-flex' : 'none';
    label.textContent = text;
    button.setAttribute('aria-label', text);
    button.title = text;
  }

  function cover(on) {
    covering = on;
    Object.entries(COVER).forEach(([name, value]) => {
      if (on) board.style.setProperty(name, value);
      else board.style.removeProperty(name);
    });
    document.documentElement.style.overflow = on ? 'hidden' : '';
    sync();
  }

  button.addEventListener('click', async () => {
    if (covering) return cover(false);
    if (active() === board) {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      return;
    }
    const request = board.requestFullscreen || board.webkitRequestFullscreen;
    if (!request) return cover(true);
    try {
      await request.call(board);
    } catch (error) {
      cover(true);
    }
  });

  // The browser handles Escape itself in real full screen
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && covering) cover(false);
  });
  ['fullscreenchange', 'webkitfullscreenchange'].forEach((type) => document.addEventListener(type, sync));
  sync();
})();