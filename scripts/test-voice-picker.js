const fs = require('fs');
const ts = require('typescript');

const source = fs.readFileSync('lib/voicePicker.ts', 'utf8');
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const mod = { exports: {} };
new Function('exports', 'require', 'module', output)(mod.exports, require, mod);
const {
  getDefaultVoiceIdentifier,
  getVoiceLanguageCode,
  getVoiceLocale,
  groupInstalledVoices,
} = mod.exports;

function expect(value, message) {
  if (!value) throw new Error(message);
}

const voices = [
  { identifier: 'voice-en-us-1', name: 'English One', language: 'en-US' },
  { identifier: 'voice-en-gb', name: 'English UK', language: 'en-GB' },
  { identifier: 'voice-en-us-1', name: 'Duplicate English', language: 'en-US' },
  { identifier: 'voice-en-in', name: 'English India', language: 'en_IN' },
  { identifier: 'voice-hi', name: 'Hindi', language: 'hi-IN' },
  { identifier: 'voice-kn', name: 'Kannada', language: 'kn-IN' },
  { identifier: 'voice-ta', name: 'Tamil', language: 'ta-IN' },
  { identifier: 'voice-te', name: 'Telugu', language: 'te-IN' },
  { identifier: 'voice-bn', name: 'Bengali', language: 'bn-IN' },
  { identifier: 'voice-malformed', name: 'Malformed', language: 'en--US' },
];

const groups = groupInstalledVoices(voices);
expect(groups.length === 1, 'picker should expose exactly one language');
expect(groups[0].key === 'en' && groups[0].label === 'English',
  'the only language should be labeled English');
expect(groups[0].voices.length === 3, 'only distinct, valid English voices should be listed');
expect(groups[0].voices.every(({ voice }) => getVoiceLanguageCode(voice.language) === 'en'),
  'non-English and malformed voices should be hidden');
expect(groups[0].voices.map(({ label }) => label).join(',') === 'Voice 1,Voice 2,Voice 3',
  'English voices should use neutral sequential labels');
expect(new Set(groups[0].voices.map(({ voice }) => voice.identifier)).size === 3,
  'each label should map to a distinct installed identifier');
expect(groups[0].voices.some(({ voice }) => voice.identifier === 'voice-en-us-1'),
  'the installed system identifier should remain available internally');
expect(!groups[0].voices.some(({ label }) => label.startsWith('voice-')),
  'system voice identifiers should not be displayed as labels');

expect(getVoiceLanguageCode('en-US') === 'en', 'English language tags should be recognized');
expect(getVoiceLanguageCode('en_GB') === 'en', 'underscore English tags should be recognized');
expect(getVoiceLanguageCode('eng-Latn-US') === 'eng', 'three-letter English codes should parse');
expect(getVoiceLanguageCode('hi-IN') === 'hi', 'non-English language codes should be identified for filtering');
expect(getVoiceLanguageCode('en--US') === undefined, 'malformed language tags should be rejected');
expect(getVoiceLocale('voice-en-us-1', voices) === 'en-US',
  'US English selection should use its English locale');
expect(getVoiceLocale('voice-en-gb', voices) === 'en-GB',
  'UK English selection should use its English locale');
expect(getVoiceLocale('voice-hi', voices) === 'en-US',
  'a non-English voice identifier should safely resolve to the English locale');
expect(getVoiceLocale(undefined, voices) === 'en-US',
  'system default playback should use the English locale');

expect(getDefaultVoiceIdentifier(voices, 'voice-en-gb') === 'voice-en-gb',
  'an installed saved English voice should be restored exactly');
expect(getVoiceLanguageCode(voices.find(({ identifier }) =>
  identifier === getDefaultVoiceIdentifier(voices, 'voice-hi')).language) === 'en',
  'a saved non-English voice should fall back to an installed English voice');
expect(getVoiceLanguageCode(voices.find(({ identifier }) =>
  identifier === getDefaultVoiceIdentifier(voices, 'unavailable')).language) === 'en',
  'an unavailable saved voice should fall back to an installed English voice');
expect(getDefaultVoiceIdentifier(
  voices.filter(({ language }) => getVoiceLanguageCode(language) !== 'en'),
  'voice-en-us-1'
) === undefined, 'when no English voice is installed, fallback should use system default');
expect(groupInstalledVoices(voices.filter(({ language }) => getVoiceLanguageCode(language) !== 'en'))[0]
  .voices.length === 0, 'no English voices should produce an empty English list, not fabricated options');
console.log('English-only voice picker tests passed');
