import { AudienceMode } from '@/types/database';
import { callAiFunction } from './ai-function';

export interface GeneratedStory {
  title: string;
  content: string;
}

/** The Edge Function retains OpenRouter as a fallback without exposing its key. */
export async function generateStoryOpenRouter(prompt: string, audienceMode: AudienceMode): Promise<GeneratedStory> {
  return callAiFunction<GeneratedStory>('story', { prompt, audienceMode });
}
