export type InstalledVoice = {
  identifier: string;
  name: string;
  language: string;
};

export type VoicePickerItem = {
  voice: InstalledVoice;
  label: string;
};

export type VoiceLanguageGroup = {
  key: string;
  label: string;
  locale: string;
  voices: VoicePickerItem[];
};

const supportedLanguages = [
  { code: 'en', label: 'English', locale: 'en-US' },
] as const;

export function getVoiceLanguageCode(language?: string): string | undefined {
  const raw = (language || '').trim().replace(/_/g, '-');
  const [languageCode, ...subtags] = raw.split('-');
  if (!/^[A-Za-z]{2,3}$/.test(languageCode || '')) return undefined;
  if (subtags.some((part) => !part || !/^[A-Za-z0-9]{1,8}$/.test(part))) return undefined;
  return languageCode.toLowerCase();
}

export function getVoiceLocale(identifier: string | undefined, voices: InstalledVoice[]): string {
  const voice = voices.find((candidate) => candidate.identifier === identifier);
  return getVoiceLanguageCode(voice?.language) === 'en'
    ? voice?.language.replace(/_/g, '-') || 'en-US'
    : 'en-US';
}

export function groupInstalledVoices(
  voices: InstalledVoice[],
  preferredIdentifier?: string | null
): VoiceLanguageGroup[] {
  const unique = new Map<string, InstalledVoice>();
  voices.forEach((voice) => {
    if (!voice.identifier || unique.has(voice.identifier)) return;
    if (!supportedLanguages.some(({ code }) => code === getVoiceLanguageCode(voice.language))) return;
    unique.set(voice.identifier, voice);
  });

  return supportedLanguages.map(({ code, label, locale }) => {
    const installed = [...unique.values()]
      .filter((voice) => getVoiceLanguageCode(voice.language) === code)
      .sort((left, right) => {
        if (left.identifier === preferredIdentifier) return -1;
        if (right.identifier === preferredIdentifier) return 1;
        return left.name.localeCompare(right.name);
      })
      .slice(0, 5);

    return {
      key: code,
      label,
      locale,
      voices: installed.map((voice, index) => ({ voice, label: `Voice ${index + 1}` })),
    };
  });
}

export function getDefaultVoiceIdentifier(
  voices: InstalledVoice[],
  savedIdentifier?: string | null
): string | undefined {
  const installed = new Set(
    groupInstalledVoices(voices, savedIdentifier)
      .flatMap((group) => group.voices.map(({ voice }) => voice.identifier))
  );
  if (savedIdentifier && installed.has(savedIdentifier)) return savedIdentifier;
  return groupInstalledVoices(voices)
    .find((group) => group.key === 'en')
    ?.voices[0]?.voice.identifier;
}
