// Splash window: version, tagline and status come in the query string (no bridge needed).
const q = new URLSearchParams(location.search);
const set = (id, v) => { if (v) document.getElementById(id).textContent = v; };
set('version', q.get('version') && `v${q.get('version')}`);
set('status', q.get('status'));
if (q.get('tag')) document.getElementById('tag').textContent = q.get('tag');

// About, opened from the menu: the versions and the website; a click (not on the link) or Esc closes it
if (q.get('about')) {
  document.documentElement.classList.add('about');
  document.getElementById('meta').hidden = false;
  set('versions', q.get('versions'));
  set('close', q.get('close'));
  const site = document.getElementById('site');
  if (q.get('site')) { site.href = q.get('site'); site.textContent = q.get('site').replace(/^https?:\/\//, ''); site.hidden = false; }
  document.addEventListener('click', (e) => { if (!e.target.closest('a')) window.close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.close(); });
}
