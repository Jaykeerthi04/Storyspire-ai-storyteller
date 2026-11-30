import { callAiFunction } from './ai-function';

/** Maintained for existing callers; Banana credentials stay server-side. */
export async function generateBananaImageFromPrompt(prompt: string): Promise<string | null> {
  try {
    return (await callAiFunction<{ imageUrl: string }>('banana-image', { prompt })).imageUrl || null;
  } catch {
    return null;
  }
}
