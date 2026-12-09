(function () {
  let employees = [];
  let assets = [];
  let csrfToken = '';
  let currentRole = '';
  let employeeDashboardData = null;
  let lastLocalDate = localDateISO();
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

  function getEmployees() {
    return employees;
  }

  function getEmployee(id) {
    return employees.find((employee) => employee.id === id);
  }

  function getAssets() {
    return assets;
  }

  function getAssignment(asset) {
    return { employeeId: asset.employeeId || '', assignedDate: asset.assignedDate || '', expectedReturnDate: asset.expectedReturnDate || '' };
  }

  async function api(url, options = {}) {
    const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Request failed.');
    return data;
  }

  function normalizeEmployee(row) {
    return { id: String(row.id), number: row.employee_number, name: row.name, title: row.title, department: row.department, office: row.office };
  }

  function normalizeAsset(row) {
    return { id: row.id, tag: row.tag, manufacturer: row.manufacturer, model: row.model, type: row.device_type, purchaseDate: row.purchase_date, warrantyExpiry: row.warranty_expiry, employeeId: row.employee == null ? '' : String(row.employee), assignedDate: row.assigned_date || '', expectedReturnDate: row.expected_return_date || '', returnStatus: row.return_status || (row.employee == null ? 'storage' : 'assigned') };
  }

  async function loadData() {
    const session = await api('/api/session/');
    csrfToken = session.csrfToken;
    currentRole = session.role || '';
    if (!session.authenticated && !location.pathname.endsWith('login.html')) {
      location.replace('/login.html');
      return false;
    }
    if (location.pathname.endsWith('login.html')) { initLogin(); return true; }
    if (location.pathname.endsWith('change-password.html')) {
      applyRoleNavigation();
      bindLogout();
      initChangePassword();
      return false;
    }
    if (currentRole === 'Employee') {
      if (!location.pathname.endsWith('dashboard.html')) { location.replace('/dashboard.html'); return false; }
      bindLogout();
      const personalDashboard = await api('/api/dashboard/');
      employeeDashboardData = personalDashboard;
      renderEmployeeDashboard(personalDashboard);
      return false;
    }
    if (currentRole === 'HR' && location.pathname.endsWith('assign-asset.html')) {
      location.replace('/dashboard.html');
      return false;
    }
    const [employeeData, assetData] = await Promise.all([api('/api/employees/'), api('/api/assets/')]);
    employees = employeeData.employees.map(normalizeEmployee);
    assets = assetData.assets.map(normalizeAsset);
    applyRoleNavigation();
    bindLogout();
    return true;
  }

  function applyRoleNavigation() {
    const canEdit = ['Admin', 'Super Admin'].includes(currentRole);
    document.querySelectorAll('a[href="assign-asset.html"], a[href^="assign-asset.html?"]').forEach((link) => {
      const item = link.closest('.nav-item');
      if (item) item.hidden = !canEdit;
      else link.hidden = !canEdit;
    });
    const adminLink = document.getElementById('admin-users-nav');
    if (adminLink) adminLink.hidden = !canEdit;
    const dashboardUsersLink = document.getElementById('dashboard-add-users');
    if (dashboardUsersLink) dashboardUsersLink.hidden = !canEdit;
  }

  function initMobileNavigation() {
    const nav = document.getElementById('navbarNav');
    if (!nav) return;
    const toggler = document.querySelector('.navbar-toggler');
    let menuLabel = toggler?.querySelector('.navbar-toggler-label');
    if (toggler && !menuLabel) {
      menuLabel = document.createElement('span');
      menuLabel.className = 'navbar-toggler-label';
      toggler.append(menuLabel);
    }
    const updateTogglerLabel = () => {
      const expanded = nav.classList.contains('show');
      toggler?.setAttribute('aria-expanded', String(expanded));
      toggler?.setAttribute('aria-label', expanded ? 'Close main menu' : 'Open main menu');
      if (menuLabel) menuLabel.textContent = expanded ? 'Close' : 'Menu';
    };
    nav.addEventListener('shown.bs.collapse', updateTogglerLabel);
    nav.addEventListener('hidden.bs.collapse', updateTogglerLabel);
    updateTogglerLabel();
    nav.querySelectorAll('.nav-link').forEach((link) => link.addEventListener('click', () => {
      if (window.matchMedia('(max-width: 991.98px)').matches && nav.classList.contains('show') && window.bootstrap?.Collapse) {
        window.bootstrap.Collapse.getOrCreateInstance(nav).hide();
      }
    }));
  }

  function bindLogout() {
    document.querySelectorAll('a[href="login.html"]').forEach((link) => link.addEventListener('click', async (event) => {
      event.preventDefault();
      try { await api('/api/logout/', { method: 'POST', headers: { 'X-CSRFToken': csrfToken } }); location.replace('/login.html'); }
      catch (error) { document.body.insertAdjacentHTML('afterbegin', `<p class="alert alert-danger m-3">${escapeHtml(error.message)}</p>`); }
    }));
  }

  function initLogin() {
    const form = document.getElementById('login-form');
    if (!form) return;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const message = document.getElementById('message');
      try {
        await api('/api/login/', { method: 'POST', headers: { 'X-CSRFToken': csrfToken }, body: JSON.stringify({ username: document.getElementById('email').value, password: document.getElementById('password').value }) });
        location.replace('/dashboard.html');
      } catch (error) { message.textContent = error.message; }
    });
  }

  function initChangePassword() {
    const form = document.getElementById('change-password-form');
    if (!form) return;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const message = document.getElementById('password-change-message');
      message.textContent = '';
      message.classList.remove('message-error');
      try {
        const result = await api('/api/password/change/', {
          method: 'POST',
          headers: { 'X-CSRFToken': csrfToken },
          body: JSON.stringify({
            current_password: document.getElementById('current-password').value,
            new_password: document.getElementById('new-password').value,
            confirm_password: document.getElementById('confirm-password').value,
          }),
        });
        form.reset();
        message.textContent = result.message;
      } catch (error) {
        message.textContent = error.message;
        message.classList.add('message-error');
      }
    });
  }

  function formatDate(value) {
    if (!value) return '—';
    return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
  }

  function localDateISO(value = new Date()) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function isReturningToStorage(asset) {
    return Boolean(asset.employeeId && asset.expectedReturnDate && asset.expectedReturnDate <= localDateISO());
  }

  function setDashboardClock() {
    const date = document.getElementById('today-date');
    const time = document.getElementById('today-time');
    if (!date || !time) return;
    const now = new Date();
    date.textContent = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(now);
    time.textContent = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(now);
  }

  function addDaysToLocalDate(value, days) {
    const date = value ? new Date(`${value}T00:00:00`) : new Date();
    date.setDate(date.getDate() + days);
    return localDateISO(date);
  }

  function getWarranty(expiry) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = Math.ceil((new Date(`${expiry}T00:00:00`) - today) / 86400000);
    if (days < 0) return { label: 'Expired', className: 'warranty-expired', days };
    if (days <= 30) return { label: `Due in ${days} days`, className: 'warranty-due', days };
    return { label: 'In coverage', className: 'warranty-covered', days };
  }

  function initTheme() {
    const toggle = document.getElementById('theme-toggle');
    if (!toggle) return;
    let saved;
    try { saved = localStorage.getItem('theme'); } catch (error) {}
    const isDark = saved ? saved === 'dark' : !window.matchMedia('(prefers-color-scheme: light)').matches;
    document.body.classList.toggle('dark-mode', isDark);
    toggle.setAttribute('aria-checked', String(isDark));
    toggle.addEventListener('click', () => {
      const next = toggle.getAttribute('aria-checked') !== 'true';
      document.body.classList.toggle('dark-mode', next);
      toggle.setAttribute('aria-checked', String(next));
      try { localStorage.setItem('theme', next ? 'dark' : 'light'); } catch (error) {}
    });
  }

  function renderAssets() {
    const body = document.getElementById('asset-table-body');
    if (!body) return;
    const canEdit = ['Admin', 'Super Admin'].includes(currentRole);
    const headerRow = body.closest('table')?.querySelector('thead tr');
    if (headerRow?.lastElementChild) headerRow.lastElementChild.hidden = !canEdit;
    const filters = document.getElementById('asset-filters');
    const search = document.getElementById('asset-search');
    const manufacturer = document.getElementById('manufacturer-filter');
    const office = document.getElementById('office-filter');
    const status = document.getElementById('status-filter');
    const warranty = document.getElementById('warranty-filter');
    const count = document.getElementById('asset-count');
    const populate = (select, values, label) => {
      const current = select.value;
      select.innerHTML = `<option value="">${label}</option>${values.map((value) => `<option>${escapeHtml(value)}</option>`).join('')}`;
      if (values.includes(current)) select.value = current;
    };
    const allAssets = getAssets();
    populate(manufacturer, [...new Set(allAssets.map((asset) => asset.manufacturer))].sort(), 'All manufacturers');
    populate(office, [...new Set(employees.map((employee) => employee.office))].sort(), 'All offices');
    const queryStatus = new URLSearchParams(window.location.search).get('status');
    const queryWarranty = new URLSearchParams(window.location.search).get('warranty');
    if (queryStatus === 'assigned') status.value = 'assigned';
    if (queryStatus === 'available') status.value = 'storage';
    if (queryStatus === 'returning') status.value = 'returning';
    if (['expiring', 'expired', 'covered'].includes(queryWarranty)) warranty.value = queryWarranty;

    function update() {
      const query = search.value.trim().toLowerCase();
      const currentAssets = getAssets();
      const results = currentAssets.filter((asset) => {
        const assignment = getAssignment(asset);
        const employee = getEmployee(assignment.employeeId);
        const assetStatus = employee ? (isReturningToStorage(asset) ? 'returning' : 'assigned') : 'storage';
        const warrantyDays = getWarranty(asset.warrantyExpiry).days;
        const searchable = `${asset.tag} ${asset.manufacturer} ${asset.model} ${employee?.name || ''}`.toLowerCase();
        return (!query || searchable.includes(query))
          && (!manufacturer.value || asset.manufacturer === manufacturer.value)
          && (!office.value || employee?.office === office.value)
          && (!status.value || assetStatus === status.value)
          && (!warranty.value
            || (warranty.value === 'expiring' && warrantyDays >= 0 && warrantyDays <= 30)
            || (warranty.value === 'expired' && warrantyDays < 0)
            || (warranty.value === 'covered' && warrantyDays > 30));
      });
      count.textContent = status.value === 'returning'
        ? `${results.length} devices due to return to storage`
        : warranty.value === 'expiring'
          ? `${results.length} devices with warranties due in the next 30 days`
          : warranty.value === 'expired'
            ? `${results.length} devices with expired warranties`
            : warranty.value === 'covered'
              ? `${results.length} devices with active warranty coverage`
              : `${results.length} of ${currentAssets.length} assets`;
      body.innerHTML = results.length ? results.map((asset) => {
        const assignment = getAssignment(asset);
        const employee = getEmployee(assignment.employeeId);
        const warranty = getWarranty(asset.warrantyExpiry);
        const returning = isReturningToStorage(asset);
        const statusText = returning ? 'Returning to Storage' : employee ? 'Assigned' : 'In Storage';
        const statusClass = returning ? 'status-returning' : employee ? 'status-active' : 'status-storage';
        const actions = canEdit && returning
          ? `<div class="return-action-group"><input type="date" min="${addDaysToLocalDate(localDateISO(), 1)}" value="${addDaysToLocalDate(localDateISO() > asset.expectedReturnDate ? localDateISO() : asset.expectedReturnDate, 30)}" aria-label="Extend return date for ${escapeHtml(asset.tag)}" data-return-date-for="${asset.id}"><button class="return-action-extend" type="button" data-return-action="extend" data-asset-id="${asset.id}">Extend</button><button class="return-action-accept" type="button" data-return-action="accept" data-asset-id="${asset.id}">Accept return</button></div>`
          : canEdit ? `<a class="table-action" href="assign-asset.html?asset=${encodeURIComponent(asset.tag)}">${employee ? 'Reassign' : 'Assign'}</a>` : '';
        return `<tr>
          <td data-label="Asset"><span class="asset-code">${escapeHtml(asset.tag)}</span><small class="asset-category">${escapeHtml(asset.type)}</small></td>
          <td data-label="Make / model"><span class="asset-item">${escapeHtml(asset.manufacturer)} ${escapeHtml(asset.model)}</span></td>
          <td data-label="Assigned to">${employee ? `<a class="employee-link" href="emp_mock.html?employee=${encodeURIComponent(employee.id)}">${escapeHtml(employee.name)}</a>` : '<span class="muted-value">In storage</span>'}</td>
          <td data-label="Office">${escapeHtml(employee?.office || '—')}</td>
          <td data-label="Purchase date"><time datetime="${escapeHtml(asset.purchaseDate)}">${formatDate(asset.purchaseDate)}</time></td>
          <td data-label="Expected return">${asset.expectedReturnDate ? `<time datetime="${escapeHtml(asset.expectedReturnDate)}">${formatDate(asset.expectedReturnDate)}</time>` : '—'}</td>
          <td data-label="Warranty expires"><time datetime="${escapeHtml(asset.warrantyExpiry)}">${formatDate(asset.warrantyExpiry)}</time><small class="warranty-label ${warranty.className}">${warranty.label}</small></td>
          <td data-label="Status"><span class="status-badge ${statusClass}">${statusText}</span></td>
          ${canEdit ? `<td data-label="Action">${actions}</td>` : ''}
        </tr>`;
      }).join('') : `<tr><td colspan="${canEdit ? 9 : 8}" class="empty-state">No assets match these filters.</td></tr>`;
    }

    if (!filters.dataset.bound) {
      filters.addEventListener('input', update);
      filters.addEventListener('change', update);
      filters.addEventListener('reset', () => window.setTimeout(update, 0));
      filters.dataset.bound = 'true';
    }
    if (!body.dataset.returnActionsBound) {
      body.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-return-action]');
        if (!button) return;
        event.preventDefault();
        const assetId = button.dataset.assetId;
        const action = button.dataset.returnAction;
        const expectedReturnDate = body.querySelector(`[data-return-date-for="${assetId}"]`)?.value;
        try {
          await api(`/api/assets/${assetId}/return-action/`, {
            method: 'POST', headers: { 'X-CSRFToken': csrfToken },
            body: JSON.stringify({ action, expected_return_date: expectedReturnDate }),
          });
          const refreshed = await api('/api/assets/');
          assets = refreshed.assets.map(normalizeAsset);
          renderAssets();
        } catch (error) {
          window.alert(error.message);
        }
      });
      body.dataset.returnActionsBound = 'true';
    }
    if (!filters.dataset.initialized) {
      search.value = new URLSearchParams(window.location.search).get('search') || '';
      filters.dataset.initialized = 'true';
    }
    update();
  }

  function renderEmployee() {
    const profile = document.getElementById('employee-profile');
    if (!profile) return;
    const requestedId = new URLSearchParams(window.location.search).get('employee') || employees[0]?.id;
    const employee = getEmployee(requestedId) || employees[0];
    if (!employee) return;
    document.getElementById('employee-name').textContent = employee.name;
    document.getElementById('employee-title').textContent = employee.title;
    document.getElementById('employee-department').textContent = employee.department;
    document.getElementById('employee-office').textContent = employee.office;
    document.getElementById('employee-number').textContent = employee.number;
    document.getElementById('employee-avatar').textContent = employee.name.split(' ').map((part) => part[0]).join('').slice(0, 2);
    document.getElementById('employee-profile-link').href = `assets.html?search=${encodeURIComponent(employee.name)}`;
    const assigned = getAssets().filter((asset) => getAssignment(asset).employeeId === employee.id);
    document.getElementById('assigned-device-count').textContent = `${assigned.length} ${assigned.length === 1 ? 'device' : 'devices'}`;
    document.getElementById('employee-assets').innerHTML = assigned.length ? assigned.map((asset) => {
      const warranty = getWarranty(asset.warrantyExpiry);
      const returning = isReturningToStorage(asset);
      return `<tr><td data-label="Asset tag"><span class="asset-code">${escapeHtml(asset.tag)}</span></td><td data-label="Make / model"><span class="asset-item">${escapeHtml(asset.manufacturer)} ${escapeHtml(asset.model)}</span><small class="asset-category">${escapeHtml(asset.type)}</small></td><td data-label="Purchase date"><time datetime="${escapeHtml(asset.purchaseDate)}">${formatDate(asset.purchaseDate)}</time></td><td data-label="Expected return">${asset.expectedReturnDate ? formatDate(asset.expectedReturnDate) : '—'}</td><td data-label="Warranty expires"><time datetime="${escapeHtml(asset.warrantyExpiry)}">${formatDate(asset.warrantyExpiry)}</time><small class="warranty-label ${warranty.className}">${warranty.label}</small></td><td data-label="Status"><span class="status-badge ${returning ? 'status-returning' : 'status-active'}">${returning ? 'Returning to Storage' : 'Assigned'}</span></td></tr>`;
    }).join('') : '<tr><td colspan="6" class="empty-state">No devices are currently assigned.</td></tr>';
  }
  function renderAssignmentForm() {
    const form = document.getElementById('assignment-form');
    if (!form) return;
    const assetSelect = document.getElementById('existing-asset');
    const employeeSelect = document.getElementById('assignee');
    const newEmployee = document.getElementById('new-assignee');
    const returnedToggle = document.getElementById('returned-to-it');
    const statusPreview = document.getElementById('assignment-status-preview');
    const expectedReturnInput = document.getElementById('expected-return-date');
    const expectedReturnField = document.getElementById('expected-return-field');
    const newExpectedReturnInput = document.getElementById('new-expected-return-date');
    const newExpectedReturnField = document.getElementById('new-expected-return-field');
    const purchaseDateInput = document.getElementById('purchase-date');
    const assignmentDateInput = document.getElementById('assignment-date');
    const validationSummary = document.getElementById('form-validation-summary');
    const modeHelp = document.getElementById('mode-help');
    const submitButton = document.getElementById('save-assignment');
    const assetOptions = getAssets().map((asset) => {
      const employee = getEmployee(getAssignment(asset).employeeId);
      return `<option value="${asset.id}">${escapeHtml(asset.tag)} · ${escapeHtml(asset.manufacturer)} ${escapeHtml(asset.model)}${employee ? ` · ${escapeHtml(employee.name)}` : ' · In storage'}</option>`;
    }).join('');
    const employeeOptions = `<option value="">Keep in storage</option>${employees.map((employee) => `<option value="${employee.id}">${escapeHtml(employee.name)} · ${escapeHtml(employee.office)}</option>`).join('')}`;
    assetSelect.innerHTML = `<option value="">Select an asset</option>${assetOptions}`;
    employeeSelect.innerHTML = employeeOptions;
    newEmployee.innerHTML = employeeOptions;
    const requestedTag = new URLSearchParams(window.location.search).get('asset') || '';
    const requestedEmployee = new URLSearchParams(window.location.search).get('employee') || '';
    if (requestedTag) {
      const asset = getAssets().find((item) => item.tag === requestedTag);
      if (asset) assetSelect.value = String(asset.id);
      if (asset) employeeSelect.value = getAssignment(asset).employeeId;
    }
    if (requestedEmployee) newEmployee.value = requestedEmployee;

    const today = localDateISO();
    const defaultReturnDate = addDaysToLocalDate(today, 365);
    if (!purchaseDateInput.value) purchaseDateInput.value = today;
    document.getElementById('assignment-date').value = today;
    expectedReturnInput.value = defaultReturnDate;
    newExpectedReturnInput.value = defaultReturnDate;
    expectedReturnInput.min = today;
    newExpectedReturnInput.min = today;
    if (requestedTag) {
      const requestedAsset = getAssets().find((item) => item.tag === requestedTag);
      if (requestedAsset) {
        const savedReturnDate = getAssignment(requestedAsset).expectedReturnDate;
        expectedReturnInput.value = savedReturnDate && savedReturnDate >= today ? savedReturnDate : defaultReturnDate;
      }
    }
    const existingFields = document.getElementById('existing-fields');
    const purchaseFields = document.getElementById('purchase-fields');
    const dateField = document.getElementById('assignment-date-field');
    const clearFieldError = (input) => {
      if (!input) return;
      input.removeAttribute('aria-invalid');
      input.classList.remove('field-invalid');
      const error = document.getElementById(`${input.id}-error`);
      if (error) error.remove();
      const describedBy = (input.getAttribute('aria-describedby') || '').split(/\s+/).filter((id) => id && id !== `${input.id}-error`);
      if (describedBy.length) input.setAttribute('aria-describedby', describedBy.join(' '));
      else input.removeAttribute('aria-describedby');
    };
    const showFieldError = (input, text) => {
      clearFieldError(input);
      const error = document.createElement('small');
      error.className = 'form-error';
      error.id = `${input.id}-error`;
      error.textContent = text;
      input.closest('.form-field')?.append(error);
      input.setAttribute('aria-invalid', 'true');
      input.classList.add('field-invalid');
      input.setAttribute('aria-describedby', [...(input.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean), error.id].join(' '));
    };
    const clearFormErrors = () => {
      form.querySelectorAll('[aria-invalid="true"]').forEach(clearFieldError);
      validationSummary.hidden = true;
      validationSummary.textContent = '';
    };
    const validateForm = (isNew) => {
      clearFormErrors();
      const requiredFields = isNew
        ? [document.getElementById('new-manufacturer'), document.getElementById('new-model'), document.getElementById('new-type'), purchaseDateInput, document.getElementById('warranty-date')]
        : [assetSelect];
      if (!isNew && employeeSelect.value && !returnedToggle.checked) requiredFields.push(assignmentDateInput, expectedReturnInput);
      if (isNew && newEmployee.value) requiredFields.push(assignmentDateInput, newExpectedReturnInput);
      for (const input of requiredFields) {
        if (!input.value.trim()) {
          showFieldError(input, 'This field is required.');
        }
      }
      const warrantyDate = document.getElementById('warranty-date');
      if (isNew && purchaseDateInput.value && warrantyDate.value && warrantyDate.value < purchaseDateInput.value) {
        showFieldError(warrantyDate, 'Warranty expiry must be on or after the purchase date.');
      }
      const returnDate = isNew ? newExpectedReturnInput : expectedReturnInput;
      const isAssigned = isNew ? Boolean(newEmployee.value) : Boolean(employeeSelect.value) && !returnedToggle.checked;
      if (isAssigned && returnDate.value && assignmentDateInput.value && returnDate.value < assignmentDateInput.value) {
        showFieldError(returnDate, 'Expected return date must be on or after the assignment date.');
      }
      const invalid = form.querySelector('[aria-invalid="true"]');
      if (invalid) {
        const count = form.querySelectorAll('[aria-invalid="true"]').length;
        validationSummary.textContent = `Please fix ${count} highlighted ${count === 1 ? 'field' : 'fields'} before saving.`;
        validationSummary.hidden = false;
        invalid.focus();
        validationSummary.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return false;
      }
      return true;
    };
    const setMode = () => {
      const isNew = document.querySelector('input[name="form-mode"]:checked').value === 'new';
      existingFields.hidden = isNew;
      purchaseFields.hidden = !isNew;
      assetSelect.required = !isNew;
      employeeSelect.required = false;
      purchaseFields.querySelectorAll('[data-required="true"]').forEach((input) => { input.required = isNew; });
      newEmployee.disabled = !isNew;
      dateField.hidden = isNew ? !newEmployee.value : !employeeSelect.value;
      returnedToggle.disabled = isNew || !assetSelect.value;
      if (isNew) returnedToggle.checked = false;
      const assignedExisting = !isNew && Boolean(employeeSelect.value) && !returnedToggle.checked;
      expectedReturnField.hidden = !assignedExisting;
      expectedReturnInput.required = assignedExisting;
      const assignedNew = isNew && Boolean(newEmployee.value);
      newExpectedReturnField.hidden = !assignedNew;
      newExpectedReturnInput.required = assignedNew;
      if (returnedToggle.checked) {
        employeeSelect.value = '';
        employeeSelect.disabled = true;
        dateField.hidden = true;
      } else {
        employeeSelect.disabled = isNew;
      }
      const selectedEmployee = employees.find((employee) => String(employee.id) === employeeSelect.value);
      statusPreview.innerHTML = selectedEmployee && !returnedToggle.checked
        ? '<span class="status-badge status-active">Assigned</span>'
        : '<span class="status-badge status-storage">In Storage</span>';
      document.getElementById('assignment-date').required = !dateField.hidden;
      document.getElementById('save-assignment').textContent = isNew ? 'Register purchase' : 'Save assignment';
      modeHelp.textContent = isNew
        ? 'Add a newly purchased device. Its asset tag is generated automatically after it is saved.'
        : 'Choose an existing device to assign, reassign, or keep in storage. Its asset details stay unchanged.';
      if (isNew && newEmployee.value) newExpectedReturnInput.min = assignmentDateInput.value || today;
    };
    document.querySelectorAll('input[name="form-mode"]').forEach((input) => input.addEventListener('change', () => { clearFormErrors(); setMode(); }));
    if (new URLSearchParams(window.location.search).get('mode') === 'new') document.getElementById('mode-purchase').checked = true;
    setMode();
    assetSelect.addEventListener('change', () => {
      const asset = getAssets().find((item) => String(item.id) === assetSelect.value);
      employeeSelect.value = asset ? getAssignment(asset).employeeId : '';
      const savedReturnDate = asset ? getAssignment(asset).expectedReturnDate : '';
      expectedReturnInput.value = savedReturnDate && savedReturnDate >= today ? savedReturnDate : defaultReturnDate;
      expectedReturnInput.min = document.getElementById('assignment-date').value || today;
      setMode();
    });
    employeeSelect.addEventListener('change', setMode);
    returnedToggle.addEventListener('change', () => {
      if (returnedToggle.checked) employeeSelect.value = '';
      setMode();
    });
    newEmployee.addEventListener('change', setMode);
    document.getElementById('assignment-date').addEventListener('change', (event) => {
      expectedReturnInput.min = event.target.value || today;
      newExpectedReturnInput.min = event.target.value || today;
    });
    document.getElementById('assignment-date').addEventListener('change', setMode);
    purchaseDateInput.addEventListener('change', (event) => {
      newExpectedReturnInput.min = newEmployee.value ? (assignmentDateInput.value || today) : (event.target.value || today);
      document.getElementById('warranty-date').min = event.target.value;
    });

    form.querySelectorAll('input:not(.btn-check), select').forEach((input) => {
      input.addEventListener('input', () => { clearFieldError(input); if (!form.querySelector('[aria-invalid="true"]')) { validationSummary.hidden = true; validationSummary.textContent = ''; } });
      input.addEventListener('change', () => { clearFieldError(input); if (!form.querySelector('[aria-invalid="true"]')) { validationSummary.hidden = true; validationSummary.textContent = ''; } });
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const isNew = document.querySelector('input[name="form-mode"]:checked').value === 'new';
      const message = document.getElementById('form-message');
      message.textContent = '';
      message.classList.remove('message-error');
      if (!validateForm(isNew)) return;
      const initialButtonLabel = submitButton.textContent;
      submitButton.disabled = true;
      submitButton.setAttribute('aria-busy', 'true');
      submitButton.textContent = isNew ? 'Registering…' : 'Saving…';
      message.textContent = 'Saving your changes…';
      try {
        if (isNew) {
          const data = await api('/api/assets/create/', { method: 'POST', headers: { 'X-CSRFToken': csrfToken }, body: JSON.stringify({ manufacturer: document.getElementById('new-manufacturer').value, model: document.getElementById('new-model').value.trim(), device_type: document.getElementById('new-type').value, purchase_date: document.getElementById('purchase-date').value, warranty_expiry: document.getElementById('warranty-date').value, employee: newEmployee.value || null, assigned_date: newEmployee.value ? document.getElementById('assignment-date').value : null, expected_return_date: newEmployee.value ? newExpectedReturnInput.value : null }) });
          document.getElementById('new-asset-tag').value = data.asset.tag;
          message.innerHTML = `Registered <strong>${escapeHtml(data.asset.tag)}</strong>. <a href="assets.html?search=${encodeURIComponent(data.asset.tag)}">View it in inventory</a>.`;
        } else {
          const returnedToIT = returnedToggle.checked;
          const data = await api(`/api/assets/${assetSelect.value}/assignment/`, { method: 'POST', headers: { 'X-CSRFToken': csrfToken }, body: JSON.stringify({ returned_to_it: returnedToIT, employee: returnedToIT ? null : employeeSelect.value || null, assigned_date: !returnedToIT && employeeSelect.value ? document.getElementById('assignment-date').value : null, expected_return_date: !returnedToIT && employeeSelect.value ? expectedReturnInput.value : null }) });
          const selectedEmployee = employees.find((employee) => employee.id === String(employeeSelect.value));
          message.textContent = returnedToIT
            ? `${data.asset.tag} was returned to IT and is now In Storage.`
            : selectedEmployee
              ? `${data.asset.tag} is assigned to ${selectedEmployee.name}.`
              : `${data.asset.tag} is now In Storage.`;
          if (returnedToIT) statusPreview.innerHTML = '<span class="status-badge status-storage">In Storage</span>';
        }
        message.classList.add('message-success');
        message.setAttribute('role', 'status');
      } catch (error) {
        message.textContent = error.message;
        message.classList.add('message-error');
        message.setAttribute('role', 'alert');
      } finally {
        submitButton.disabled = false;
        submitButton.removeAttribute('aria-busy');
        submitButton.textContent = initialButtonLabel;
      }
      message.focus();
    });
  }

  function renderDashboard() {
    const table = document.getElementById('recent-assignments');
    if (!table) return;
    const assets = getAssets();
    const assigned = assets.map((asset) => ({ asset, assignment: getAssignment(asset) })).filter(({ assignment }) => assignment.employeeId);
    const available = assets.length - assigned.length;
    const officeCount = new Set(assigned.map(({ assignment }) => getEmployee(assignment.employeeId)?.office).filter(Boolean)).size;
    const setText = (id, value) => { document.getElementById(id).textContent = String(value); };
    setText('dashboard-employees', employees.length);
    setText('dashboard-assets', assets.length);
    setText('dashboard-assigned', assigned.length);
    setText('dashboard-available', available);
    setText('dashboard-offices', `${officeCount} offices represented`);
    setText('legend-assigned', assigned.length);
    setText('legend-storage', available);
    setText('dashboard-total', `${assets.length} total devices`);
    const assignedPercent = assets.length ? (assigned.length / assets.length) * 100 : 0;
    document.getElementById('meter-assigned').style.width = `${assignedPercent}%`;
    document.getElementById('meter-storage').style.width = `${100 - assignedPercent}%`;
    document.querySelector('.assignment-meter').setAttribute('aria-label', `${assigned.length} of ${assets.length} assets assigned`);
    const warrantyItems = assets.map((asset) => ({ asset, days: getWarranty(asset.warrantyExpiry).days }));
    const expiring = warrantyItems.filter(({ days }) => days >= 0 && days <= 30)
      .sort((first, second) => first.days - second.days);
    const expiredCount = warrantyItems.filter(({ days }) => days < 0).length;
    setText('warranty-expiring-count', expiring.length);
    setText('warranty-count', expiredCount && expiring.length
      ? `${expiredCount} expired · ${expiring.length} due within 30 days`
      : expiredCount ? `${expiredCount} expired ${expiredCount === 1 ? 'warranty' : 'warranties'}`
        : expiring.length ? `${expiring.length} device${expiring.length === 1 ? '' : 's'} due within 30 days`
          : 'No urgent expirations');
    const watch = warrantyItems.filter(({ days }) => days <= 30)
      .sort((first, second) => first.days - second.days).slice(0, 3);
    document.getElementById('warranty-list').innerHTML = watch.length ? watch.map(({ asset, days }) => `
      <li><span class="warranty-state ${days < 0 ? 'is-expired' : 'is-due'}">${days < 0 ? 'Expired' : days === 0 ? 'Expires today' : `Due in ${days} days`}</span><a href="assets.html?search=${encodeURIComponent(asset.tag)}"><strong>${escapeHtml(asset.model)}</strong><small>${escapeHtml(asset.tag)} · ${formatDate(asset.warrantyExpiry)}</small></a></li>`).join('') : '<li class="watch-empty">No urgent warranty expirations.</li>';
    const recent = [...assigned].sort((a, b) => (b.assignment.assignedDate || '').localeCompare(a.assignment.assignedDate || '')).slice(0, 5);
    setText('dashboard-recent-count', `${recent.length} recent assignments`);
    table.innerHTML = recent.map(({ asset, assignment }) => {
      const employee = getEmployee(assignment.employeeId);
      const initials = employee.name.split(' ').map((part) => part[0]).join('').slice(0, 2);
      const returning = isReturningToStorage(asset);
      return `<tr><td><a class="employee-table-link" href="emp_mock.html?employee=${encodeURIComponent(employee.id)}"><span class="employee-avatar avatar" aria-hidden="true">${initials}</span><span>${escapeHtml(employee.name)}<small>${escapeHtml(employee.department)}</small></span></a></td><td>${escapeHtml(asset.manufacturer)} ${escapeHtml(asset.model)}</td><td><span class="asset-code">${escapeHtml(asset.tag)}</span></td><td><time datetime="${escapeHtml(assignment.assignedDate)}">${formatDate(assignment.assignedDate)}</time></td><td><span class="status-badge ${returning ? 'status-returning' : 'status-active'}">${returning ? 'Returning to Storage' : 'Assigned'}</span></td></tr>`;
    }).join('');
  }

  function renderEmployeeDashboard(data) {
    const app = document.getElementById('employee-dashboard-root');
    if (!app) return;
    const employee = data.employee;
    const owned = (data.assets || []).map(normalizeAsset);
    if (!employee) {
      app.innerHTML = '<section class="dashboard welcome"><div><p class="eyebrow">EMPLOYEE PORTAL</p><h1>Your dashboard</h1><p class="intro">Your account is not linked to an employee profile yet. Please contact HR or an admin.</p></div></section>';
      return;
    }
    const rows = owned.length ? owned.map((asset) => {
      const warranty = getWarranty(asset.warrantyExpiry);
      const returning = isReturningToStorage(asset);
      return `<tr><td><span class="asset-code">${escapeHtml(asset.tag)}</span></td><td>${escapeHtml(asset.manufacturer)} ${escapeHtml(asset.model)}<small class="asset-category">${escapeHtml(asset.type)}</small></td><td>${formatDate(asset.assignedDate)}</td><td>${asset.expectedReturnDate ? formatDate(asset.expectedReturnDate) : '—'}</td><td>${formatDate(asset.warrantyExpiry)}<small class="warranty-label ${warranty.className}">${warranty.label}</small></td><td><span class="status-badge ${returning ? 'status-returning' : 'status-active'}">${returning ? 'Returning to Storage' : 'Assigned to you'}</span></td></tr>`;
    }).join('') : '<tr><td colspan="5" class="empty-state">No devices are currently assigned to you.</td></tr>';
    app.innerHTML = `
      <section class="dashboard welcome"><div><p class="eyebrow">EMPLOYEE PORTAL <span>/</span> MY EQUIPMENT</p><h1>Your dashboard</h1><p class="intro">Welcome, ${escapeHtml(employee.name)}. Here are the company devices assigned to you.</p><p>${escapeHtml(employee.title)} · ${escapeHtml(employee.department)} · ${escapeHtml(employee.office)}</p></div></section>
      <section class="dashboard stats"><h2 class="card-title">Your equipment</h2><div class="row g-3"><div class="col-12 col-sm-6 col-xl-3"><div class="card stat-card"><div class="card-body"><h3 class="stat-label">Assigned devices</h3><p class="stat-value">${owned.length}</p><p class="stat-detail">Linked to your employee profile</p></div></div></div></div></section>
      <section class="assignment-panel"><div class="assignment-heading"><div><h2 class="assignment-title">Devices assigned to you</h2><p class="assignment-subtitle">Read-only equipment details</p></div></div><div class="table-responsive"><table class="assignment-table"><thead><tr><th>Asset tag</th><th>Device</th><th>Assigned date</th><th>Expected return</th><th>Warranty expiry</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  }

  async function renderUserAdmin() {
    const form = document.getElementById('user-create-form');
    const table = document.getElementById('user-table-body');
    if (!form || !table) return;
    const roleSelect = document.getElementById('new-user-role');
    const profileFields = document.getElementById('new-employee-fields');
    const profileInputs = profileFields.querySelectorAll('input');
    const canManage = currentRole === 'Super Admin';
    const actionsHeading = document.getElementById('account-actions-heading');
    if (actionsHeading) actionsHeading.hidden = !canManage;

    const updateProfileFields = () => {
      const employeeRole = roleSelect.value === 'Employee';
      document.getElementById('employee-account-fields').hidden = !employeeRole;
      profileFields.hidden = !employeeRole;
      profileInputs.forEach((input) => { input.required = employeeRole; });
    };
    roleSelect.addEventListener('change', updateProfileFields);
    updateProfileFields();

    const refresh = async () => {
      const data = await api('/api/users/');
      table.innerHTML = data.users.length ? data.users.map((user) => {
        const actions = canManage && !user.protected
          ? `<td><div class="account-actions"><button class="button-secondary" type="button" data-account-action="toggle" data-account-id="${user.id}" data-active="${user.active}">${user.active ? 'Disable' : 'Enable'}</button><button class="button-secondary" type="button" data-account-action="delete" data-account-id="${user.id}">Delete</button></div></td>`
          : (canManage ? '<td>Protected</td>' : '');
        return `<tr><td>${escapeHtml(user.email || '—')}</td><td>${escapeHtml(user.name)}</td><td>${escapeHtml(user.role)}</td><td>${escapeHtml(user.employee || '—')}</td><td><span class="status-badge ${user.active ? 'status-active' : 'status-inactive'}">${user.active ? 'Active' : 'Disabled'}</span></td>${actions}</tr>`;
      }).join('') : `<tr><td colspan="${canManage ? 6 : 5}">No accounts found.</td></tr>`;
    };
    await refresh();
    table.addEventListener('click', async (event) => {
      const button = event.target.closest('button[data-account-action]');
      if (!button || !canManage) return;
      const accountId = button.dataset.accountId;
      try {
        if (button.dataset.accountAction === 'toggle') {
          const active = button.dataset.active !== 'true';
          const action = active ? 'enable' : 'disable';
          if (!window.confirm(`Are you sure you want to ${action} this account?`)) return;
          await api(`/api/users/${accountId}/active/`, { method: 'POST', headers: { 'X-CSRFToken': csrfToken }, body: JSON.stringify({ active }) });
        } else {
          if (!window.confirm('Delete this account permanently? Its employee profile and asset history will be kept.')) return;
          await api(`/api/users/${accountId}/delete/`, { method: 'POST', headers: { 'X-CSRFToken': csrfToken }, body: '{}' });
        }
        await refresh();
      } catch (error) {
        window.alert(error.message);
      }
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const message = document.getElementById('user-create-message');
      message.textContent = '';
      const data = {
        email: document.getElementById('new-user-email').value.trim(),
        password: document.getElementById('new-user-password').value,
        role: roleSelect.value,
        name: document.getElementById('employee-name').value.trim(),
        title: document.getElementById('employee-title').value.trim(),
        department: document.getElementById('employee-department').value.trim(),
        office: document.getElementById('employee-office').value.trim(),
      };
      try {
        const result = await api('/api/users/create/', { method: 'POST', headers: { 'X-CSRFToken': csrfToken }, body: JSON.stringify(data) });
        form.reset();
        roleSelect.value = 'Employee';
        if (result.user.role === 'Employee') {
          const employeeData = await api('/api/employees/');
          employees = employeeData.employees.map(normalizeEmployee);
        }
        updateProfileFields();
        message.textContent = `Created ${result.user.email} as ${result.user.role}.`;
        await refresh();
      } catch (error) { message.textContent = error.message; }
    });
  }

  window.CorpGear = { getAssets, getEmployees, getEmployee, getAssignment, formatDate, getWarranty };
  initTheme();
  initMobileNavigation();
  setDashboardClock();
  window.setInterval(() => {
    setDashboardClock();
    const currentDate = localDateISO();
    if (currentDate !== lastLocalDate) {
      lastLocalDate = currentDate;
      renderAssets();
      renderEmployee();
      renderDashboard();
      if (employeeDashboardData) renderEmployeeDashboard(employeeDashboardData);
    }
  }, 15000);
  loadData().then((ready) => {
    if (!ready || location.pathname.endsWith('login.html')) return;
    renderAssets(); renderEmployee(); renderAssignmentForm(); renderDashboard(); renderUserAdmin();
  }).catch((error) => { document.body.insertAdjacentHTML('afterbegin', `<p class="alert alert-danger m-3">${escapeHtml(error.message)}</p>`); });
})();
