import { MODEL_ID, type Judgment, type Rules, activeRules } from "./rules";

export function geminiKey(): string {
  return process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim() || "";
}

export function geminiConfigured(): boolean {
  return geminiKey() !== "";
}

export async function judgeArticle(input: {
  rules: Rules;
  title: string;
  wiki: string;
  revisionId: number;
  sections: Array<{ id: string; title: string; text: string }>;
}): Promise<Judgment> {
  const key = geminiKey();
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
    instruction:
      "Judge only the supplied Wikipedia text against the active rules. Do not rewrite, summarize, or add article text. Return pass, fail, or unsure for the core context and for every section except core. Unsure means the rule or the text is unclear. Echo rules_version and revision_id.",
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
            },
            required: ["rules_version", "revision_id", "core_context", "sections"],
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
