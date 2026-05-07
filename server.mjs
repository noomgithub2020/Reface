import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';

loadLocalEnv();

const PORT = Number(process.env.PORT ?? 8787);
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENAI_IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL ?? 'gpt-image-2';
const OPENAI_VISION_MODEL = process.env.OPENAI_VISION_MODEL ?? 'gpt-5.4-mini';
const MAX_BODY_BYTES = 30 * 1024 * 1024;
const OPENAI_TIMEOUT_MS = Number(process.env.OPENAI_TIMEOUT_MS ?? 180000);

function loadLocalEnv() {
  if (!existsSync('.env')) {
    return;
  }

  const envFile = readFileSync('.env', 'utf8');

  envFile.split(/\r?\n/).forEach((line) => {
    const trimmedLine = line.trim();

    if (!trimmedLine || trimmedLine.startsWith('#')) {
      return;
    }

    const separatorIndex = trimmedLine.indexOf('=');

    if (separatorIndex === -1) {
      return;
    }

    const key = trimmedLine.slice(0, separatorIndex).trim();
    const rawValue = trimmedLine.slice(separatorIndex + 1).trim();
    const value = rawValue.replace(/^['"]|['"]$/g, '');

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  });
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Origin': '*',
    'Content-Type': 'application/json'
  });
  response.end(JSON.stringify(payload));
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];

    request.on('data', (chunk) => {
      size += chunk.length;

      if (size > MAX_BODY_BYTES) {
        reject(new Error('Image request is too large.'));
        request.destroy();
        return;
      }

      chunks.push(chunk);
    });

    request.on('end', () => {
      try {
        const rawBody = Buffer.concat(chunks).toString('utf8');
        resolve(rawBody ? JSON.parse(rawBody) : {});
      } catch {
        reject(new Error('Request body must be valid JSON.'));
      }
    });

    request.on('error', reject);
  });
}

function buildPrompt(changes, strength) {
  const changeList = changes.map((change, index) => `${index + 1}. ${change}`).join('\n');

  return [
    'Edit this face photo by applying only the selected cosmetic changes listed below.',
    'Do not beautify, retouch, smooth, reshape, recolor, brighten, age, de-age, add makeup, change expression, or alter any feature unless that exact change is explicitly listed.',
    'Every numbered selected change below is mandatory, but no unlisted change is allowed.',
    `Selected cosmetic preview changes:\n${changeList}`,
    `Use an intensity of ${strength} out of 100.`,
    'Preserve the same person, age, identity, pose, expression, glasses, hair, clothes, lighting, and background.',
    'Make the listed change visible, but restrict the edit to the selected facial area only.',
    'For skin edits, retouch only the requested skin issue. Do not smooth all skin unless smoothing is selected.',
    'For shape edits, change only the requested feature shape or contour. Do not change other facial proportions.',
    'For skin tone edits, only change visible face skin tone toward the selected shade. Do not change facial structure.',
    'Keep the result plausible, natural, non-sexual, and suitable for a cosmetic preview.',
    'Do not add text, labels, diagrams, borders, watermarks, extra faces, or collage elements.',
    'Return one clean photorealistic edited image.'
  ].join(' ');
}

async function createOpenAIImageEdit({ imageBase64, mimeType, changes, strength }) {
  if (!OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY is not set on the API server.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), OPENAI_TIMEOUT_MS);
  const startedAt = Date.now();

  console.log(
    `[preview] Sending request to OpenAI model=${OPENAI_IMAGE_MODEL} changes="${changes.join(
      ', '
    )}" strength=${strength}`
  );

  const response = await fetch('https://api.openai.com/v1/images/edits', {
    method: 'POST',
    signal: controller.signal,
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: OPENAI_IMAGE_MODEL,
      images: [
        {
          image_url: `data:${mimeType};base64,${imageBase64}`
        }
      ],
      prompt: buildPrompt(changes, strength),
      output_format: 'png',
      quality: 'medium',
      size: '1024x1536'
    })
  }).finally(() => clearTimeout(timeout));

  const payload = await response.json().catch(() => ({}));
  const durationSeconds = ((Date.now() - startedAt) / 1000).toFixed(1);

  console.log(`[preview] OpenAI responded status=${response.status} duration=${durationSeconds}s`);

  if (!response.ok) {
    const message = payload?.error?.message ?? `OpenAI image edit failed with ${response.status}.`;
    throw new Error(message);
  }

  const firstImage = payload?.data?.[0];
  const b64Json = firstImage?.b64_json;
  const url = firstImage?.url;

  if (b64Json) {
    console.log(`[preview] Received base64 image bytes=${b64Json.length}`);
    return {
      imageUri: `data:image/png;base64,${b64Json}`
    };
  }

  if (url) {
    console.log(`[preview] Received image url`);
    return {
      imageUri: url
    };
  }

  throw new Error('OpenAI response did not include an image.');
}

function extractResponseText(payload) {
  if (typeof payload?.output_text === 'string') {
    return payload.output_text;
  }

  for (const item of payload?.output ?? []) {
    for (const content of item?.content ?? []) {
      if (typeof content?.text === 'string') {
        return content.text;
      }
    }
  }

  return '';
}

function parseValidationJson(rawText) {
  const trimmedText = String(rawText ?? '').trim();
  const jsonText = trimmedText.startsWith('{')
    ? trimmedText
    : trimmedText.match(/\{[\s\S]*\}/)?.[0] ?? '';

  if (!jsonText) {
    throw new Error('OpenAI face validation did not return JSON.');
  }

  const parsed = JSON.parse(jsonText);

  return {
    isHumanFace: Boolean(parsed.isHumanFace),
    reason: String(parsed.reason ?? '')
  };
}

async function validateHumanFaceImage({ imageBase64, mimeType }) {
  if (!OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY is not set on the API server.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), OPENAI_TIMEOUT_MS);
  const startedAt = Date.now();

  console.log(`[validate-face] Sending request to OpenAI model=${OPENAI_VISION_MODEL}`);

  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    signal: controller.signal,
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: OPENAI_VISION_MODEL,
      input: [
        {
          role: 'user',
          content: [
            {
              type: 'input_text',
              text: [
                'Check whether this uploaded image is acceptable for a beauty face preview app.',
                'Return only JSON in this exact shape: {"isHumanFace": boolean, "reason": string}.',
                'Set isHumanFace true only when the image contains at least one clear, real human face.',
                'Reject objects, landscapes, animals, screenshots, cartoons, masks, drawings, bodies without a visible face, and faces that are too hidden or blurry.',
                'Keep reason under 120 characters.'
              ].join(' ')
            },
            {
              type: 'input_image',
              image_url: `data:${mimeType};base64,${imageBase64}`
            }
          ]
        }
      ],
      max_output_tokens: 180
    })
  }).finally(() => clearTimeout(timeout));

  const payload = await response.json().catch(() => ({}));
  const durationSeconds = ((Date.now() - startedAt) / 1000).toFixed(1);

  console.log(`[validate-face] OpenAI responded status=${response.status} duration=${durationSeconds}s`);

  if (!response.ok) {
    const message = payload?.error?.message ?? `OpenAI face validation failed with ${response.status}.`;
    throw new Error(message);
  }

  return parseValidationJson(extractResponseText(payload));
}

const server = http.createServer(async (request, response) => {
  if (request.method === 'OPTIONS') {
    sendJson(response, 204, {});
    return;
  }

  if (request.method === 'GET' && request.url === '/health') {
    sendJson(response, 200, {
      ok: true,
      keyConfigured: Boolean(OPENAI_API_KEY),
      model: OPENAI_IMAGE_MODEL,
      visionModel: OPENAI_VISION_MODEL
    });
    return;
  }

  if (request.method === 'POST' && request.url === '/api/validate-face') {
    try {
      const body = await readJsonBody(request);
      const imageBase64 = String(body.imageBase64 ?? '');
      const mimeType = String(body.mimeType ?? 'image/jpeg');

      if (!imageBase64) {
        sendJson(response, 400, {
          error: 'imageBase64 is required.'
        });
        return;
      }

      console.log(`[validate-face] Request received imageBytes=${imageBase64.length} mime=${mimeType}`);

      const result = await validateHumanFaceImage({
        imageBase64,
        mimeType
      });

      sendJson(response, 200, result);
    } catch (error) {
      console.error('[validate-face] Failed:', error instanceof Error ? error.message : error);
      sendJson(response, 500, {
        error: error instanceof Error ? error.message : 'Unknown server error'
      });
    }
    return;
  }

  if (request.method !== 'POST' || request.url !== '/api/preview') {
    sendJson(response, 404, {
      error: 'Not found'
    });
    return;
  }

  try {
    const body = await readJsonBody(request);
    const imageBase64 = String(body.imageBase64 ?? '');
    const mimeType = String(body.mimeType ?? 'image/jpeg');
    const changes = Array.isArray(body.changes) ? body.changes.map(String).filter(Boolean) : [];
    const strength = Number(body.strength ?? 100);

    if (!imageBase64 || changes.length === 0) {
      sendJson(response, 400, {
        error: 'imageBase64 and at least one selected change are required.'
      });
      return;
    }

    console.log(
      `[preview] Request received imageBytes=${imageBase64.length} mime=${mimeType} changes=${changes.length}`
    );

    const result = await createOpenAIImageEdit({
      imageBase64,
      mimeType,
      changes,
      strength
    });

    sendJson(response, 200, result);
  } catch (error) {
    console.error('[preview] Failed:', error instanceof Error ? error.message : error);
    sendJson(response, 500, {
      error: error instanceof Error ? error.message : 'Unknown server error'
    });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`OpenAI image API server running at http://0.0.0.0:${PORT}`);
  console.log(`Using image model: ${OPENAI_IMAGE_MODEL}`);
  console.log(`Using vision model: ${OPENAI_VISION_MODEL}`);
});
