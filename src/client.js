import { assertApiKeyFormat, assertObjectId, mapApiError, redactSecret } from './errors.js';

const REQUEST_TIMEOUT_MS = 15_000;
const MAX_TITLE = 200;
const MAX_INSTRUCTIONS = 16_000;
const MAX_REASON = 500;

function limitText(value, max, label) {
  if (value == null) return value;
  if (typeof value !== 'string' || value.length > max) {
    throw new Error(`${label} must be at most ${max} characters`);
  }
  return value;
}

export function createKogenticClient({
  apiKey = process.env.KOGENTIC_API_KEY,
  baseUrl = process.env.KOGENTIC_API_BASE_URL,
  fetchFn = globalThis.fetch,
  timeoutMs = REQUEST_TIMEOUT_MS,
} = {}) {
  assertApiKeyFormat(apiKey);
  if (!baseUrl) {
    throw new Error('KOGENTIC_API_BASE_URL is required');
  }

  const root = baseUrl.replace(/\/$/, '');

  async function request(method, path, body) {
    let response;
    try {
      response = await fetchFn(`${root}${path}`, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          authorization: `Bearer ${apiKey}`,
          accept: 'application/json',
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (error) {
      throw new Error(redactSecret(error && error.message ? error.message : 'Kogentic API request failed', apiKey));
    }

    const text = await response.text();
    let parsed = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { message: 'Non-JSON response from Kogentic API' };
      }
    }

    if (!response.ok) {
      const message = redactSecret(
        mapApiError(response.status, parsed, response.headers.get('retry-after')),
        apiKey
      );
      const error = new Error(message);
      error.status = response.status;
      throw error;
    }
    return parsed;
  }

  return {
    listProjects: () => request('GET', '/api/v1/projects'),
    createTask: (input) => {
      assertObjectId(input.project_id, 'project_id');
      limitText(input.title, MAX_TITLE, 'title');
      limitText(input.instructions, MAX_INSTRUCTIONS, 'instructions');
      if (input.base_branch) limitText(input.base_branch, 200, 'base_branch');
      return request('POST', '/api/v1/tasks', input);
    },
    createRemediationRun: (input) => {
      assertObjectId(input.project_id, 'project_id');
      limitText(input.external_alert_id, 200, 'external_alert_id');
      limitText(input.title, MAX_TITLE, 'title');
      if (input.summary) limitText(input.summary, 2000, 'summary');
      return request('POST', '/api/v1/remediation/triggers', input);
    },
    getRunStatus: (taskId) => request('GET', `/api/v1/tasks/${assertObjectId(taskId, 'task_id')}`),
    listRuns: (query = {}) => {
      if (query.project_id) assertObjectId(query.project_id, 'project_id');
      if (query.cursor) limitText(query.cursor, 200, 'cursor');
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (value != null && value !== '') params.set(key, String(value));
      }
      const suffix = params.toString() ? `?${params}` : '';
      return request('GET', `/api/v1/tasks${suffix}`);
    },
    cancelRun: (taskId, reason) => {
      if (reason) limitText(reason, MAX_REASON, 'reason');
      return request(
        'POST',
        `/api/v1/tasks/${assertObjectId(taskId, 'task_id')}/cancel`,
        reason ? { reason } : {}
      );
    },
  };
}
