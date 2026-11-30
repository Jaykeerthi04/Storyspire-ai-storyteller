import { isBodyWithinLimit, MAX_REQUEST_BODY_BYTES, validateAiRequest } from './validation.ts';

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

Deno.test('rejects invalid actions and audience modes', () => {
  expect(!validateAiRequest({ action: 'delete-all', prompt: 'hello' }).ok, 'invalid action accepted');
  expect(!validateAiRequest({ action: 'story', prompt: 'hello', audienceMode: 'all' }).ok, 'invalid audience accepted');
  expect(!validateAiRequest({ action: 'image-brief', prompt: 'hello', audienceMode: 'child' }).ok, 'missing story accepted');
});

Deno.test('accepts valid image and story requests', () => {
  expect(validateAiRequest({ action: 'image', prompt: 'a moonlit forest' }).ok, 'image request rejected');
  expect(validateAiRequest({ action: 'story', prompt: 'a moonlit forest', audienceMode: 'child' }).ok, 'story request rejected');
});

Deno.test('enforces the raw request size limit', () => {
  expect(isBodyWithinLimit('x'.repeat(MAX_REQUEST_BODY_BYTES)), 'limit-sized body rejected');
  expect(!isBodyWithinLimit('x'.repeat(MAX_REQUEST_BODY_BYTES + 1)), 'oversized body accepted');
});
