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

const { isMeaningfulStoryPrompt } = loadTypeScriptModule('lib/storyPrompt.ts');
const { validateAiRequest } = loadTypeScriptModule('supabase/functions/ai-generate/validation.ts');
const { buildStoryPrompt } = loadTypeScriptModule('supabase/functions/ai-generate/story-prompt.ts');

for (const idea of ['A rabbit who wants to fly', 'A brave little astronaut']) {
  expect(isMeaningfulStoryPrompt(idea), `frontend rejected short prompt: ${idea}`);
  expect(validateAiRequest({ action: 'story', prompt: idea, audienceMode: 'child' }).ok,
    `Edge Function rejected short prompt: ${idea}`);

  const childPrompt = buildStoryPrompt(idea, 'child');
  const adultPrompt = buildStoryPrompt(idea, 'adult');
  expect(childPrompt.includes(idea), `child generation prompt omitted idea: ${idea}`);
  expect(adultPrompt.includes(idea), `adult generation prompt omitted idea: ${idea}`);
  expect(childPrompt.includes('Expand even a brief idea into a complete, coherent story'),
    'child prompt does not expand short ideas');
  expect(adultPrompt.includes('Expand even a brief idea into a complete, coherent narrative'),
    'adult prompt does not expand short ideas');
  expect(childPrompt.includes('100-150 words'), 'child prompt lost its length target');
  expect(adultPrompt.includes('400-600 words'), 'adult prompt lost its length target');
}

expect(!isMeaningfulStoryPrompt('  !!!  '), 'frontend accepted punctuation-only input');
expect(!validateAiRequest({ action: 'story', prompt: '  !!! ', audienceMode: 'adult' }).ok,
  'Edge Function accepted punctuation-only input');
expect(!validateAiRequest({ action: 'story', prompt: '  ', audienceMode: 'adult' }).ok,
  'Edge Function accepted empty input');
expect(isMeaningfulStoryPrompt('அ astronaut'), 'frontend rejected Unicode story ideas');
console.log('short story prompt regression tests passed');
