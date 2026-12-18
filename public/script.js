'use strict';

const byId = (id) => document.getElementById(id);
const refreshButton = byId('refresh-button');
const apiMetrics = { hits: 0, successes: 0, failures: 0 };
const requestLog = [];
let autoCheckTimer;

function setStatus(name, status, detail) {
  const label = status === 'connected' ? 'Connected'
    : status === 'unconfigured' ? 'Not configured'
      : status === 'partial' ? 'Partial'
        : status === 'checking' ? 'Checking'
          : 'Unavailable';
  byId(`${name}-indicator`).className = `status-dot ${status}`;
  byId(`${name}-status`).textContent = label;
  byId(`${name}-detail`).textContent = detail;
  if (name === 'app') {
    byId('app-live-indicator').className = `live-indicator ${status}`;
  }
}

function updateMetrics() {
  byId('api-hits').textContent = String(apiMetrics.hits);
  byId('api-successes').textContent = String(apiMetrics.successes);
  byId('api-failures').textContent = String(apiMetrics.failures);
}

function renderRequestLog() {
  const body = byId('request-log-body');
  body.replaceChildren();
  for (const entry of requestLog) {
    const row = document.createElement('tr');
    for (const value of [
      entry.timestamp,
      entry.path,
      entry.outcome,
      `${entry.durationMs} ms`
    ]) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.appendChild(cell);
    }
    body.appendChild(row);
  }
  byId('request-log-empty').hidden = requestLog.length > 0;
  byId('request-log-wrap').hidden = requestLog.length === 0;
}

function recordApiCall(path, succeeded, statusCode, startedAt) {
  apiMetrics.hits += 1;
  apiMetrics[succeeded ? 'successes' : 'failures'] += 1;
  requestLog.unshift({
    timestamp: new Date().toLocaleString(),
    path,
    outcome: succeeded
      ? `Success${statusCode ? ` · HTTP ${statusCode}` : ''}`
      : `Failed${statusCode ? ` · HTTP ${statusCode}` : ''}`,
    durationMs: Date.now() - startedAt
  });
  requestLog.length = Math.min(requestLog.length, 50);
  updateMetrics();
  renderRequestLog();
}

async function fetchJson(url) {
  const startedAt = Date.now();
  let statusCode;
  try {
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    statusCode = response.status;
    let payload;
    try {
      payload = await response.json();
    } catch (_) {
      throw new Error('The service returned an unreadable response.');
    }
    if (!response.ok || !payload.success) {
      const error = new Error(payload.error && payload.error.message
        ? payload.error.message
        : 'The request could not be completed.');
      error.apiCode = payload.error && payload.error.code;
      error.durationMs = payload.durationMs;
      throw error;
    }
    recordApiCall(url, true, statusCode, startedAt);
    return payload;
  } catch (error) {
    recordApiCall(url, false, statusCode, startedAt);
    throw error;
  }
}

function renderStatus(payload) {
  const data = payload.data;
  const targets = data.targets || [];
  for (const [targetKey, id] of [['managedInstance', 'cloud'], ['vmSql', 'vm']]) {
    const target = targets.find((item) => item.name === targetKey);
    if (!target) {
      setStatus(id, 'unavailable', 'No status returned');
      continue;
    }
    const detail = target.responseTimeMs !== null && target.responseTimeMs !== undefined
      ? `${target.message || target.status} · ${target.responseTimeMs} ms`
      : target.message || 'Response time unavailable';
    setStatus(id, target.status, detail);
  }
  if (data.checkedAt) {
    byId('last-updated').textContent = `Updated ${new Date(data.checkedAt).toLocaleTimeString()}`;
  }
}

function displayValue(value) {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function renderEmployees(payload) {
  const employees = payload.data.employees;
  if (!Array.isArray(employees)) throw new Error('The service returned invalid employee data.');
  const message = byId('employee-message');
  byId('employee-count').textContent = `${employees.length} ${employees.length === 1 ? 'record' : 'records'}`;
  byId('employee-head').replaceChildren();
  byId('employee-body').replaceChildren();

  if (employees.length === 0) {
    byId('table-wrap').hidden = true;
    message.hidden = false;
    message.className = 'message empty';
    message.replaceChildren(document.createTextNode('The live query returned no employee records.'));
    return;
  }

  const columns = Array.from(new Set(employees.flatMap((employee) => Object.keys(employee))));
  const headerRow = document.createElement('tr');
  for (const column of columns) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = column;
    headerRow.appendChild(th);
  }
  byId('employee-head').appendChild(headerRow);

  const fragment = document.createDocumentFragment();
  for (const employee of employees) {
    const row = document.createElement('tr');
    for (const column of columns) {
      const cell = document.createElement('td');
      const value = displayValue(employee[column]);
      if (column.toLowerCase() === 'source') {
        const pill = document.createElement('span');
        pill.className = 'source-pill';
        pill.textContent = value;
        cell.appendChild(pill);
      } else {
        cell.textContent = value;
      }
      row.appendChild(cell);
    }
    fragment.appendChild(row);
  }
  byId('employee-body').appendChild(fragment);
  message.hidden = true;
  byId('table-wrap').hidden = false;
}

function setActionsDisabled(disabled) {
  document.querySelectorAll('.dashboard-action').forEach((button) => {
    button.disabled = disabled;
  });
}

async function refreshDashboard() {
  setActionsDisabled(true);
  setStatus('app', 'checking', 'Verifying API availability');
  setStatus('cloud', 'checking', 'Checking Managed Instance');
  setStatus('vm', 'checking', 'Checking linked VM SQL target');
  const message = byId('employee-message');
  message.hidden = false;
  message.className = 'message';
  message.replaceChildren();
  const spinner = document.createElement('span');
  spinner.className = 'loading-spinner';
  spinner.setAttribute('aria-hidden', 'true');
  message.append(spinner, document.createTextNode('Loading live employee records…'));
  byId('table-wrap').hidden = true;

  const [healthResult, statusResult, employeeResult] = await Promise.allSettled([
    fetchJson('/api/health'),
    fetchJson('/api/status'),
    fetchJson('/api/employees')
  ]);

  if (healthResult.status === 'fulfilled') {
    const healthy = healthResult.value.data.status === 'healthy';
    setStatus('app', healthy ? 'connected' : 'unavailable',
      healthy ? 'API is responding' : 'API check failed');
  } else {
    setStatus('app', 'unavailable', 'API request failed');
  }

  if (statusResult.status === 'fulfilled') {
    renderStatus(statusResult.value);
  } else {
    setStatus('cloud', 'unavailable', 'Status request failed');
    setStatus('vm', 'unavailable', 'Status request failed');
  }

  if (employeeResult.status === 'fulfilled') {
    try {
      renderEmployees(employeeResult.value);
    } catch (error) {
      showEmployeeError(error.message);
    }
  } else {
    showEmployeeError(employeeResult.reason.message || 'Unable to load live data.');
  }
  if ([healthResult, statusResult, employeeResult].some((result) => result.status === 'rejected')) {
    byId('last-updated').textContent = `Checked ${new Date().toLocaleTimeString()} · some requests failed`;
  }
  setActionsDisabled(false);
}

function showEmployeeError(messageText) {
  byId('employee-count').textContent = '— records';
  const message = byId('employee-message');
  message.hidden = false;
  message.className = 'message error';
  message.textContent = messageText;
  byId('table-wrap').hidden = true;
}

async function testTarget(target) {
  setActionsDisabled(true);
  const id = target === 'cloud' ? 'cloud' : 'vm';
  const path = target === 'cloud' ? '/api/cloud' : '/api/vm';
  setStatus(id, 'checking', 'Testing database connection');
  try {
    const payload = await fetchJson(path);
    setStatus(id, 'connected', `Responded in ${payload.durationMs} ms`);
    byId('last-updated').textContent = `Updated ${new Date(payload.checkedAt).toLocaleTimeString()}`;
  } catch (error) {
    const status = error.apiCode === 'DATABASE_NOT_CONFIGURED' ? 'unconfigured' : 'unavailable';
    const duration = Number.isFinite(error.durationMs) ? ` · ${error.durationMs} ms` : '';
    setStatus(id, status, `${error.message}${duration}`);
  } finally {
    setActionsDisabled(false);
  }
}

async function testBothTargets() {
  setActionsDisabled(true);
  setStatus('cloud', 'checking', 'Testing Managed Instance');
  setStatus('vm', 'checking', 'Testing linked VM SQL target');
  try {
    renderStatus(await fetchJson('/api/status'));
  } catch (_) {
    setStatus('cloud', 'unavailable', 'Status request failed');
    setStatus('vm', 'unavailable', 'Status request failed');
  } finally {
    setActionsDisabled(false);
  }
}

function configureTheme() {
  const themeButton = byId('theme-button');
  const savedTheme = localStorage.getItem('connectivity-monitor-theme');
  const theme = savedTheme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  themeButton.textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
  themeButton.setAttribute('aria-pressed', String(theme === 'dark'));
  themeButton.addEventListener('click', () => {
    const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = nextTheme;
    localStorage.setItem('connectivity-monitor-theme', nextTheme);
    themeButton.textContent = nextTheme === 'dark' ? 'Light mode' : 'Dark mode';
    themeButton.setAttribute('aria-pressed', String(nextTheme === 'dark'));
  });
}

byId('test-cloud-button').addEventListener('click', () => testTarget('cloud'));
byId('test-vm-button').addEventListener('click', () => testTarget('vm'));
byId('test-both-button').addEventListener('click', testBothTargets);
refreshButton.addEventListener('click', refreshDashboard);
byId('auto-check-toggle').addEventListener('change', (event) => {
  if (autoCheckTimer) clearInterval(autoCheckTimer);
  autoCheckTimer = undefined;
  if (event.target.checked) {
    byId('auto-check-state').textContent = 'Checking API and databases every 30 seconds';
    autoCheckTimer = setInterval(async () => {
      const [healthResult, statusResult] = await Promise.allSettled([
        fetchJson('/api/health'),
        fetchJson('/api/status')
      ]);
      if (healthResult.status === 'fulfilled') {
        const healthy = healthResult.value.data.status === 'healthy';
        setStatus('app', healthy ? 'connected' : 'unavailable',
          healthy ? 'API is responding' : 'API check failed');
      } else {
        setStatus('app', 'unavailable', 'API request failed');
      }
      if (statusResult.status === 'fulfilled') {
        renderStatus(statusResult.value);
      } else {
        setStatus('cloud', 'unavailable', 'Status request failed');
        setStatus('vm', 'unavailable', 'Status request failed');
      }
    }, 30000);
  } else {
    byId('auto-check-state').textContent = 'Automatic checks are off';
  }
});

configureTheme();
refreshDashboard();
