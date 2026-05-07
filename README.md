# Reface

A mobile app where users upload face images and preview cosmetic facial changes before trying real-world beauty treatments.

## Target Users

The app is for women ages 16-60 who want to see how they might look with different facial changes, beauty treatments, or cosmetic procedure styles.

For users under 18, the app should include extra consent, privacy, and safety care.

## Core Idea

Users upload or take a face image. Then they select one or more facial changes from a list. The app shows a realistic before and after preview.

The app should help users explore looks safely. It should not give medical advice or promise real surgery results.

## Main User Flow

1. Open the app.
2. Upload a face image or take a photo.
3. Choose a facial change from a select list.
4. Adjust the intensity if available.
5. View the before and after result.
6. Save, compare, or try another change.

## Facial Changes

Initial facial change options:

- Smaller nose
- Fuller lips
- Foxy eyes
- Smoother forehead / Botox-style preview
- Different skin tone
- Jawline slimming
- Chin reshaping
- Cheek lift
- Cheek filler
- Brow lift
- Eyelid crease
- Under-eye brightening
- Smile line reduction
- Face slimming
- Skin smoothing
- Acne or scar reduction
- Eyebrow shape
- Hairline adjustment

## MVP Features

- Face image upload
- Camera capture
- Facial change select list
- Before and after preview
- Intensity controls for supported changes
- Reset to original image
- Save preview image
- Basic privacy notice
- Clear disclaimer that previews are simulations only

## Selected Stack

- Mobile app: React Native
- App framework: Expo SDK 54
- Language: TypeScript
- Backend: Local Node API proxy now, Supabase later
- Styling: React Native StyleSheet first, with NativeWind as an optional later choice
- Image generation: OpenAI Images API through `server.mjs`

## Future Features

- Multiple saved looks
- Side-by-side comparison gallery
- AR camera preview
- Hairstyle preview
- Eyeglasses preview
- Makeup style preview
- Consultation notes
- Beauty clinic sharing mode
- Personalized recommendations

## Safety And Privacy

Face images are sensitive personal data.

The app should:

- Ask for clear permission before using photos.
- Avoid storing photos unless the user chooses to save them.
- Let users delete uploaded photos and generated previews.
- Never sell or share face images.
- Use supportive and neutral language.
- Avoid judging whether a user looks better or worse.
- Clearly say the preview is not medical advice.
- Clearly say real-world cosmetic results can be different.

## Development Status

This project has a working Expo prototype with an OpenAI image-edit backend proxy.

The selected mobile stack is React Native, Expo SDK 54, TypeScript, and Supabase.

Expo SDK 54 is used so the app works with Android Expo Go client version 54.0.6.

The current prototype sends the uploaded face image and selected facial changes to `server.mjs`, which calls OpenAI image edits and returns the generated image.

## OpenAI Setup

Create a local environment file or export these variables in your terminal:

```bash
export OPENAI_API_KEY="sk-your-api-key"
export OPENAI_IMAGE_MODEL="gpt-image-2"
export EXPO_PUBLIC_IMAGE_API_URL="http://192.168.1.15:8787/api/preview"
```

Use your computer LAN IP in `EXPO_PUBLIC_IMAGE_API_URL` so Expo Go on your phone can reach the API server.

## Commands

- Install: `npm install`
- API: `npm run api`
- Dev: `npm run dev`
- Build: `npm run build`
- Test: `npm test`
- Lint: `npm run lint`
