import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export interface ExtractedDocumentItem {
  docType: string;
  validUpto: string;
  rawText: string;
}

export interface ExtractedDocPayload {
  detectedVehicleNumber: string;
  registrationDate: string;
  vehicleClass: string;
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
    'Analyze this Indian vehicle document image carefully (it could be an mParivahan screenshot, Virtual RC, Insurance policy, PUCC certificate, Fitness certificate, Tax receipt, Permit, or Challan).',
    'Extract accurately:',
    '1. detectedVehicleNumber: Find the FULL vehicle registration number exactly as printed in the image (for example: "WB16BG9234", "WB 16 BG 9234", "KA02HC21", "MH12AB1234").',
    '   - Check everywhere: top header, centered bold plate numbers, "Vehicle Number", "Vehicle No", "Reg. No.", "Registration No.", "Regn No".',
    '   - Return the FULL plate verbatim (state code + RTO digits + series + number). NEVER shorten it to only the last 4 digits.',
    '   - If no vehicle number is present or the field is blank, return "".',
    '2. registrationDate: Registration / Issue Date normalized to YYYY-MM-DD if shown, otherwise "". Do NOT include Registration Date in the documents expiry list.',
    '3. vehicleClass: Vehicle class/fuel summary if shown, otherwise "".',
    '4. documents: Extract EVERY validity / expiry / due date shown (such as Fitness Valid UpTo, Tax Valid UpTo, Insurance Valid UpTo / Policy Expiry / Period of Insurance To, PUCC Valid UpTo / Valid Till, Permit Valid UpTo, RC Valid UpTo, Authorization Valid UpTo).',
    '   - Normalize every date (e.g. "16-Mar-2023", "04/04/2024", "29-04-2027") into strict "YYYY-MM-DD" format.',
    '   - If Tax Valid UpTo says "LTT" or "Life Time" or "Lifetime", set validUpto to "LTT".',
    '   - Use clean short docType labels: "Fitness", "Tax", "Insurance", "PUCC", "Permit", "RC".',
  ].join('\n');

  let response;
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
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
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are a precise vehicle document OCR extractor. Always extract the exact full vehicle registration number printed in the document without truncating or inventing anything.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedVehicleNumber: {
                type: Type.STRING,
                description:
                  'Exact full vehicle registration number printed in the image (e.g. WB16BG9234 or KA02HC21), or empty string if blank/not shown.',
              },
              registrationDate: {
                type: Type.STRING,
                description: 'Registration Date in YYYY-MM-DD format if visible, else empty string.',
              },
              vehicleClass: {
                type: Type.STRING,
                description: 'Short vehicle class and fuel type summary if visible, else empty string.',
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
                        'Short document name like Fitness, Tax, Insurance, PUCC, Permit, RC.',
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
            required: ['detectedVehicleNumber', 'registrationDate', 'vehicleClass', 'documents'],
          },
        },
      });
      break;
    } catch (err: unknown) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
      if (isTransient && attempt < 2) {
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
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
