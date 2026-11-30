import { supabase } from '@/lib/supabase';

type AiAction = 'story' | 'image-brief' | 'image' | 'banana-image';
type FunctionErrorBody = { error?: { message?: string } };

/** Calls the authenticated Edge Function. Provider credentials never reach the app. */
export async function callAiFunction<T>(action: AiAction, payload: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('ai-generate', {
    body: { action, ...payload },
  });

  if (error) {
    let message = 'The AI service is unavailable. Please try again.';
    try {
      const body = (await error.context?.json()) as FunctionErrorBody | undefined;
      message = body?.error?.message || message;
    } catch {
      // Keep transport and provider details out of the UI.
    }
    throw new Error(message);
  }

  if (!data || typeof data !== 'object' || 'error' in data) {
    const body = data as FunctionErrorBody | null;
    throw new Error(body?.error?.message || 'The AI service returned an invalid response.');
  }

  return data as T;
}
