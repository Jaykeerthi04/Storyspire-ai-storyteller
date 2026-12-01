import { callAiFunction } from './ai-function';

/** Maintained for existing callers; Gemini credentials remain server-side. */
export async function generateGeminiImageFromPrompt(prompt: string): Promise<string> {
  const result = await callAiFunction<{ imageUrl: string }>('image', { prompt });
  if (!result.imageUrl) throw new Error('The image provider returned no image.');
  return result.imageUrl;
}
