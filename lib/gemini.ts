import { MODEL_ID, type Judgment, type Rules, activeRules } from "./rules";
import { loadStoredGeminiKey } from "./settings";

export function environmentGeminiKey(): string {
  return process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim() || "";
}

export async function geminiKey(): Promise<string> {
  const stored = await loadStoredGeminiKey();
  if (stored) return stored;
  return environmentGeminiKey();
}

export async function geminiStatus(): Promise<{
  configured: boolean;
  source: "parent" | "environment" | "none";
  hint: string;
}> {
  const stored = await loadStoredGeminiKey();
  if (stored) {
    return { configured: true, source: "parent", hint: stored.slice(-4) };
  }
  if (environmentGeminiKey()) {
    return { configured: true, source: "environment", hint: "" };
  }
  return { configured: false, source: "none", hint: "" };
}

export async function geminiConfigured(): Promise<boolean> {
  return (await geminiStatus()).configured;
}

export function validGeminiKey(key: string): boolean {
  const trimmed = key.trim();
  return trimmed.length >= 20 && trimmed.length <= 200 && !/\s/.test(trimmed);
}

export async function judgeArticle(input: {
  rules: Rules;
  title: string;
  wiki: string;
  revisionId: number;
  sections: Array<{ id: string; title: string; text: string }>;
  images: Array<{ id: string; text: string }>;
}): Promise<Judgment> {
  const key = await geminiKey();
  if (!key) throw new Error("missing_key");

  const payload = {
    rules_version: input.rules.version,
    revision_id: input.revisionId,
    title: input.title,
    edition: input.wiki,
    core_context: "The title plus the lead section, id core.",
    rules: activeRules(input.rules),
    sections: input.sections.map((section) => ({
      id: section.id,
      title: section.title,
      text: section.text.slice(0, 8000),
    })),
    images: input.images.map((image) => ({
      id: image.id,
      text: image.text.slice(0, 2000),
    })),
    instruction:
      "Judge only the supplied Wikipedia text against the active rules. Do not rewrite, summarize, or add article text. Return pass, fail, or unsure for the core context and for every section except core. For every image, judge the caption and the alt text if alt text is present. Fail the image if the caption or the alt text fails. Unsure means the rule or the text is unclear. Echo rules_version and revision_id.",
  };

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_ID}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": key,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: JSON.stringify(payload) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: "MINIMAL" },
          responseSchema: {
            type: "OBJECT",
            properties: {
              rules_version: { type: "INTEGER" },
              revision_id: { type: "INTEGER" },
              core_context: {
                type: "OBJECT",
                properties: {
                  verdict: { type: "STRING", enum: ["pass", "fail", "unsure"] },
                  reason: { type: "STRING" },
                },
                required: ["verdict", "reason"],
              },
              sections: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    id: { type: "STRING" },
                    verdict: { type: "STRING", enum: ["pass", "fail", "unsure"] },
                    reason: { type: "STRING" },
                  },
                  required: ["id", "verdict", "reason"],
                },
              },
              images: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    id: { type: "STRING" },
                    verdict: { type: "STRING", enum: ["pass", "fail", "unsure"] },
                    reason: { type: "STRING" },
                  },
                  required: ["id", "verdict", "reason"],
                },
              },
            },
            required: ["rules_version", "revision_id", "core_context", "sections", "images"],
          },
        },
      }),
      signal: AbortSignal.timeout(20000),
    },
  );

  if (!response.ok) {
    throw new Error(`gemini_${response.status}`);
  }
  const body = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
  if (!text) throw new Error("gemini_empty");
  return JSON.parse(text) as Judgment;
}
