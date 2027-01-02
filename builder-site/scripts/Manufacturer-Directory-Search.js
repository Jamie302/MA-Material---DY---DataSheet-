(() => {
  const form = document.querySelector('form.dsma-dir-search');
  const input = document.getElementById('dsma-dir-q');
  if (!form || !input) return;
  const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const show = (el, on) => { if (el) el.style.display = on ? '' : 'none'; };
  const groups = Array.from(document.querySelectorAll('.dsma-dir-group')).map((el) => ({
    el,
    link: document.querySelector('.dsma-dir-letters a[href="#' + el.id + '"]'),
    rows: Array.from(el.querySelectorAll('.dsma-dir-row')).map((row) => ({
      el: row,
      text: plain(Array.from(row.children).slice(0, 4).map((cell) => cell.textContent).join(' '))
    }))
  }));
  const total = groups.reduce((sum, group) => sum + group.rows.length, 0);
  const count = document.querySelector('.dsma-dir-count');
  const empty = document.querySelector('.dsma-dir-empty');
  const labels = document.querySelector('.dsma-dir-labels');
  const letters = document.querySelector('.dsma-dir-letters');

  function filter() {
    const words = plain(input.value).split(' ').filter(Boolean);
    let found = 0;
    groups.forEach((group) => {
      let inGroup = 0;
      group.rows.forEach((row) => {
        const match = words.every((word) => row.text.includes(word));
        show(row.el, match);
        if (match) inGroup++;
      });
      show(group.el, inGroup > 0);
      show(group.link, inGroup > 0);
      found += inGroup;
    });
    show(labels, found > 0);
    show(letters, found > 0);
    if (empty) empty.style.display = found ? 'none' : 'block';
    if (count) count.textContent = words.length ? found + ' of ' + total + ' companies' : total + ' companies';
  }

  input.addEventListener('input', filter);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    filter();
    const target = document.getElementById('directory');
    if (target) target.scrollIntoView();
  });
  if (input.value) filter();
})();