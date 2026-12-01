import { AudienceMode } from '@/types/database';
import { callAiFunction } from './ai-function';

export interface GeneratedStory {
  title: string;
  content: string;
}

export async function generateStory(prompt: string, audienceMode: AudienceMode): Promise<GeneratedStory> {
  return callAiFunction<GeneratedStory>('story', { prompt, audienceMode });
}

export async function generateStoryImage(prompt: string): Promise<string> {
  const result = await callAiFunction<{ imageUrl: string }>('image', { prompt });
  if (!result.imageUrl) throw new Error('The image provider returned no image.');
  return result.imageUrl;
}
