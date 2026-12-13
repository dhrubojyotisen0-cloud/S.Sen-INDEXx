import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

interface ExtractedDocumentItem {
  docType: string;
  validUpto: string;
  rawText: string;
}

interface ExtractedDocPayload {
  detectedVehicleNumber: string;
  registrationDate: string;
  vehicleClass: string;
  documents: ExtractedDocumentItem[];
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.post('/api/analyze-vehicle-doc', async (req, res) => {
    try {
      const { imageBase64, mimeType, vehicleHint } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        vehicleHint?: string;
      };

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Please select a document screenshot image first.' });
        return;
      }

      let cleanBase64 = imageBase64.trim();
      let resolvedMime = typeof mimeType === 'string' && mimeType ? mimeType : 'image/jpeg';

      const dataUrlMatch = cleanBase64.match(/^data:([^;]+);base64,(.+)$/);
      if (dataUrlMatch) {
        resolvedMime = dataUrlMatch[1] || resolvedMime;
        cleanBase64 = dataUrlMatch[2];
      }

      if (!cleanBase64 || cleanBase64.length < 32) {
        res.status(400).json({ error: 'Invalid image payload.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(500).json({
          error: 'GEMINI_API_KEY is not configured. Check Settings > Secrets in AI Studio.',
        });
        return;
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

      const response = await ai.models.generateContent({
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
                      description:
                        'Normalized YYYY-MM-DD date, or "LTT" for Lifetime Tax.',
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

      const jsonText = (response.text ?? '')
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```\s*$/, '')
        .trim();
      if (!jsonText) {
        res.status(502).json({ error: 'Empty response returned from document analyzer.' });
        return;
      }

      let parsed: ExtractedDocPayload;
      try {
        parsed = JSON.parse(jsonText) as ExtractedDocPayload;
      } catch {
        res.status(502).json({ error: 'Could not parse document analysis response. Please try again.' });
        return;
      }

      if (!parsed || !Array.isArray(parsed.documents)) {
        res.status(502).json({ error: 'Could not extract structured document dates from image.' });
        return;
      }

      res.json(parsed);
    } catch (err: unknown) {
      const rawMessage =
        err instanceof Error ? err.message : 'Failed to analyze vehicle document screenshot.';
      console.error('[analyze-vehicle-doc]', err);
      res.status(500).json({ error: rawMessage });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Vehicle Accounts server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
