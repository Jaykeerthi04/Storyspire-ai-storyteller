const fs = require('fs');
const ts = require('typescript');

function loadTypeScriptModule(path) {
  const source = fs.readFileSync(path, 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  new Function('exports', 'require', 'module', output)(mod.exports, require, mod);
  return mod.exports;
}

function expect(value, message) {
  if (!value) throw new Error(message);
}

async function main() {
  const {
    normalizeProviderError,
    providerFailureLog,
    providerHttpError,
    sanitizeProviderErrorMessage,
  } = loadTypeScriptModule('supabase/functions/ai-generate/provider-diagnostics.ts');
  const apiKey = 'secret-provider-key';
  const response = new Response(JSON.stringify({
    error: {
      code: 'rate_limit_exceeded',
      message: `Too many requests. key=${apiKey} see https://provider.example/error?key=${apiKey}`,
    },
  }), { status: 429 });
  const failure = await providerHttpError(
    response,
    'OpenRouter',
    apiKey,
    'The AI service is busy. Please try again shortly.',
    'openai/gpt-4o-mini',
  );
  const log = providerFailureLog(failure, 'OPENROUTER_API_KEY', true);

  expect(log.provider === 'OpenRouter', 'provider name missing from diagnostics');
  expect(log.status === 429, 'HTTP status missing from diagnostics');
  expect(log.code === 'rate_limit_exceeded', 'provider error code missing from diagnostics');
  expect(log.envVar === 'OPENROUTER_API_KEY' && log.envConfigured, 'environment configuration missing');
  expect(!log.message.includes(apiKey), 'API key leaked into diagnostics');
  expect(!log.message.includes('https://'), 'provider URL leaked into diagnostics');
  expect(log.message.includes('[url]'), 'provider URL was not safely redacted');
  expect(!sanitizeProviderErrorMessage(encodeURIComponent(apiKey), [apiKey]).includes(encodeURIComponent(apiKey)),
    'URL-encoded API key leaked into diagnostics');

  const safeMessage = sanitizeProviderErrorMessage(
    'Authorization: Bearer abcdefghijklmnop https://provider.example/path?token=hidden',
  );
  expect(!safeMessage.includes('abcdefghijklmnop'), 'bearer token leaked into message');
  expect(!safeMessage.includes('https://'), 'URL leaked into message');
  expect(!safeMessage.includes('token=hidden'), 'URL token leaked into message');

  const timeout = normalizeProviderError({ name: 'AbortError' }, 'Gemini', 'gemini-key');
  const timeoutLog = providerFailureLog(timeout, 'GEMINI_API_KEY', true);
  expect(timeoutLog.code === 'TIMEOUT' && timeoutLog.status === null, 'timeout diagnostic is incorrect');
  expect(timeoutLog.message === 'Provider request timed out.', 'timeout message is not sanitized');

  console.log('AI provider diagnostics regression tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
