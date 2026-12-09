(() => {
  const app = document.getElementById('app');
  let csrfToken = '';
  let session = { authenticated: false };

  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);

  async function api(path, options = {}) {
    const headers = { Accept: 'application/json', ...(options.headers || {}) };
    if (options.body) {
      headers['Content-Type'] = 'application/json';
      headers['X-CSRFToken'] = csrfToken;
    }
    const response = await fetch(`/api/${path}`, {
      credentials: 'same-origin', ...options, headers,
    });
    let data = {};
    try { data = await response.json(); } catch (_) { /* a server error may not be JSON */ }
    if (!response.ok) {
      if (response.status === 401) {
        session.authenticated = false;
        if (!location.hash.startsWith('#/login')) location.hash = '/login';
      }
      throw new Error(data.error || `Request failed (${response.status}).`);
    }
    return data;
  }

  const shell = (content, active = '') => `
    <header class="topbar">
      <a class="brand" href="#/dashboard">CorpGear Hub</a>
      <nav class="nav" aria-label="Main navigation">
        <a href="#/dashboard" ${active === 'dashboard' ? 'aria-current="page"' : ''}>Dashboard</a>
        <a href="#/assets" ${active === 'assets' ? 'aria-current="page"' : ''}>Assets</a>
        <a href="#/employees" ${active === 'employees' ? 'aria-current="page"' : ''}>Employees</a>
        <a href="#/assign">Assign / register</a>
        <button id="logout-button" type="button">Sign out</button>
      </nav>
    </header>${content}`;

  const errorBox = (error) => `<div class="notice error" role="alert">${escapeHtml(error.message || error)}</div>`;
  const dateText = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString() : '—';
  function daysUntil(value) {
    const [year, month, day] = value.split('-').map(Number);
    const now = new Date();
    return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  }
  function warranty(asset) {
    const days = daysUntil(asset.warranty_expiry);
    const label = days < 0 ? 'Expired' : days === 0 ? 'Due today' : days <= 30 ? `Due in ${days} day${days === 1 ? '' : 's'}` : 'In coverage';
    return `<span class="badge ${days <= 30 ? 'warn' : ''}">${label}</span>`;
  }

  function table(rows, showAction = true) {
    if (!rows.length) return '<div class="empty">No assets to show.</div>';
    return `<div class="table-wrap"><table><thead><tr><th>Tag</th><th>Device</th><th>Employee</th><th>Office</th><th>Purchase</th><th>Warranty</th><th>Status</th>${showAction ? '<th>Action</th>' : ''}</tr></thead><tbody>${rows.map((a) => `
      <tr><td><strong>${escapeHtml(a.tag)}</strong></td><td>${escapeHtml(a.manufacturer)} ${escapeHtml(a.model)}<br><span class="muted">${escapeHtml(a.device_type)}</span></td>
      <td>${a.employee ? escapeHtml(a.employee_name) : '<span class="muted">In storage</span>'}</td><td>${escapeHtml(a.office || '—')}</td>
      <td>${dateText(a.purchase_date)}</td><td>${dateText(a.warranty_expiry)}<br>${warranty(a)}</td>
      <td><span class="badge">${a.employee ? 'Assigned' : 'In storage'}</span></td>${showAction ? `<td><a href="#/assign?id=${a.id}">${a.employee ? 'Reassign' : 'Assign'}</a></td>` : ''}</tr>`).join('')}</tbody></table></div>`;
  }

  function bindLogout() {
    document.getElementById('logout-button')?.addEventListener('click', async () => {
      try { await api('logout/', { method: 'POST', body: '{}' }); } catch (_) { /* session may already have expired */ }
      session.authenticated = false;
      location.hash = '/login';
    });
  }

  function showLogin(message = '') {
    app.innerHTML = `<main class="login-shell"><section class="login-card"><a class="brand" style="color:#14243b" href="#/login">CorpGear Hub</a>
      <h1>Sign in</h1><p class="muted">Use your work email or username.</p><div id="login-message">${message}</div>
      <form id="login-form"><div class="field"><label for="username">Email or username</label><input id="username" name="username" autocomplete="username" required></div>
      <div class="field" style="margin-top:14px"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required></div>
      <div class="actions"><button class="button" type="submit">Sign in</button></div></form></section></main>`;
    document.getElementById('login-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const box = document.getElementById('login-message');
      box.innerHTML = '';
      try {
        const result = await api('login/', { method: 'POST', body: JSON.stringify({ username: form.get('username'), password: form.get('password') }) });
        session = { authenticated: true, name: result.name };
        location.hash = '/dashboard';
      } catch (error) { box.innerHTML = errorBox(error); }
    });
  }

  async function showDashboard() {
    const data = await api('dashboard/');
    const assets = data.assets;
    const assigned = assets.filter((asset) => asset.employee).length;
    const warrantyAssets = assets.filter((asset) => daysUntil(asset.warranty_expiry) >= 0 && daysUntil(asset.warranty_expiry) <= 30)
      .sort((a, b) => a.warranty_expiry.localeCompare(b.warranty_expiry)).slice(0, 5);
    const recent = assets.filter((asset) => asset.employee).sort((a, b) => (b.assigned_date || '').localeCompare(a.assigned_date || '')).slice(0, 5);
    app.innerHTML = shell(`<main class="wrap"><div class="heading"><div><h1>Dashboard</h1><p class="muted">Company hardware at a glance.</p></div><a class="button" href="#/assign?mode=new">Register an asset</a></div>
      <section class="cards"><article class="card"><span>Employees</span><strong>${data.employee_total}</strong></article><article class="card"><span>Total assets</span><strong>${assets.length}</strong></article><article class="card"><span>Assigned</span><strong>${assigned}</strong></article><article class="card"><span>In storage</span><strong>${assets.length - assigned}</strong></article></section>
      <section class="panel"><h2>Warranty watch · next 30 days</h2>${table(warrantyAssets, true)}</section>
      <section class="panel"><h2>Recent assignments</h2>${table(recent, true)}</section></main>`, 'dashboard');
    bindLogout();
  }

  async function showAssets(searchParams = new URLSearchParams()) {
    const data = await api('assets/');
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const filteredAssets = data.assets.filter((asset) => {
      const matchesSearch = search.split(/\s+/).filter(Boolean).every((word) => `${asset.tag} ${asset.manufacturer} ${asset.model} ${asset.employee_name || ''}`.toLowerCase().includes(word));
      const matchesManufacturer = !searchParams.get('manufacturer') || asset.manufacturer === searchParams.get('manufacturer');
      const matchesOffice = !searchParams.get('office') || asset.office === searchParams.get('office');
      const status = searchParams.get('status');
      const matchesStatus = !status || (status === 'assigned' ? Boolean(asset.employee) : !asset.employee);
      return matchesSearch && matchesManufacturer && matchesOffice && matchesStatus;
    });
    const manufacturers = [...new Set(data.assets.map((asset) => asset.manufacturer))].sort();
    const offices = [...new Set(data.assets.map((asset) => asset.office).filter(Boolean))].sort();
    app.innerHTML = shell(`<main class="wrap"><div class="heading"><div><h1>Asset directory</h1><p class="muted">Search, filter, assign, or reassign company hardware.</p></div><a class="button" href="#/assign?mode=new">Register an asset</a></div>
      <section class="panel"><form id="filter-form" class="filters"><div class="field"><label for="search">Search</label><input id="search" name="search" value="${escapeHtml(searchParams.get('search') || '')}" placeholder="Tag, model, or employee"></div>
      <div class="field"><label for="manufacturer">Manufacturer</label><select id="manufacturer" name="manufacturer"><option value="">All manufacturers</option>${manufacturers.map((v) => `<option ${searchParams.get('manufacturer') === v ? 'selected' : ''}>${escapeHtml(v)}</option>`).join('')}</select></div>
      <div class="field"><label for="office">Office</label><select id="office" name="office"><option value="">All offices</option>${offices.map((v) => `<option ${searchParams.get('office') === v ? 'selected' : ''}>${escapeHtml(v)}</option>`).join('')}</select></div>
      <div class="field"><label for="status">Status</label><select id="status" name="status"><option value="">All assets</option><option value="assigned" ${searchParams.get('status') === 'assigned' ? 'selected' : ''}>Assigned</option><option value="storage" ${['storage','available'].includes(searchParams.get('status')) ? 'selected' : ''}>In storage</option></select></div>
      <div class="actions"><button class="button" type="submit">Apply filters</button><button class="button secondary" id="clear-filters" type="button">Clear</button></div></form><p class="muted">${filteredAssets.length} matching assets</p>${table(filteredAssets)}</section></main>`, 'assets');
    bindLogout();
    document.getElementById('filter-form').addEventListener('submit', (event) => {
      event.preventDefault(); const params = new URLSearchParams(new FormData(event.currentTarget));
      for (const [key, value] of [...params]) if (!value) params.delete(key);
      showAssets(params).catch(showError);
    });
    document.getElementById('clear-filters').addEventListener('click', () => showAssets().catch(showError));
  }

  async function showEmployees() {
    const data = await api('employees/');
    const rows = data.employees.map((e) => `<a class="link-row" href="#/employees/${e.id}"><span><strong>${escapeHtml(e.name)}</strong><br><span class="muted">${escapeHtml(e.title)} · ${escapeHtml(e.office)}</span></span><span class="badge">${e.assets.length} asset${e.assets.length === 1 ? '' : 's'}</span></a>`).join('') || '<div class="empty">No employees have been added.</div>';
    app.innerHTML = shell(`<main class="wrap"><div class="heading"><div><h1>Employees</h1><p class="muted">Select an employee to view their assigned devices.</p></div></div><section class="panel"><div class="link-list">${rows}</div></section></main>`, 'employees');
    bindLogout();
  }

  async function showEmployee(id) {
    const data = await api(`employees/${id}/`); const e = data.employee;
    app.innerHTML = shell(`<main class="wrap"><div class="heading"><div><a href="#/employees">← Employees</a><h1 style="margin-top:12px">${escapeHtml(e.name)}</h1><p class="muted">${escapeHtml(e.title)} · ${escapeHtml(e.department)} · ${escapeHtml(e.office)}</p></div></div>
      <section class="cards"><article class="card"><span>Employee ID</span><strong style="font-size:20px">${escapeHtml(e.employee_number)}</strong></article><article class="card"><span>Assigned devices</span><strong>${e.assets.length}</strong></article></section><section class="panel"><h2>Assigned assets</h2>${table(e.assets, true)}</section></main>`, 'employees');
    bindLogout();
  }

  async function showAssignment(mode = 'existing', selectedId = '') {
    const [assetData, employeeData] = await Promise.all([api('assets/'), api('employees/')]);
    const employees = employeeData.employees;
    const selectedAsset = assetData.assets.find((asset) => String(asset.id) === String(selectedId));
    const employeeOptions = `<option value="">Keep in storage</option>${employees.map((e) => `<option value="${e.id}" ${selectedAsset?.employee === e.id ? 'selected' : ''}>${escapeHtml(e.name)} · ${escapeHtml(e.office)}</option>`).join('')}`;
    const assetOptions = `<option value="">Select an asset</option>${assetData.assets.map((a) => `<option value="${a.id}" ${String(a.id) === String(selectedId) ? 'selected' : ''}>${escapeHtml(a.tag)} · ${escapeHtml(a.manufacturer)} ${escapeHtml(a.model)}${a.employee_name ? ` · ${escapeHtml(a.employee_name)}` : ' · In storage'}</option>`).join('')}`;
    app.innerHTML = shell(`<main class="wrap"><div class="heading"><div><h1>Assign or register an asset</h1><p class="muted">Asset records are saved to the project database.</p></div></div>
      <section class="panel"><div class="field" style="max-width:320px"><label for="form-mode">Action</label><select id="form-mode"><option value="existing" ${mode === 'existing' ? 'selected' : ''}>Assign or reassign an asset</option><option value="new" ${mode === 'new' ? 'selected' : ''}>Register a purchase</option></select></div>
      <div id="assignment-message"></div><form id="assignment-form">
      <div id="existing-fields" ${mode === 'new' ? 'hidden' : ''}><div class="form-grid"><div class="field"><label for="asset">Asset</label><select id="asset" name="asset" required>${assetOptions}</select></div><div class="field"><label for="employee">Assign to employee</label><select id="employee" name="employee">${employeeOptions}</select></div><div class="field"><label for="assigned-date">Assignment date</label><input id="assigned-date" name="assigned_date" type="date" value="${new Date().toISOString().slice(0,10)}"></div></div></div>
      <div id="new-fields" ${mode !== 'new' ? 'hidden' : ''}><div class="form-grid"><div class="field"><label for="manufacturer-new">Manufacturer</label><select id="manufacturer-new" name="manufacturer" required><option value="">Choose manufacturer</option>${['Apple','Dell','HP','Lenovo','Logitech','Samsung','Microsoft','Other'].map((v) => `<option>${v}</option>`).join('')}</select></div><div class="field"><label for="model-new">Model</label><input id="model-new" name="model" required></div><div class="field"><label for="type-new">Device type</label><select id="type-new" name="device_type" required><option value="">Choose type</option>${['Laptop','Phone','Tablet','Monitor','Keyboard','Mouse','Accessory'].map((v) => `<option>${v}</option>`).join('')}</select></div><div class="field"><label for="purchase-date">Purchase date</label><input id="purchase-date" name="purchase_date" type="date" required></div><div class="field"><label for="warranty-date">Warranty expiry</label><input id="warranty-date" name="warranty_expiry" type="date" required></div><div class="field"><label for="new-employee">Assign to employee</label><select id="new-employee" name="employee">${employeeOptions}</select></div><div class="field"><label for="new-assigned-date">Assignment date</label><input id="new-assigned-date" name="assigned_date" type="date" value="${new Date().toISOString().slice(0,10)}"></div></div></div>
      <div class="actions"><button class="button" type="submit">Save</button><a class="button secondary" href="#/assets">Cancel</a></div></form></section></main>`);
    bindLogout();
    document.getElementById('form-mode').addEventListener('change', (event) => showAssignment(event.target.value, selectedId).catch(showError));
    document.getElementById('assignment-form').addEventListener('submit', async (event) => {
      event.preventDefault(); const form = new FormData(event.currentTarget); const box = document.getElementById('assignment-message'); box.innerHTML = '';
      try {
        if (document.getElementById('form-mode').value === 'new') {
          await api('assets/create/', { method: 'POST', body: JSON.stringify(Object.fromEntries(form)) });
        } else {
          const id = form.get('asset'); if (!id) throw new Error('Choose an asset first.');
          await api(`assets/${id}/assignment/`, { method: 'POST', body: JSON.stringify({ employee: form.get('employee') || null, assigned_date: form.get('assigned_date') }) });
        }
        location.hash = '/assets';
      } catch (error) { box.innerHTML = errorBox(error); }
    });
  }

  function showError(error) {
    const existing = document.getElementById('page-error');
    if (existing) existing.innerHTML = errorBox(error);
    else app.insertAdjacentHTML('afterbegin', `<div class="wrap" id="page-error">${errorBox(error)}</div>`);
  }

  async function route() {
    let value = location.hash.slice(1) || '/dashboard';
    const [path, query = ''] = value.split('?');
    const params = new URLSearchParams(query);
    if (path === '/login') return showLogin();
    if (!session.authenticated) return showLogin();
    try {
      if (path === '/assets') return await showAssets(params);
      if (path === '/employees') return await showEmployees();
      const detail = path.match(/^\/employees\/(\d+)$/);
      if (detail) return await showEmployee(detail[1]);
      if (path === '/assign') return await showAssignment(params.get('mode') || 'existing', params.get('id') || '');
      return await showDashboard();
    } catch (error) { showError(error); }
  }

  async function start() {
    try {
      session = await api('session/');
      csrfToken = session.csrfToken || '';
      if (!session.authenticated && location.hash !== '#/login') location.hash = '/login';
      else await route();
    } catch (error) { app.innerHTML = `<main class="wrap">${errorBox(error)}</main>`; }
  }

  window.addEventListener('hashchange', () => route());
  start();
})();
