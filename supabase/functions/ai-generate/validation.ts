export const MAX_REQUEST_BODY_BYTES = 32 * 1024;
export const MAX_PROMPT_LENGTH = 12_000;
export const MAX_STORY_LENGTH = 9_000;

export type AiAction = 'story' | 'image-brief' | 'image' | 'banana-image';
export type AudienceMode = 'child' | 'adult';

type ValidatedRequest = {
  action: AiAction;
  prompt: string;
  audienceMode?: AudienceMode;
  story?: string;
};

type ValidationResult =
  | { ok: true; value: ValidatedRequest }
  | { ok: false; message: string };

const actions = new Set<AiAction>(['story', 'image-brief', 'image', 'banana-image']);
const audienceModes = new Set<AudienceMode>(['child', 'adult']);

export function isBodyWithinLimit(raw: string): boolean {
  return new TextEncoder().encode(raw).byteLength <= MAX_REQUEST_BODY_BYTES;
}

export function validateAiRequest(input: unknown): ValidationResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, message: 'Request body must be a JSON object.' };
  }

  const body = input as Record<string, unknown>;
  if (typeof body.action !== 'string' || !actions.has(body.action as AiAction)) {
    return { ok: false, message: 'Unsupported AI request.' };
  }
  if (typeof body.prompt !== 'string') {
    return { ok: false, message: 'Please provide a valid prompt.' };
  }

  const prompt = body.prompt.trim();
  if (!prompt || !/[\p{L}\p{N}]/u.test(prompt) || prompt.length > MAX_PROMPT_LENGTH) {
    return { ok: false, message: 'Please provide a valid prompt.' };
  }

  const action = body.action as AiAction;
  const audienceMode = body.audienceMode;
  if ((action === 'story' || action === 'image-brief') && !audienceModes.has(audienceMode as AudienceMode)) {
    return { ok: false, message: 'Please provide a valid audience mode.' };
  }
  if (audienceMode !== undefined && !audienceModes.has(audienceMode as AudienceMode)) {
    return { ok: false, message: 'Please provide a valid audience mode.' };
  }

  if (action === 'image-brief') {
    if (typeof body.story !== 'string' || body.story.length > MAX_STORY_LENGTH) {
      return { ok: false, message: 'Please provide a valid story excerpt.' };
    }
  }

  return {
    ok: true,
    value: {
      action,
      prompt,
      audienceMode: audienceMode as AudienceMode | undefined,
      story: typeof body.story === 'string' ? body.story : undefined,
    },
  };
}
