let csrfTokenCache = null;

export async function ensureCsrfToken(forceRefresh = false) {
  if (csrfTokenCache && !forceRefresh) {
    return csrfTokenCache;
  }
  const response = await fetch('/api/auth/csrf', {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw new Error('Failed to initialize security token.');
  }
  const data = await response.json();
  csrfTokenCache = data.csrfToken;
  return csrfTokenCache;
}

export async function apiRequest(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const isMutating = !['GET', 'HEAD', 'OPTIONS'].includes(method);

  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {}),
  };

  if (isMutating) {
    const token = await ensureCsrfToken();
    headers['X-CSRF-Token'] = token;
  }

  let response = await fetch(url, {
    ...options,
    method,
    headers,
    credentials: 'include',
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  // Refresh CSRF token once if cookie/token rotated
  if (response.status === 403 && isMutating) {
    const cloned = response.clone();
    const errBody = await cloned.json().catch(() => ({}));
    if (errBody.code === 'CSRF_INVALID') {
      const freshToken = await ensureCsrfToken(true);
      headers['X-CSRF-Token'] = freshToken;
      response = await fetch(url, {
        ...options,
        method,
        headers,
        credentials: 'include',
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
    }
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.error || 'Request failed.');
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}
