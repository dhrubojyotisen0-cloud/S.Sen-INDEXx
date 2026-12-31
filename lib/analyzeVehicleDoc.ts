import { createVerify } from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export interface ExtractedDocumentItem {
  docType: string;
  validUpto: string;
  rawText: string;
}

export interface ExtractedDocPayload {
  detectedVehicleNumber: string;
  rcStatus: string;
  vehicleClass: string;
  fuelType: string;
  vehicleAge: string;
  registrationDate: string;
  documents: ExtractedDocumentItem[];
}

export class AnalyzeDocError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const FIREBASE_PROJECT_ID =
  (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim() ||
  'precise-conduit-68spf';
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const MAX_BASE64_LENGTH = 12_000_000;
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

let cachedCerts: { keys: Record<string, string>; expiresAt: number } = {
  keys: {},
  expiresAt: 0,
};

function parseMaxAgeSeconds(cacheControlHeader: string | null): number {
  if (!cacheControlHeader) return 3600;
  const match = cacheControlHeader.match(/max-age=(\d+)/i);
  const parsed = match ? Number(match[1]) : 3600;
  return Number.isFinite(parsed) && parsed > 60 ? parsed : 3600;
}

async function getFirebasePublicCerts(
  forceRefresh = false
): Promise<Record<string, string>> {
  const nowMs = Date.now();
  if (!forceRefresh && nowMs < cachedCerts.expiresAt && Object.keys(cachedCerts.keys).length > 0) {
    return cachedCerts.keys;
  }

  const res = await fetch(GOOGLE_CERTS_URL, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new AnalyzeDocError(503, 'Unable to verify session right now. Please try again.');
  }
  const keys = (await res.json()) as Record<string, string>;
  const maxAgeSec = parseMaxAgeSeconds(res.headers.get('cache-control'));
  cachedCerts = {
    keys,
    expiresAt: nowMs + maxAgeSec * 1000,
  };
  return keys;
}

export async function verifyFirebaseBearerToken(
  authHeader: string | string[] | undefined
): Promise<{ uid: string; email?: string }> {
  const headerVal = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!headerVal || typeof headerVal !== 'string') {
    throw new AnalyzeDocError(401, 'Please sign in with Google to scan documents.');
  }
  const match = headerVal.match(/^Bearer\s+([^\s]+)$/i);
  const token = match?.[1]?.trim();
  if (!token) {
    throw new AnalyzeDocError(401, 'Please sign in with Google to scan documents.');
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((p) => !p)) {
    throw new AnalyzeDocError(401, 'Invalid session token.');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg?: unknown; kid?: unknown };
  let payload: {
    aud?: unknown;
    iss?: unknown;
    sub?: unknown;
    exp?: unknown;
    iat?: unknown;
    auth_time?: unknown;
    email?: unknown;
    email_verified?: unknown;
    phone_number?: unknown;
  };

  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as typeof header;
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as typeof payload;
  } catch {
    throw new AnalyzeDocError(401, 'Invalid session token.');
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new AnalyzeDocError(401, 'Invalid session token.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    payload.aud !== FIREBASE_PROJECT_ID ||
    payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    payload.sub.length > 128 ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300 ||
    typeof payload.auth_time !== 'number' ||
    payload.auth_time > nowSec + 300 ||
    !(
      payload.email_verified === true ||
      (typeof payload.phone_number === 'string' && payload.phone_number.trim().length >= 8)
    )
  ) {
    throw new AnalyzeDocError(401, 'Session expired or unverified. Please sign in again.');
  }

  let certs = await getFirebasePublicCerts(false);
  let pem = certs[header.kid];
  if (!pem) {
    certs = await getFirebasePublicCerts(true);
    pem = certs[header.kid];
  }
  if (!pem) {
    throw new AnalyzeDocError(401, 'Invalid session key. Please sign in again.');
  }

  const verifier = createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureOk = verifier.verify(pem, Buffer.from(sigB64, 'base64url'));
  if (!signatureOk) {
    throw new AnalyzeDocError(401, 'Invalid session signature. Please sign in again.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function analyzeVehicleDocImage(input: {
  imageBase64?: unknown;
  mimeType?: unknown;
}): Promise<ExtractedDocPayload> {
  const { imageBase64, mimeType } = input;

  if (!imageBase64 || typeof imageBase64 !== 'string') {
    throw new AnalyzeDocError(400, 'Please select a document screenshot image first.');
  }

  let cleanBase64 = imageBase64.trim();
  let resolvedMime =
    typeof mimeType === 'string' && mimeType ? mimeType.trim().toLowerCase() : 'image/jpeg';

  const dataUrlMatch = cleanBase64.match(/^data:([^;]+);base64,(.+)$/i);
  if (dataUrlMatch) {
    resolvedMime = (dataUrlMatch[1] || resolvedMime).trim().toLowerCase();
    cleanBase64 = dataUrlMatch[2];
  }

  if (resolvedMime === 'image/jpg') {
    resolvedMime = 'image/jpeg';
  }
  if (!ALLOWED_IMAGE_MIME_TYPES.has(resolvedMime)) {
    throw new AnalyzeDocError(400, 'Unsupported image format. Please upload PNG, JPG, WEBP, or HEIC.');
  }

  cleanBase64 = cleanBase64.replace(/\s+/g, '');
  if (
    !cleanBase64 ||
    cleanBase64.length < 32 ||
    cleanBase64.length > MAX_BASE64_LENGTH ||
    !/^[A-Za-z0-9+/=]+$/.test(cleanBase64)
  ) {
    throw new AnalyzeDocError(400, 'Invalid image payload.');
  }

  const ai = getGeminiClient();
  if (!ai) {
    throw new AnalyzeDocError(
      500,
      'GEMINI_API_KEY is not configured on the server.'
    );
  }

  const prompt = [
    'Analyze this Indian mParivahan / vehicle document screenshot carefully and extract ALL visible fields as structured JSON.',
    'Extract EVERY field accurately:',
    '1. detectedVehicleNumber: FULL registration plate printed at the top (e.g. "WB01BE8087", "WB16BG9234"). Never shorten to last 4 digits. Return "" if not visible.',
    '2. rcStatus: Read the "Vehicle Status" row (or top status badge if Vehicle Status row is absent). Normalize active vehicles (even if top shows "ACTIVE - NON-COMPLIANT" while Vehicle Status says "ACTIVE") to "ACTIVE", and inactive/expired/suspended/not-active to "NON-ACTIVE". Return "" if not visible.',
    '3. vehicleClass: Full "Vehicle Class" text (e.g. "Three Wheeler (Passenger) (3WT)", "Two Wheeler", "Four Wheeler", "Motor Cab"). Return "" if not visible.',
    '4. fuelType: Full "Fuel Type" text (e.g. "LPG ONLY", "CNG", "ELECTRIC", "EV", "BATTERY", "PETROL", "DIESEL", "PETROL/LPG"). Return "" if not visible.',
    '5. vehicleAge: Exact "Vehicle Age" printed in the screenshot (e.g. "1 Years & 1 months", "2 Years & 4 months"). Return "" if not printed.',
    '6. registrationDate: "Registration Date" normalized to strict "YYYY-MM-DD" (e.g. "29-Oct-2025" -> "2025-10-29"). Do NOT put Registration Date inside documents.',
    '7. documents: Extract ALL 5 validity / expiry dates shown:',
    '   - Fitness Valid UpTo -> docType: "Fitness"',
    '   - Tax Valid UpTo -> docType: "Tax" (if "LTT" or "Life Time" or "Lifetime", validUpto: "LTT")',
    '   - Insurance Valid UpTo -> docType: "Insurance"',
    '   - PUCC Valid Upto / PUCC Valid UpTo -> docType: "PUCC"',
    '   - Permit Valid UpTo -> docType: "Permit"',
    '   - RC Valid UpTo (only if explicitly labeled RC Valid UpTo) -> docType: "RC"',
    '   - Normalize all dates (e.g. "28-Oct-2027", "28-Oct-2026", "12-Dec-2030") into strict "YYYY-MM-DD". Preserve original printed date text in rawText.',
  ].join('\n');

  let response;
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: resolvedMime,
                data: cleanBase64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          systemInstruction:
            'You are a precise Indian mParivahan Virtual RC OCR extractor. Extract full vehicle number, Vehicle Status (ACTIVE or NON-ACTIVE), Vehicle Class, Fuel Type, Vehicle Age, Registration Date, and every document expiry date accurately.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedVehicleNumber: {
                type: Type.STRING,
                description:
                  'Exact full vehicle registration number printed in the image, or empty string if not shown.',
              },
              rcStatus: {
                type: Type.STRING,
                description:
                  'Vehicle Status ("ACTIVE" or "NON-ACTIVE") if shown, else empty string.',
              },
              vehicleClass: {
                type: Type.STRING,
                description:
                  'Vehicle Class (e.g. Three Wheeler (Passenger) (3WT), Two Wheeler) if visible, else empty string.',
              },
              fuelType: {
                type: Type.STRING,
                description:
                  'Fuel Type (e.g. LPG ONLY, CNG, PETROL, DIESEL, ELECTRIC) if visible, else empty string.',
              },
              vehicleAge: {
                type: Type.STRING,
                description:
                  'Vehicle Age as printed (e.g. "1 Years & 1 months") if visible, else empty string.',
              },
              registrationDate: {
                type: Type.STRING,
                description: 'Registration Date in YYYY-MM-DD format if visible, else empty string.',
              },
              documents: {
                type: Type.ARRAY,
                description: 'All validity / expiry items found in the image.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    docType: {
                      type: Type.STRING,
                      description:
                        'Short document label: Fitness, Tax, Insurance, PUCC, Permit, or RC.',
                    },
                    validUpto: {
                      type: Type.STRING,
                      description: 'Normalized YYYY-MM-DD date, or "LTT" for Lifetime Tax.',
                    },
                    rawText: {
                      type: Type.STRING,
                      description: 'Original text displayed in the document.',
                    },
                  },
                  required: ['docType', 'validUpto', 'rawText'],
                },
              },
            },
            required: [
              'detectedVehicleNumber',
              'rcStatus',
              'vehicleClass',
              'fuelType',
              'vehicleAge',
              'registrationDate',
              'documents',
            ],
          },
        },
      });
      break;
    } catch (err: unknown) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
      if (isTransient && attempt < 2) {
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
        continue;
      }
      throw new AnalyzeDocError(
        isTransient ? 503 : 502,
        isTransient
          ? 'Document scanner is temporarily busy. Please try again in a moment.'
          : 'Could not process the screenshot right now. Please try again.'
      );
    }
  }

  if (!response) {
    throw new AnalyzeDocError(
      503,
      lastErr instanceof Error ? 'Service temporarily unavailable.' : 'Service temporarily unavailable.'
    );
  }

  const jsonText = (response.text ?? '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();

  if (!jsonText) {
    throw new AnalyzeDocError(502, 'Empty response returned from document analyzer.');
  }

  let parsed: ExtractedDocPayload;
  try {
    parsed = JSON.parse(jsonText) as ExtractedDocPayload;
  } catch {
    throw new AnalyzeDocError(
      502,
      'Could not parse document analysis response. Please try again.'
    );
  }

  if (!parsed || !Array.isArray(parsed.documents)) {
    throw new AnalyzeDocError(
      502,
      'Could not extract structured document dates from image.'
    );
  }

  return parsed;
}
