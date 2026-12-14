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
  let resolvedMime = typeof mimeType === 'string' && mimeType ? mimeType : 'image/jpeg';

  const dataUrlMatch = cleanBase64.match(/^data:([^;]+);base64,(.+)$/);
  if (dataUrlMatch) {
    resolvedMime = dataUrlMatch[1] || resolvedMime;
    cleanBase64 = dataUrlMatch[2];
  }

  if (!cleanBase64 || cleanBase64.length < 32) {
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
    'Analyze this Indian vehicle document image (mParivahan Virtual RC screenshot, Insurance policy, PUCC, Fitness, Tax, Permit, or Challan) carefully and return structured JSON.',
    'Extract EVERY visible detail accurately:',
    '1. detectedVehicleNumber: FULL registration plate printed in the image (e.g. "WB16BG9234", "WB 16 BG 9234"). Never shorten to only last 4 digits. Return "" if not visible.',
    '2. rcStatus: RC Status printed in mParivahan (e.g. "ACTIVE", "NON-ACTIVE", "INACTIVE", "EXPIRED", "SUSPENDED"). Normalize active status to "ACTIVE" and inactive/expired/not-active status to "NON-ACTIVE". Return "" if not visible.',
    '3. vehicleClass: Vehicle Class / Category printed (e.g. "Three Wheeler (Passenger)", "Three Wheeler (Goods)", "Auto Rickshaw", "Two Wheeler", "Motor Cab", "3WT"). Return "" if not visible.',
    '4. fuelType: Fuel Type printed (e.g. "LPG", "CNG", "PETROL/LPG", "PETROL/CNG", "PETROL", "DIESEL", "ELECTRIC", "BIFUEL"). Return "" if not visible.',
    '5. registrationDate: Registration Date normalized to "YYYY-MM-DD" if visible, else "". Do NOT include Registration Date inside documents.',
    '6. documents: Extract EVERY validity / expiry date shown:',
    '   - Fitness Valid UpTo / Fitness Valid Till -> docType: "Fitness"',
    '   - Tax Valid UpTo / Tax Valid Till -> docType: "Tax" (if "LTT" or "Life Time" or "Lifetime", validUpto: "LTT")',
    '   - Insurance Valid UpTo / Policy Expiry / Period of Insurance To -> docType: "Insurance"',
    '   - PUCC Valid UpTo / PUC Valid Till -> docType: "PUCC"',
    '   - Permit Valid UpTo / Permit Valid Till -> docType: "Permit"',
    '   - RC Valid UpTo -> docType: "RC"',
    '   - Normalize all dates (e.g. "16-Mar-2023", "04/04/2024", "29-Apr-2027") into strict "YYYY-MM-DD". Preserve original text in rawText.',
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
            'You are a precise Indian mParivahan RC and vehicle document OCR extractor. Extract the full plate, RC active/non-active status, vehicle class, fuel type, registration date, and every document expiry date exactly as shown.',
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
                  'Vehicle RC Status ("ACTIVE" or "NON-ACTIVE") if shown, else empty string.',
              },
              vehicleClass: {
                type: Type.STRING,
                description:
                  'Vehicle Class (e.g. Three Wheeler (Passenger), Two Wheeler) if visible, else empty string.',
              },
              fuelType: {
                type: Type.STRING,
                description:
                  'Fuel Type (e.g. LPG, CNG, PETROL, DIESEL, ELECTRIC) if visible, else empty string.',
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
      let cleanMsg = msg;
      try {
        const parsedErr = JSON.parse(msg) as { error?: { message?: string } };
        if (parsedErr?.error?.message) cleanMsg = parsedErr.error.message;
      } catch {
        // Keep plain message
      }
      throw new AnalyzeDocError(isTransient ? 503 : 500, cleanMsg);
    }
  }

  if (!response) {
    throw new AnalyzeDocError(
      503,
      lastErr instanceof Error ? lastErr.message : 'Service temporarily unavailable.'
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
