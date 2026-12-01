import { callAiFunction } from './ai-function';

/** Maintained for existing callers; Stability credentials stay server-side. */
export async function generateAIImageFromPrompt(prompt: string): Promise<string | null> {
  try {
    return (await callAiFunction<{ imageUrl: string }>('image', { prompt })).imageUrl || null;
  } catch {
    return null;
  }
}
