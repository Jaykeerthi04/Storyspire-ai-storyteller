# StorySpire — AI Storyteller

![CI](https://github.com/Jaykeerthi04/Storyspire-ai-storyteller/actions/workflows/ci.yml/badge.svg)

StorySpire is a cross-platform storybook app built with React Native and Expo. It helps readers create stories for children or adults, view AI-generated illustrations, save stories to a personal library, and listen with text-to-speech narration. Story generation uses Gemini first, with OpenRouter as a fallback. Pollinations AI is the primary illustration provider, with optional Gemini and Stability fallbacks when configured.

**Repository**: https://github.com/Jaykeerthi04/storyspire-ai-storyteller

## 📲 Download

[⬇️ Download the latest Android APK](https://github.com/Jaykeerthi04/Storyspire-ai-storyteller/releases/latest)

> Install the APK and allow "install unknown apps" if your phone asks. Built with Expo EAS.

## 📷 App Preview

| Login | Home Toggle | AI Story Generation | Home |
|---|---|---|---|
| <img src="assets/login.png" width="200"> | <img src="assets/home-toggle.png" width="200"> | <img src="assets/story-generate.jpeg" width="200"> | <img src="assets/home.png" width="200"> |

| TTS Settings | Voice Selection | My Library | Profile |
|---|---|---|---|
| <img src="assets/tts-settings.png" width="200"> | <img src="assets/tts-settings-voice.png" width="200"> | <img src="assets/library.png" width="200"> | <img src="assets/profile.png" width="200"> |

## 🚀 Key Highlights

- 🤖 AI-powered story generation with Gemini and OpenRouter fallback
- 🎨 AI-generated story illustrations with Pollinations-first provider architecture
- 🧒 Child and adult storytelling modes
- 📚 Personal story library with favorites
- 🔊 Text-to-speech narration with pause, resume and playback controls
- 🎙️ English voice selection with saved user preferences
- 🌗 Consistent light and dark themes
- 🔐 Supabase authentication and Row Level Security
- 🛡️ Server-side API key protection and per-user AI generation quotas
- 📱 Installable Android APK built using Expo EAS

## 🛠️ Built With

- **Frontend:** React Native, Expo SDK 54, TypeScript
- **Navigation:** Expo Router
- **Backend:** Supabase
- **Database:** PostgreSQL
- **Authentication:** Supabase Auth
- **Serverless:** Supabase Edge Functions
- **AI:** Google Gemini, OpenRouter, Pollinations AI
- **Speech:** Expo Speech
- **Android Builds:** Expo Application Services (EAS)  
  
## Features

- **AI story generation:** Turn a short idea into a complete story.
- **Child and adult modes:** Choose the audience and corresponding story style.
- **AI-generated illustrations:** Generate a cover illustration for a story.
- **Story library:** Save, read, favorite, and delete stories.
- **Text-to-speech narration:** Listen to story text with playback controls, including pause and resume, restart, and stop.
- **English voice selection:** Choose from installed English voices; the selected voice preference is saved with the user profile.
- **Light and dark themes:** Switch themes in the app.
- **Authentication and profile:** Sign in with Supabase Auth and keep story data associated with the account.

## Additional documentation

- [Supabase setup](docs/SUPABASE_SETUP.md)
- [Password reset setup](docs/PASSWORD_RESET_SETUP.md)
- [Expo password reset guide](docs/EXPO_PASSWORD_RESET_GUIDE.md)
- [Expo Go password reset setup](docs/EXPO_GO_PASSWORD_RESET.md)
- [Password reset implementation note](docs/PASSWORD_RESET_FINAL.md)
- [TTS resume implementation note](docs/TTS_RESUME_FIX.md)
- [All additional guides](docs/README.md)

## Technology

- **Mobile app:** React Native, Expo SDK 54, TypeScript, Expo Router
- **Backend:** Supabase Auth, Postgres Database, and authenticated Edge Functions
- **Story providers:** Gemini first, with OpenRouter as fallback
- **Illustration providers:** Pollinations is the primary provider, followed by Gemini and Stability when configured
- **Speech:** Expo Speech

Supabase Storage is part of the Supabase platform, but the current app stores the generated illustration value in the story's `image_url` field; the checked-in migrations do not create a Storage bucket.

## Architecture and security

The app calls the `ai-generate` Supabase Edge Function with the signed-in user's session. Story and image provider credentials are configured as server-side Edge Function secrets; do not put them in the mobile app, `.env`, Expo config, or `EXPO_PUBLIC_` variables.

The function verifies the caller's Supabase JWT, validates requests, and consumes an atomic per-user daily quota before provider calls. The checked-in database migrations enable Row Level Security for profiles and stories and restrict access to each user's own records. The quota migration grants authenticated users access to the quota RPC, not direct access to the quota table.

## Setup

### Prerequisites

- Node.js and npm
- A Supabase project
- Gemini and OpenRouter API keys for story generation
- A Pollinations API key for primary illustration generation
- Expo Go for device testing, or an Android emulator/device
- Supabase CLI via `npx` for database and Edge Function setup

### 1. Clone and install

```bash
git clone https://github.com/Jaykeerthi04/Storyspire-ai-storyteller.git
cd Storyspire-ai-storyteller
npm install
```

### 2. Configure the app's Supabase connection

Copy `.env.example` to `.env` in the repository root and fill in the public URL and anon/publishable key from your Supabase project:

```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-or-publishable-key
```

These are client-side project connection values, not provider secrets. Never place a service-role key or AI provider key in `.env` or any `EXPO_PUBLIC_` variable. Keep `.env` local and do not commit real credentials.

### 3. Apply the database migrations

Link the Supabase CLI to your project and inspect its migration state:

```bash
npx supabase login
npx supabase link --project-ref your-project-ref
npx supabase migration list
```

The migrations create the profiles and stories schema, profile creation trigger, TTS preference columns, and AI generation rate limits. Review `supabase/migrations/` and the migration list before applying them.

**New-project migration note:** `20250101000001_add_tts_preferences_to_profiles.sql` is a legacy migration that assumes `profiles` already exists, while the checked-in profiles schema is created by a later migration. On a new project where that legacy migration has not run, mark it as applied before `db push`; the later TTS reconciliation migration adds the preference columns after `profiles` exists:

```bash
npx supabase migration repair 20250101000001 --status applied
```

Only use `migration repair` after confirming the target project has not already applied or recorded this migration. For an existing project, inspect `npx supabase migration list` and reconcile its migration history before changing it.

After confirming the migration history is correct, apply the pending migrations:

```bash
npx supabase db push
```

### 4. Configure Edge Function secrets

Set provider credentials in Supabase's function secrets. Use your own values in your terminal; the examples below are placeholders:

```bash
npx supabase secrets set GEMINI_API_KEY=your-gemini-key
npx supabase secrets set OPENROUTER_API_KEY=your-openrouter-key
npx supabase secrets set POLLINATIONS_API_KEY=your-pollinations-key
```

Gemini and OpenRouter are tried in that order for story generation. Pollinations is first for image generation; Gemini and Stability are image fallbacks when their keys are configured. To enable the Stability fallback, set `STABILITY_API_KEY` as a Supabase secret. Never commit actual keys or paste them into application configuration.

### 5. Deploy the Edge Function

```bash
npx supabase functions deploy ai-generate
```

The function uses the caller's JWT and Supabase's configured project credentials; do not add a service-role key to the app or this function's client configuration.

### 6. Start Expo

```bash
npm run dev
```

Scan the Expo CLI QR code with Expo Go, or run the app using an available emulator workflow. For a web export:

```bash
npm run build:web
```

## Build an Android APK with EAS

The checked-in `eas.json` defines a `preview` profile for internal distribution and an Android APK. The Expo config also contains the Android package identifier and EAS project ID.

1. Install or invoke the EAS CLI and authenticate:

   ```bash
   npx eas-cli@latest login
   ```

2. Start the preview APK build:

   ```bash
   npx eas-cli@latest build --platform android --profile preview
   ```

3. Follow the build status and download instructions printed by EAS when the build completes.

The preview profile is for internal distribution; it is not the Play Store production profile.

## Tests and checks

Run the available project checks:

```bash
npm run typecheck
npm run lint
npm run test:supabase
node scripts/test-story-prompts.js
node scripts/test-voice-picker.js
node scripts/test-ai-provider-diagnostics.js
```

`npm run test:supabase` checks the configured Supabase connection and requires the two `EXPO_PUBLIC_SUPABASE_*` variables in `.env`. The Node regression scripts run locally and do not deploy the Edge Function.

## Troubleshooting

- **Supabase connection or sign-in fails:** Confirm the project URL and anon/publishable key in `.env`, then restart Expo. Ensure the migrations have been applied.
- **Story generation returns an error:** Confirm the `ai-generate` function is deployed, the user is signed in, and both `GEMINI_API_KEY` and `OPENROUTER_API_KEY` are set as function secrets. Check the Supabase Edge Function logs for sanitized provider diagnostics and provider configuration status.
- **Image generation fails:** Confirm `POLLINATIONS_API_KEY` is configured. If using fallbacks, set the corresponding Gemini or Stability secret as well.
- **APK build fails:** Verify EAS authentication and project access, then confirm the `preview` profile and Android package configuration in `eas.json` and `app.config.js`.
- **Narration is unavailable or sounds different:** Available voices depend on the device's installed speech engines and English voices. Check device audio settings and install/configure an English system voice if none is available.

## Repository layout

```text
app/                          Expo Router screens and routes
contexts/                     Authentication and theme state
lib/                          Supabase client and shared utilities
services/                     AI function client, TTS, and app services
supabase/functions/ai-generate/ Authenticated AI Edge Function
supabase/migrations/          Database migrations
scripts/                      Local validation and regression scripts
```
