(() => {
  const form = document.querySelector('.fb-github');
  const download = document.querySelector('.fb-backup-button');
  const backupStatus = document.querySelector('.fb-backup-status');
  if (!form || !download || !backupStatus) return;

  const input = form.querySelector('.fb-github-repo');
  const button = form.querySelector('.fb-github-button');
  const status = form.querySelector('.fb-github-status');
  const link = form.querySelector('.fb-github-link');
  const KEY = 'fb-github-repo';

  // Only the repository name is remembered. No token is asked for or stored.
  try { input.value = localStorage.getItem(KEY) || ''; } catch (error) { /* optional */ }

  const repoName = () => input.value.trim()
    .replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/, '');

  // GitHub only answers anonymous requests for public repositories
  async function isPublic(repo) {
    try {
      const response = await fetch('https://api.github.com/repos/' + repo, { cache: 'no-store' });
      if (response.ok) return true;
      return response.status === 404 ? false : null;
    } catch (error) {
      return null;
    }
  }

  // The Board Backup Download script disables its button while it works
  const makeBackup = () => new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      if (download.disabled) return;
      observer.disconnect();
      resolve(backupStatus.textContent);
    });
    observer.observe(download, { attributes: true, attributeFilter: ['disabled'] });
    download.click();
  });

  input.addEventListener('input', () => {
    link.style.display = 'none';
    status.textContent = '';
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    link.style.display = 'none';
    const repo = repoName();
    if (!/^[\w-]+\/[\w.-]+$/.test(repo)) {
      status.textContent = 'Enter the repository as owner/name.';
      input.focus();
      return;
    }
    if (download.disabled) {
      status.textContent = 'Wait for the current backup or restore to finish.';
      return;
    }
    button.disabled = input.disabled = true;
    status.textContent = 'Checking the repository';
    try {
      const open = await isPublic(repo);
      if (open) {
        status.textContent = 'Stopped: ' + repo + ' is public, so anyone could read your files. Use a private repository.';
        return;
      }
      if (download.disabled) {
        status.textContent = 'Wait for the current backup or restore to finish.';
        return;
      }
      status.textContent = 'Preparing backup';
      const result = await makeBackup();
      if (!result.startsWith('Backup ready')) {
        status.textContent = result;
        return;
      }
      try { localStorage.setItem(KEY, repo); } catch (error) { /* optional */ }
      link.href = 'https://github.com/' + repo + '/upload/main';
      link.style.display = 'inline-flex';
      status.textContent = 'The ZIP is in your downloads, not on GitHub yet. Open the upload page, drop it in and commit.'
        + (open === null ? ' I could not check whether the repository is private, so check that first.' : '');
    } finally {
      button.disabled = input.disabled = false;
    }
  });
})();