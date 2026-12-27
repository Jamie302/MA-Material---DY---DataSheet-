(() => {
  const form = document.querySelector('form.dsma-upload-form');
  if (!form) return;
  const status = document.querySelector('.dsma-upload-status');
  const button = form.querySelector('button[type="submit"]');
  const say = (text) => { if (status) status.textContent = text; };
  let token;

  async function getToken() {
    if (token) return token;
    token = window.csrf_token || (window.frappe && window.frappe.csrf_token) || '';
    if (!token || token === 'None') {
      const res = await fetch('/app', { credentials: 'same-origin' });
      const match = (await res.text()).match(/csrf_token\s*=\s*["']([^"']+)["']/);
      token = match ? match[1] : '';
    }
    return token;
  }

  async function send(method, body) {
    const headers = { Accept: 'application/json', 'X-Frappe-CSRF-Token': await getToken() };
    if (!(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    const res = await fetch('/api/method/' + method, { method: 'POST', credentials: 'same-origin', headers, body });
    if (res.ok) return (await res.json()).message;
    if (res.status === 401 || res.status === 403) throw new Error('your account is not allowed to upload, or you were signed out');
    if (res.status === 413) throw new Error('the file is larger than this site allows');
    let detail = '';
    try {
      const reply = await res.json();
      detail = JSON.parse(JSON.parse(reply._server_messages)[0]).message.replace(/<[^>]*>/g, '');
    } catch (e) { /* no readable message */ }
    throw new Error(detail || 'the server answered with error ' + res.status);
  }

  const slugify = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'sheet';

  async function freeSlug(title) {
    const base = slugify(title);
    const found = await send('frappe.client.get_list', {
      doctype: 'Builder Collection Entry',
      filters: { collection: 'Collection Datasheets', slug: ['like', base + '%'] },
      fields: ['slug'],
      limit_page_length: 0
    });
    const taken = new Set((found || []).map((row) => row.slug));
    let slug = base;
    for (let n = 2; taken.has(slug); n++) slug = base + '-' + n;
    return slug;
  }

  async function uploadOne(file, title, details) {
    const head = await file.slice(0, 1024).text();
    if (!head.includes('%PDF-')) throw new Error('this is not a PDF');
    const slug = await freeSlug(title);
    const body = new FormData();
    body.append('file', file, file.name);
    body.append('is_private', '0');
    const saved = await send('upload_file', body);
    await send('frappe.client.insert', {
      doc: {
        doctype: 'Builder Collection Entry',
        collection: 'Collection Datasheets',
        title: title,
        slug: slug,
        published: 1,
        data: JSON.stringify(Object.assign({}, details, { pdf_link: saved.file_url }))
      }
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const files = Array.from(form.elements.files.files);
    if (!files.length) return say('Choose at least one PDF.');
    const typed = form.elements.title.value.trim();
    const details = {
      manufacturer: form.elements.manufacturer.value.trim(),
      category: form.elements.category.value,
      material_type: form.elements.material_type.value,
      description: form.elements.description.value.trim()
    };
    button.disabled = true;
    const failed = [];
    let done = 0;
    for (const [i, file] of files.entries()) {
      say('Uploading ' + (i + 1) + ' of ' + files.length + ': ' + file.name);
      const title = (files.length === 1 && typed) || file.name.replace(/\.pdf$/i, '').trim();
      try {
        await uploadOne(file, title, details);
        done++;
      } catch (error) {
        failed.push(file.name + ' (' + error.message + ')');
      }
    }
    button.disabled = false;
    if (failed.length) {
      say(done + ' uploaded. Not uploaded: ' + failed.join('; '));
      return;
    }
    form.reset();
    say(done === 1 ? 'Uploaded. Refreshing the list.' : done + ' sheets uploaded. Refreshing the list.');
    setTimeout(() => {
      history.replaceState(null, '', location.pathname + '#results');
      location.reload();
    }, 900);
  });
})();