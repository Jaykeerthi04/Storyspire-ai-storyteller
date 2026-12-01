const meaningfulPromptPattern = /[\p{L}\p{N}]/u;

export function isMeaningfulStoryPrompt(prompt: string): boolean {
  return meaningfulPromptPattern.test(prompt);
}
