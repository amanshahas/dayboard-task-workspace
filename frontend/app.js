const paths = {
  grid: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  circle: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  list: '<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 10h18"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  edit: '<path d="m4 20 4-1 12-12-4-4L4 15zM13 6l4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 10v7M14 10v7"/>',
  logout: '<path d="M10 4H5v16h5M13 8l4 4-4 4M8 12h9"/>',
  sort: '<path d="M8 4v16m-3-3 3 3 3-3M14 7h7M14 12h5M14 17h3"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 17h.01"/>'
};
const icon = (name, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
const mark = '<img class="brand-mark" src="/mark.svg" alt="" width="40" height="40">';
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const app = document.querySelector('#app');
const modal = document.querySelector('#modal');
const notice = document.querySelector('#notifications');
const state = { token: null, user: null, tasks: [], filter: 'all', search: '', sort: 'due', loading: false, busy: false };
let noticeTimer;
function notify(message, type = 'success') {
  if (modal.open && type === 'error') {
    const inline = modal.querySelector('.modal-error');
    if (inline) { inline.textContent = message; return; }
  }
  notice.innerHTML = `<div class="notice ${type}" role="status">${icon(type === 'error' ? 'alert' : 'circle')}<span>${escape(message)}</span><button class="icon-button" aria-label="Dismiss notification">${icon('close', 16)}</button></div>`;
  notice.querySelector('button').onclick = () => { notice.innerHTML = ''; };
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.innerHTML = ''; }, 6000);
}
async function api(path, options = {}) {
  const headers = { ...options.headers };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  if (options.body) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(`/api${path}`, { ...options, headers, signal: AbortSignal.timeout(15000) });
  } catch { throw new Error('Cannot reach the server. Check your connection and try again.'); }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && state.token && !path.startsWith('/auth/')) {
      signOut(false);
      notify('Your session expired. Please sign in again.', 'error');
    }
    throw new Error(data?.error || `Request failed (${response.status}). Please try again.`);
  }
  return data;
}
function navigate(path, replace = false) {
  if (location.pathname !== path) history[replace ? 'replaceState' : 'pushState']({}, '', path);
}
function signOut(show = true) {
  state.token = null; state.user = null; state.tasks = []; state.filter = 'all'; state.search = '';
  if (modal.open) modal.close();
  navigate('/login', true);
  renderAuth();
  if (show) notify('You have signed out.');
}
function route() {
  if (!state.token) {
    navigate('/login', true);
    renderAuth();
  } else {
    navigate('/dashboard', true);
    renderDashboard();
  }
}
window.addEventListener('popstate', route);
function renderAuth(mode = 'login') {
  const signup = mode === 'signup';
  app.innerHTML = `<main class="auth-layout">
    <section class="auth-story" aria-label="About Dayboard">
      <div class="brand">${mark}<span>Dayboard</span></div>
      <div class="story-content"><span class="eyebrow light">YOUR TASK WORKSPACE</span>
        <h1>Make room for<br>focused work.</h1>
        <p>Keep your tasks, deadlines and progress in one clear workspace.</p>
        <div class="story-art" aria-hidden="true"><div class="art-line"><i></i><b></b></div><div class="art-line"><i></i><b></b></div><div class="art-line"><i></i><b></b></div></div>
      </div>
      <span class="story-footer">DAYBOARD / WORKSPACE</span>
    </section>
    <section class="auth-form-wrap"><div class="auth-form">
      <span class="eyebrow">ACCOUNT ACCESS</span>
      <h2>${signup ? 'Create an account' : 'Welcome back'}</h2>
      <p class="muted">${signup ? 'Set up your personal task workspace.' : 'Sign in to open your task workspace.'}</p>
      <form id="auth-form">
        <label>Email address<input name="email" type="email" autocomplete="email" maxlength="254" required placeholder="you@example.com"></label>
        <label>Password<input name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" minlength="12" maxlength="128" required placeholder="At least 12 characters"></label>
        <button class="primary full" type="submit">${signup ? 'Create account' : 'Sign in'} <span aria-hidden="true">→</span></button>
      </form>
      <p class="switch-auth">${signup ? 'Already have an account?' : 'New to Dayboard?'} <button class="text-button" id="switch-auth">${signup ? 'Sign in' : 'Create an account'}</button></p>
    </div></section>
  </main>`;
  document.querySelector('#switch-auth').onclick = () => renderAuth(signup ? 'login' : 'signup');
  document.querySelector('#auth-form').onsubmit = async e => {
    e.preventDefault();
    const form = e.currentTarget, button = form.querySelector('button');
    const data = Object.fromEntries(new FormData(form));
    button.disabled = true; button.textContent = 'Please wait…';
    try {
      const result = await api(signup ? '/auth/signup' : '/auth/login', { method: 'POST', body: JSON.stringify(data) });
      state.token = result.token; state.user = result.user;
      state.filter = 'all'; state.search = '';
      navigate('/dashboard', true);
      await loadTasks();
    } catch (err) { notify(err.message, 'error'); }
    finally { button.disabled = false; button.textContent = signup ? 'Create account' : 'Sign in'; }
  };
}
const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
function formatDue(date) {
  return dateFormat.format(new Date(date + 'T12:00:00'));
}
function todayString() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function counts() {
  const completed = state.tasks.filter(t => t.isCompleted).length;
  return { all: state.tasks.length, progress: state.tasks.length - completed, completed };
}
async function loadTasks() {
  state.loading = true;
  renderDashboard();
  try {
    const data = await api('/tasks');
    if (state.token) state.tasks = data.tasks;
  } catch (err) { if (state.token) notify(err.message, 'error'); }
  finally { state.loading = false; if (state.token) renderDashboard(); }
}
function navItem(id, label, symbol, count) {
  return `<button class="nav-item ${state.filter === id ? 'active' : ''}" data-filter="${id}" ${state.filter === id ? 'aria-current="page"' : ''}>${icon(symbol)}<span>${label}</span><small>${count}</small></button>`;
}
function stat(label, count, symbol, color, detail) {
  return `<article class="stat"><div class="stat-top"><span class="stat-icon ${color}">${icon(symbol, 21)}</span><span class="stat-label">${label}</span></div><strong>${count}</strong><span class="stat-detail">${detail}</span></article>`;
}
function renderDashboard() {
  if (!state.user) return;
  const c = counts();
  const filterLabel = { all: 'Your tasks', progress: 'In progress', completed: 'Completed tasks' }[state.filter];
  app.innerHTML = `<div class="shell">
    <aside class="sidebar">
      <div class="brand">${mark}<span>Dayboard</span></div>
      <div class="side-label">WORKSPACE</div>
      <nav aria-label="Task views">
        ${navItem('all', 'All tasks', 'grid', c.all)}
        ${navItem('progress', 'In progress', 'clock', c.progress)}
        ${navItem('completed', 'Completed', 'circle', c.completed)}
      </nav>
      <div class="side-bottom">
        <div class="account"><span class="avatar">${escape(state.user.email[0].toUpperCase())}</span><div><b>Personal workspace</b><span title="${escape(state.user.email)}">${escape(state.user.email)}</span></div></div>
        <button class="signout" id="signout">${icon('logout', 18)} Sign out</button>
      </div>
    </aside>
    <main class="main">
      <header class="topbar"><div class="breadcrumb"><span>Workspace</span><i>/</i><b>Tasks</b></div>
        <span class="today">${icon('calendar', 17)} ${new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date())}</span>
      </header>
      <div class="content">
        <section class="page-heading"><div><span class="eyebrow">WORKSPACE OVERVIEW</span><h1>Task overview</h1><p>Track your work and keep every deadline in sight.</p></div>
          <button class="primary" id="new-task">${icon('plus', 19)} New task</button>
        </section>
        <section class="stats" aria-label="Task summary">
          ${stat('Total tasks', c.all, 'list', 'violet', 'Across your workspace')}
          ${stat('In progress', c.progress, 'clock', 'amber', 'Awaiting completion')}
          ${stat('Completed', c.completed, 'circle', 'mint', 'Finished tasks')}
        </section>
        <section class="tasks-section" aria-labelledby="tasks-title">
          <div class="section-heading"><div><span class="eyebrow">TASK BOARD</span><h2 id="tasks-title">${filterLabel}</h2></div>
            <div class="tools"><label class="search-box">${icon('search', 18)}<span class="sr-only">Search tasks</span><input id="search" type="search" placeholder="Search tasks" value="${escape(state.search)}"></label>
              <label class="sort-box">${icon('sort', 17)}<span class="sr-only">Sort tasks</span><select id="sort"><option value="due" ${state.sort === 'due' ? 'selected' : ''}>Due date</option><option value="title" ${state.sort === 'title' ? 'selected' : ''}>Title</option></select></label></div>
          </div>
          <div id="task-grid" class="task-grid" aria-live="polite"></div>
        </section>
      </div>
    </main>
  </div>`;
  document.querySelector('#signout').onclick = () => signOut();
  document.querySelector('#new-task').onclick = () => taskForm();
  document.querySelectorAll('[data-filter]').forEach(b => b.onclick = () => {
    state.filter = b.dataset.filter; state.search = ''; renderDashboard();
  });
  document.querySelector('#search').oninput = e => { state.search = e.target.value; renderCards(); };
  document.querySelector('#sort').onchange = e => { state.sort = e.target.value; renderCards(); };
  renderCards();
}
function renderCards() {
  const grid = document.querySelector('#task-grid');
  if (!grid) return;
  if (state.loading) {
    grid.innerHTML = Array.from({ length: 3 }, () => '<div class="skeleton" aria-label="Loading task"><i></i><i></i><i></i></div>').join('');
    return;
  }
  const q = state.search.trim().toLowerCase();
  const tasks = state.tasks.filter(t => (state.filter === 'all' || (state.filter === 'completed') === t.isCompleted)
    && (!q || (t.title + ' ' + t.description).toLowerCase().includes(q)))
    .sort((a,b) => state.sort === 'title' ? a.title.localeCompare(b.title) : a.dueDate.localeCompare(b.dueDate));
  if (!tasks.length) {
    grid.innerHTML = `<div class="empty"><span class="stat-icon violet">${icon('list')}</span><h3>${q ? 'No matching tasks' : 'No tasks here yet'}</h3><p>${q ? 'Try a different search.' : 'Create a task or choose another view.'}</p></div>`;
    return;
  }
  grid.innerHTML = tasks.map(t => {
    const overdue = !t.isCompleted && t.dueDate < todayString();
    return `<article class="task-card ${t.isCompleted ? 'done' : ''}">
      <div class="card-top"><span class="status ${t.isCompleted ? 'complete' : 'pending'}"><i></i>${t.isCompleted ? 'Completed' : 'In progress'}</span>
        <div class="card-actions">
          <button class="icon-button" data-edit="${t.id}" aria-label="Edit ${escape(t.title)}" title="Edit task">${icon('edit', 17)}</button>
          <button class="icon-button danger-icon" data-delete="${t.id}" aria-label="Delete ${escape(t.title)}" title="Delete task">${icon('trash', 17)}</button>
        </div>
      </div>
      <h3>${escape(t.title)}</h3><p class="description">${escape(t.description || 'No description added.')}</p>
      <div class="card-footer"><span class="due ${overdue ? 'overdue' : ''}">${icon('calendar', 16)} ${overdue ? 'Overdue · ' : 'Due ' }${formatDue(t.dueDate)}</span>
        <label class="complete-control"><input type="checkbox" data-toggle="${t.id}" ${t.isCompleted ? 'checked' : ''}><span>Done</span></label>
      </div>
    </article>`;
  }).join('');
  grid.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => taskForm(state.tasks.find(t => t.id === b.dataset.edit)));
  grid.querySelectorAll('[data-delete]').forEach(b => b.onclick = () => confirmDelete(state.tasks.find(t => t.id === b.dataset.delete)));
  grid.querySelectorAll('[data-toggle]').forEach(b => b.onchange = async () => {
    const task = state.tasks.find(t => t.id === b.dataset.toggle);
    b.disabled = true;
    try {
      const data = await api(`/tasks/${task.id}`, { method: 'PATCH', body: JSON.stringify({ isCompleted: b.checked }) });
      replaceTask(data.task); renderDashboard(); notify(data.task.isCompleted ? 'Task completed.' : 'Task moved to in progress.');
    } catch (err) { b.checked = task.isCompleted; b.disabled = false; notify(err.message, 'error'); }
  });
}
function replaceTask(task) {
  state.tasks = state.tasks.map(t => t.id === task.id ? task : t);
}
function openModal(html) {
  modal.innerHTML = html + '<p class="modal-error" role="alert"></p>';
  modal.querySelector('[data-close]').onclick = () => modal.close();
  modal.showModal();
}
function modalHeader(title) {
  return `<div class="modal-header"><h2 id="modal-title">${title}</h2><button class="icon-button" data-close aria-label="Close dialog">${icon('close')}</button></div>`;
}
function taskForm(task) {
  openModal(`${modalHeader(task ? 'Edit task' : 'New task')}
    <form id="task-form">
      <label>Task title<input name="title" required maxlength="120" value="${escape(task?.title || '')}" placeholder="What needs to be done?"></label>
      <label>Description<textarea name="description" maxlength="1000" rows="4" placeholder="Add details">${escape(task?.description || '')}</textarea></label>
      <label>Due date<input name="dueDate" type="date" required value="${escape(task?.dueDate || todayString())}"></label>
      <div class="modal-actions"><button type="button" class="secondary" id="cancel">Cancel</button><button class="primary" type="submit">${task ? 'Save changes' : 'Create task'}</button></div>
    </form>`);
  modal.querySelector('#cancel').onclick = () => modal.close();
  modal.querySelector('input').focus();
  modal.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const form = e.currentTarget, button = form.querySelector('[type=submit]');
    const data = Object.fromEntries(new FormData(form));
    button.disabled = true; button.textContent = 'Saving…';
    try {
      const result = await api(task ? `/tasks/${task.id}` : '/tasks', { method: task ? 'PATCH' : 'POST', body: JSON.stringify(data) });
      if (task) replaceTask(result.task); else state.tasks.push(result.task);
      modal.close(); renderDashboard(); notify(task ? 'Task updated.' : 'Task created.');
    } catch (err) { notify(err.message, 'error'); }
    finally { button.disabled = false; button.textContent = task ? 'Save changes' : 'Create task'; }
  };
}
function confirmDelete(task) {
  openModal(`${modalHeader('Delete task?')}<p class="muted">Delete “${escape(task.title)}”? This cannot be undone.</p>
    <div class="modal-actions"><button class="secondary" id="cancel">Cancel</button><button class="destructive" id="confirm">Delete task</button></div>`);
  modal.querySelector('#cancel').onclick = () => modal.close();
  modal.querySelector('#confirm').onclick = async e => {
    const button = e.currentTarget; button.disabled = true; button.textContent = 'Deleting…';
    try {
      await api(`/tasks/${task.id}`, { method: 'DELETE' });
      state.tasks = state.tasks.filter(t => t.id !== task.id);
      modal.close(); renderDashboard(); notify('Task deleted.');
    } catch (err) { notify(err.message, 'error'); }
    finally { button.disabled = false; button.textContent = 'Delete task'; }
  };
}
route();
