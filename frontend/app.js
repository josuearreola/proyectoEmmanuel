/**
 * Lógica del Frontend SPA (Login, Register y CRUD de Usuarios).
 * Consume la API REST a través del proxy inverso Nginx (/api/*).
 */

const API_BASE = '/api';

const state = {
  token: localStorage.getItem('uteq_token') || null,
  user: JSON.parse(localStorage.getItem('uteq_user') || 'null'),
  users: [],
  deletingUserId: null,
  metricsInterval: null,
};

// Elementos del DOM
const els = {
  toast: document.getElementById('toast'),
  authView: document.getElementById('auth-view'),
  dashboardView: document.getElementById('dashboard-view'),
  tabLogin: document.getElementById('tab-login'),
  tabRegister: document.getElementById('tab-register'),
  loginForm: document.getElementById('login-form'),
  loginEmail: document.getElementById('login-email'),
  loginPassword: document.getElementById('login-password'),
  loginError: document.getElementById('login-error'),
  registerForm: document.getElementById('register-form'),
  registerName: document.getElementById('register-name'),
  registerEmail: document.getElementById('register-email'),
  registerPassword: document.getElementById('register-password'),
  registerConfirm: document.getElementById('register-confirm'),
  registerError: document.getElementById('register-error'),
  currentUserName: document.getElementById('current-user-name'),
  currentUserRole: document.getElementById('current-user-role'),
  btnLogout: document.getElementById('btn-logout'),
  statTotal: document.getElementById('stat-total'),
  statAdmins: document.getElementById('stat-admins'),
  statActive: document.getElementById('stat-active'),
  metricCpu: document.getElementById('metric-cpu'),
  metricRam: document.getElementById('metric-ram'),
  metricBw: document.getElementById('metric-bw'),
  metricTemp: document.getElementById('metric-temp'),
  searchInput: document.getElementById('search-users-input'),
  btnNewUser: document.getElementById('btn-new-user'),
  usersTbody: document.getElementById('users-tbody'),
  emptyState: document.getElementById('empty-state'),
  userModal: document.getElementById('user-modal'),
  modalTitle: document.getElementById('modal-title'),
  modalClose: document.getElementById('modal-close'),
  modalCancel: document.getElementById('modal-cancel'),
  userForm: document.getElementById('user-form'),
  userId: document.getElementById('user-id'),
  userName: document.getElementById('user-name'),
  userEmail: document.getElementById('user-email'),
  userPassword: document.getElementById('user-password'),
  userPasswordLabel: document.getElementById('user-password-label'),
  userRole: document.getElementById('user-role'),
  userStatus: document.getElementById('user-status'),
  userFormError: document.getElementById('user-form-error'),
  deleteModal: document.getElementById('delete-modal'),
  deleteMessage: document.getElementById('delete-message'),
  deleteCancel: document.getElementById('delete-cancel'),
  deleteConfirm: document.getElementById('delete-confirm'),
};

let toastTimer = null;
function showToast(message, type = 'success') {
  els.toast.textContent = message;
  els.toast.className = `toast ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 3200);
}

function showError(el, msg) {
  el.textContent = msg;
  el.classList.remove('hidden');
}

function hideError(el) {
  el.textContent = '';
  el.classList.add('hidden');
}

async function apiRequest(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || `Error HTTP ${response.status}`);
    err.status = response.status;
    throw err;
  }
  return data;
}

function setSession(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem('uteq_token', token);
  localStorage.setItem('uteq_user', JSON.stringify(user));
}

function clearSession() {
  state.token = null;
  state.user = null;
  localStorage.removeItem('uteq_token');
  localStorage.removeItem('uteq_user');
  if (state.metricsInterval) {
    clearInterval(state.metricsInterval);
    state.metricsInterval = null;
  }
}

function switchAuthTab(mode) {
  hideError(els.loginError);
  hideError(els.registerError);
  if (mode === 'login') {
    els.tabLogin.classList.add('active');
    els.tabRegister.classList.remove('active');
    els.loginForm.classList.remove('hidden');
    els.registerForm.classList.add('hidden');
  } else {
    els.tabRegister.classList.add('active');
    els.tabLogin.classList.remove('active');
    els.registerForm.classList.remove('hidden');
    els.loginForm.classList.add('hidden');
  }
}

function renderView() {
  if (state.token && state.user) {
    els.authView.classList.add('hidden');
    els.dashboardView.classList.remove('hidden');
    els.currentUserName.textContent = state.user.name;
    els.currentUserRole.textContent = state.user.role;
    els.currentUserRole.className = `role-badge ${state.user.role}`;
    loadUsers();
    loadHostMetrics();
    if (!state.metricsInterval) {
      state.metricsInterval = setInterval(loadHostMetrics, 10000);
    }
  } else {
    els.dashboardView.classList.add('hidden');
    els.authView.classList.remove('hidden');
  }
}

async function loadHostMetrics() {
  try {
    const data = await apiRequest('/metrics/host');
    els.metricCpu.textContent = `${data.cpu_percent}%`;
    els.metricRam.textContent = `${data.ram_percent}% (${Math.round(data.ram_used_mb)} MB)`;
    els.metricBw.textContent = `${data.bandwidth_total_kbps} KB/s`;
    els.metricTemp.textContent = `${data.temperature_c} °C`;
  } catch (_) {
    // non-critical UI telemetry refresh
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderUsersTable(users) {
  els.usersTbody.innerHTML = '';

  const total = users.length;
  const admins = users.filter((u) => u.role === 'admin').length;
  const active = users.filter((u) => u.status === 'active').length;

  els.statTotal.textContent = String(total);
  els.statAdmins.textContent = String(admins);
  els.statActive.textContent = String(active);

  if (total === 0) {
    els.emptyState.classList.remove('hidden');
    return;
  }

  els.emptyState.classList.add('hidden');

  for (const user of users) {
    const tr = document.createElement('tr');
    tr.dataset.testid = `user-row-${user.id}`;
    tr.innerHTML = `
      <td>#${user.id}</td>
      <td><strong>${escapeHtml(user.name)}</strong></td>
      <td>${escapeHtml(user.email)}</td>
      <td><span class="role-badge ${escapeHtml(user.role)}">${escapeHtml(user.role)}</span></td>
      <td><span class="status-badge ${escapeHtml(user.status)}">${user.status === 'active' ? 'Activo' : 'Inactivo'}</span></td>
      <td>
        <div class="actions-cell">
          <button type="button" class="btn btn-outline btn-sm btn-edit" data-id="${user.id}" data-testid="btn-edit-user-${user.id}">Editar</button>
          <button type="button" class="btn btn-danger btn-sm btn-delete" data-id="${user.id}" data-testid="btn-delete-user-${user.id}">Eliminar</button>
        </div>
      </td>
    `;
    els.usersTbody.appendChild(tr);
  }
}

async function loadUsers(search = '') {
  try {
    const query = search ? `?search=${encodeURIComponent(search)}` : '';
    const data = await apiRequest(`/users${query}`);
    state.users = data.users || [];
    renderUsersTable(state.users);
  } catch (err) {
    if (err.status === 401) {
      clearSession();
      renderView();
      showToast('Sesión expirada. Inicia sesión nuevamente.', 'error');
      return;
    }
    showToast(err.message, 'error');
  }
}

function openUserModal(user = null) {
  hideError(els.userFormError);
  if (user) {
    els.modalTitle.textContent = 'Editar Usuario';
    els.userId.value = String(user.id);
    els.userName.value = user.name;
    els.userEmail.value = user.email;
    els.userPassword.value = '';
    els.userPasswordLabel.textContent = 'Nueva contraseña (opcional)';
    els.userRole.value = user.role;
    els.userStatus.value = user.status;
  } else {
    els.modalTitle.textContent = 'Nuevo Usuario';
    els.userId.value = '';
    els.userName.value = '';
    els.userEmail.value = '';
    els.userPassword.value = '';
    els.userPasswordLabel.textContent = 'Contraseña';
    els.userRole.value = 'user';
    els.userStatus.value = 'active';
  }
  els.userModal.classList.remove('hidden');
}

function closeUserModal() {
  els.userModal.classList.add('hidden');
}

function openDeleteModal(user) {
  state.deletingUserId = user.id;
  els.deleteMessage.textContent = `¿Estás seguro de eliminar al usuario "${user.name}" (${user.email})?`;
  els.deleteModal.classList.remove('hidden');
}

function closeDeleteModal() {
  state.deletingUserId = null;
  els.deleteModal.classList.add('hidden');
}

// Event Listeners
els.tabLogin.addEventListener('click', () => switchAuthTab('login'));
els.tabRegister.addEventListener('click', () => switchAuthTab('register'));

els.loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideError(els.loginError);

  const email = els.loginEmail.value.trim();
  const password = els.loginPassword.value;

  if (!email || !password) {
    showError(els.loginError, 'Ingresa correo y contraseña.');
    return;
  }

  try {
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setSession(res.token, res.user);
    els.loginForm.reset();
    showToast(`Bienvenido, ${res.user.name}`);
    renderView();
  } catch (err) {
    showError(els.loginError, err.message);
  }
});

els.registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideError(els.registerError);

  const name = els.registerName.value.trim();
  const email = els.registerEmail.value.trim();
  const password = els.registerPassword.value;
  const confirm = els.registerConfirm.value;

  if (name.length < 2) {
    showError(els.registerError, 'El nombre debe tener al menos 2 caracteres.');
    return;
  }
  if (password.length < 6) {
    showError(els.registerError, 'La contraseña debe tener al menos 6 caracteres.');
    return;
  }
  if (password !== confirm) {
    showError(els.registerError, 'Las contraseñas no coinciden.');
    return;
  }

  try {
    const res = await apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
    setSession(res.token, res.user);
    els.registerForm.reset();
    showToast('Registro completado correctamente.');
    renderView();
  } catch (err) {
    showError(els.registerError, err.message);
  }
});

els.btnLogout.addEventListener('click', () => {
  clearSession();
  switchAuthTab('login');
  renderView();
  showToast('Sesión cerrada.');
});

let searchDebounce = null;
els.searchInput.addEventListener('input', (e) => {
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(() => {
    loadUsers(e.target.value.trim());
  }, 180);
});

els.btnNewUser.addEventListener('click', () => openUserModal(null));
els.modalClose.addEventListener('click', closeUserModal);
els.modalCancel.addEventListener('click', closeUserModal);

els.userForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideError(els.userFormError);

  const id = els.userId.value;
  const payload = {
    name: els.userName.value.trim(),
    email: els.userEmail.value.trim(),
    role: els.userRole.value,
    status: els.userStatus.value,
  };
  if (els.userPassword.value.trim().length > 0) {
    payload.password = els.userPassword.value;
  }

  try {
    if (id) {
      await apiRequest(`/users/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      showToast('Usuario actualizado correctamente.');
    } else {
      await apiRequest('/users', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      showToast('Usuario creado correctamente.');
    }
    closeUserModal();
    await loadUsers(els.searchInput.value.trim());
  } catch (err) {
    showError(els.userFormError, err.message);
  }
});

els.usersTbody.addEventListener('click', (e) => {
  const editBtn = e.target.closest('.btn-edit');
  if (editBtn) {
    const id = Number(editBtn.dataset.id);
    const user = state.users.find((u) => u.id === id);
    if (user) openUserModal(user);
    return;
  }
  const delBtn = e.target.closest('.btn-delete');
  if (delBtn) {
    const id = Number(delBtn.dataset.id);
    const user = state.users.find((u) => u.id === id);
    if (user) openDeleteModal(user);
  }
});

els.deleteCancel.addEventListener('click', closeDeleteModal);
els.deleteConfirm.addEventListener('click', async () => {
  if (!state.deletingUserId) return;
  try {
    await apiRequest(`/users/${state.deletingUserId}`, { method: 'DELETE' });
    closeDeleteModal();
    showToast('Usuario eliminado correctamente.');
    await loadUsers(els.searchInput.value.trim());
  } catch (err) {
    showToast(err.message, 'error');
  }
});

// Inicialización
renderView();
