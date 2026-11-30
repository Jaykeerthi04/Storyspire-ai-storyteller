import { callAiFunction } from './ai-function';

/** Maintained for existing callers; Pollinations URLs and credentials stay server-side. */
export async function generatePollinationsImageFromPrompt(prompt: string): Promise<string | null> {
  try {
    return (await callAiFunction<{ imageUrl: string }>('image', { prompt })).imageUrl || null;
  } catch {
    return null;
  }
}
