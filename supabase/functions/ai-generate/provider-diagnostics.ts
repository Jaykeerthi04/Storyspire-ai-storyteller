export interface ProviderFailureDetails {
  provider: string;
  model?: string;
  status: number | null;
  code: string | null;
  message: string;
  envVar: string;
  envConfigured: boolean;
}

export class ProviderRequestError extends Error {
  readonly provider: string;
  readonly model?: string;
  readonly status: number | null;
  readonly code: string | null;

  constructor(details: Omit<ProviderFailureDetails, 'envVar' | 'envConfigured'>) {
    super(details.message);
    this.name = 'ProviderRequestError';
    this.provider = details.provider;
    this.model = details.model;
    this.status = details.status;
    this.code = details.code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function sanitize(value: string, secrets: string[]): string {
  let safe = value;
  for (const secret of secrets) {
    if (secret) safe = safe.replaceAll(secret, '[redacted]');
  }
  for (const secret of secrets) {
    const encodedSecret = encodeURIComponent(secret);
    if (secret && encodedSecret !== secret) safe = safe.replaceAll(encodedSecret, '[redacted]');
  }
  return safe
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[url]')
    .replace(/\bBearer\s+[^\s,;]+/gi, 'Bearer [redacted]')
    .replace(/([?&](?:key|api_key|token|access_token)=)[^&\s"'<>]+/gi, '$1[redacted]')
    .replace(/\b(?:AIza[0-9A-Za-z_-]{20,}|sk-or-v1-[0-9a-f]{20,})\b/gi, '[redacted]')
    .replace(/\b(Authorization|X-Api-Key)\s*:\s*[^\s,;]+/gi, '$1 [redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

export function sanitizeProviderErrorMessage(message: string, secrets: string[] = []): string {
  return sanitize(message, secrets) || 'Provider request failed.';
}

export async function providerHttpError(
  response: Response,
  provider: string,
  apiKey: string,
  fallbackMessage: string,
  model?: string,
): Promise<ProviderRequestError> {
  let providerCode: string | null = null;
  let providerMessage = fallbackMessage;

  try {
    const body: unknown = JSON.parse((await response.text()).slice(0, 8192));
    const root = isRecord(body) ? body : {};
    const error = isRecord(root.error) ? root.error : root;
    const code = error.code ?? error.status ?? root.code;
    const message = error.message ?? root.message;

    if (typeof code === 'string' || typeof code === 'number') {
      providerCode = sanitize(String(code), [apiKey]).slice(0, 80) || null;
    }
    if (typeof message === 'string') {
      providerMessage = sanitize(message, [apiKey]) || fallbackMessage;
    }
  } catch {
    // Keep the status-based fallback when the provider body is absent or invalid.
  }

  return new ProviderRequestError({
    provider,
    model,
    status: response.status,
    code: providerCode,
    message: providerMessage,
  });
}

export function normalizeProviderError(
  error: unknown,
  provider: string,
  apiKey: string,
  model?: string,
): ProviderRequestError {
  if (error instanceof ProviderRequestError) return error;

  const errorName = isRecord(error) && typeof error.name === 'string' ? error.name : '';
  const errorMessage = error instanceof Error ? error.message : 'Provider request failed.';
  const code = errorName === 'AbortError' ? 'TIMEOUT' : 'NETWORK_OR_RESPONSE_ERROR';
  const message = errorName === 'AbortError'
    ? 'Provider request timed out.'
    : sanitize(errorMessage, [apiKey]) || 'Provider request failed.';

  return new ProviderRequestError({
    provider,
    model,
    status: null,
    code,
    message,
  });
}

export function providerFailureLog(
  error: ProviderRequestError,
  envVar: string,
  envConfigured: boolean,
): ProviderFailureDetails {
  return {
    provider: error.provider,
    ...(error.model ? { model: error.model } : {}),
    status: error.status,
    code: error.code,
    message: error.message,
    envVar,
    envConfigured,
  };
}
