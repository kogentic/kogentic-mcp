const STATUS_MESSAGES = {
  401: 'Unauthorized: the Kogentic API key is missing, invalid, expired, or revoked.',
  403: 'Forbidden: this API key does not have the required scope.',
  404: 'Not found: the task, run, or project does not exist for this account.',
  409: 'Conflict: the task cannot be changed in its current state.',
  429: 'Rate limited: wait and retry.',
};

export function mapApiError(status, body, retryAfter) {
  const detail = body && (body.message || body.error || (body.error && body.error.message));
  const base = STATUS_MESSAGES[status] || `Kogentic API request failed with status ${status}.`;
  const parts = [base];
  if (typeof detail === 'string' && detail && !base.includes(detail)) parts.push(detail);
  if (status === 429 && retryAfter) parts.push(`Retry-After: ${retryAfter}`);
  return parts.join(' ');
}

export function redactSecret(text, secret) {
  let value = String(text == null ? '' : text);
  if (secret) value = value.split(secret).join('[redacted]');
  return value.replace(/kg_live_[A-Za-z0-9_-]+/g, '[redacted]');
}

export function assertApiKeyFormat(apiKey) {
  if (typeof apiKey !== 'string' || !apiKey) {
    throw new Error('KOGENTIC_API_KEY is required');
  }
  if (/[\r\n\s]/.test(apiKey) || !/^kg_live_[A-Za-z0-9_-]+$/.test(apiKey)) {
    throw new Error('KOGENTIC_API_KEY is not a valid Kogentic API key');
  }
  return apiKey;
}

export function assertObjectId(value, label) {
  if (typeof value !== 'string' || !/^[a-fA-F0-9]{24}$/.test(value)) {
    throw new Error(`${label} must be a 24-character id`);
  }
  return value;
}
