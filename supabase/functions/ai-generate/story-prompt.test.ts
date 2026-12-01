import { buildStoryPrompt } from './story-prompt.ts';

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

Deno.test('child prompt requests concise, structured child stories', () => {
  const prompt = buildStoryPrompt('a kind fox', 'child');
  expect(prompt.includes('100-150 words'), 'missing child word target');
  expect(prompt.includes('5-8 short paragraphs'), 'missing child paragraph target');
  expect(prompt.includes('gentle positive lesson'), 'missing child lesson requirement');
});

Deno.test('adult prompt retains its own 400-600 word target', () => {
  const prompt = buildStoryPrompt('a city at night', 'adult');
  expect(prompt.includes('400-600 words'), 'missing adult word target');
  expect(!prompt.includes('100-150 words'), 'child target leaked into adult prompt');
});

Deno.test('expands short story ideas into complete stories without changing audience targets', () => {
  for (const idea of ['A rabbit who wants to fly', 'A brave little astronaut']) {
    const childPrompt = buildStoryPrompt(idea, 'child');
    const adultPrompt = buildStoryPrompt(idea, 'adult');

    expect(childPrompt.includes(idea), `child prompt omitted short idea: ${idea}`);
    expect(adultPrompt.includes(idea), `adult prompt omitted short idea: ${idea}`);
    expect(childPrompt.includes('Expand even a brief idea into a complete, coherent story'),
      'child prompt does not explain how to expand a short seed');
    expect(adultPrompt.includes('Expand even a brief idea into a complete, coherent narrative'),
      'adult prompt does not explain how to expand a short seed');
    expect(childPrompt.includes('100-150 words'), 'short child prompt lost its word target');
    expect(adultPrompt.includes('400-600 words'), 'short adult prompt lost its word target');
  }
});
