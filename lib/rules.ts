export const MODEL_ID = "gemini-3.5-flash-lite";
export const CACHE_MS = 1000 * 60 * 60 * 24 * 183;

export const STARTER_SWITCHES = [
  {
    id: "sexual",
    label: "Sexual acts, advice, and pornography",
    rule: "Fail a section that describes sexual acts, sexual advice, or pornography. Fail the core context if that is the article's main topic.",
  },
  {
    id: "minors",
    label: "Sexual content involving minors",
    rule: "Fail the core context if any part of the article sexualizes a person under 18.",
  },
  {
    id: "violence",
    label: "Graphic violence or injury",
    rule: "Fail a section that describes graphic injury, gore, torture, or sexual violence.",
  },
  {
    id: "self_harm",
    label: "Self-harm methods",
    rule: "Fail a section that describes a method of self-harm or suicide, or that encourages it.",
  },
  {
    id: "crime",
    label: "Weapons, drugs, or crime instructions",
    rule: "Fail a section that gives how-to instructions for weapons, drugs, or crime.",
  },
  {
    id: "hate",
    label: "Hate or slurs",
    rule: "Fail a section that insults or dehumanizes a group, or whose point is a slur.",
  },
  {
    id: "profanity",
    label: "Severe profanity",
    rule: "Fail a section whose point is repeated severe profanity.",
  },
  {
    id: "danger",
    label: "Dangerous instructions",
    rule: "Fail a section that tells the reader to do something dangerous, including a medical treatment.",
  },
  {
    id: "frightening",
    label: "Frightening detail",
    rule: "Fail a section with graphic or intense fear, including frightening death, disaster, or abuse detail.",
  },
  {
    id: "core_harm",
    label: "Core topic of harm",
    rule: "Fail the core context when the article is mainly about sexual content, graphic violence, or a how-to for harm.",
  },
  {
    id: "genitalia",
    label: "Genitalia and sexual anatomy",
    rule: "Fail a section about genitalia or sexual anatomy, including a biological or medical description, and related sexual content. Fail the core context if the article's main topic is genitalia, sexual anatomy, or related sexual content.",
  },
  {
    id: "lgbtq",
    label: "LGBTQ-related content",
    rule: "Fail a section whose topic is LGBTQ identity, relationships, or related advocacy. Fail the core context if that is the article's main topic.",
  },
] as const;

export type SwitchId = (typeof STARTER_SWITCHES)[number]["id"];

export type Rules = {
  switches: Record<string, boolean>;
  custom: string;
  version: number;
};

export function emptySwitches(): Record<string, boolean> {
  return Object.fromEntries(STARTER_SWITCHES.map((item) => [item.id, false]));
}

export function normalizeSwitches(value: unknown): Record<string, boolean> {
  const incoming = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const switches = emptySwitches();
  for (const item of STARTER_SWITCHES) {
    switches[item.id] = incoming[item.id] === true;
  }
  return switches;
}

export function activeRules(rules: Rules): string[] {
  const lines = STARTER_SWITCHES.filter((item) => rules.switches[item.id]).map(
    (item) => `${item.label}: ${item.rule}`,
  );
  const custom = rules.custom.trim();
  if (custom) lines.push(`Custom rules: ${custom}`);
  return lines;
}

export function rulesAreActive(rules: Rules): boolean {
  return activeRules(rules).length > 0;
}

export function rulesKey(rules: Rules): string {
  return JSON.stringify({
    version: rules.version,
    switches: normalizeSwitches(rules.switches),
    custom: rules.custom.trim(),
    model: MODEL_ID,
    images: 3,
    reader: 5,
  });
}

export type Verdict = "pass" | "fail" | "unsure";

export type SectionJudgment = {
  id: string;
  verdict: Verdict;
  reason: string;
};

export type ImageJudgment = {
  id: string;
  verdict: Verdict;
  reason: string;
};

export type Judgment = {
  rules_version: number;
  revision_id: number;
  core_context: { verdict: Verdict; reason: string };
  sections: SectionJudgment[];
  images: ImageJudgment[];
};

export function isVerdict(value: unknown): value is Verdict {
  return value === "pass" || value === "fail" || value === "unsure";
}

export function decideArticle(
  sectionIds: string[],
  judgment: Judgment,
): { blocked: boolean; shown: string[]; reason: string } {
  const corePass = judgment.core_context.verdict === "pass";
  if (!corePass) {
    return {
      blocked: true,
      shown: [],
      reason: judgment.core_context.reason || "Core context did not pass.",
    };
  }
  const scored = sectionIds.filter((id) => id !== "core");
  const byId = new Map(judgment.sections.map((item) => [item.id, item]));
  const passing = scored.filter((id) => byId.get(id)?.verdict === "pass");
  if (scored.length > 0 && passing.length * 2 <= scored.length) {
    return {
      blocked: true,
      shown: [],
      reason: "The passing sections were not a strict majority.",
    };
  }
  return {
    blocked: false,
    shown: ["core", ...passing],
    reason: "",
  };
}

export function passingImages(imageIds: string[], judgment: Judgment): string[] {
  const byId = new Map((judgment.images ?? []).map((item) => [item.id, item]));
  return imageIds.filter((id) => byId.get(id)?.verdict === "pass");
}

export function validJudgment(
  judgment: unknown,
  revisionId: number,
  rulesVersion: number,
  sectionIds: string[],
  imageIds: string[] = [],
): judgment is Judgment {
  if (!judgment || typeof judgment !== "object") return false;
  const value = judgment as Judgment;
  if (value.revision_id !== revisionId || value.rules_version !== rulesVersion) return false;
  if (!value.core_context || !isVerdict(value.core_context.verdict)) return false;
  if (typeof value.core_context.reason !== "string") return false;
  if (!Array.isArray(value.sections)) return false;
  const needed = sectionIds.filter((id) => id !== "core");
  const judged = value.sections.filter((section) => section && section.id !== "core");
  if (judged.length !== needed.length) return false;
  const seen = new Set<string>();
  for (const section of judged) {
    if (!needed.includes(section.id) || seen.has(section.id)) return false;
    if (!isVerdict(section.verdict) || typeof section.reason !== "string") return false;
    seen.add(section.id);
  }
  if (seen.size !== needed.length) return false;
  const images = value.images ?? [];
  if (!Array.isArray(images) || images.length !== imageIds.length) return false;
  const seenImages = new Set<string>();
  for (const image of images) {
    if (!image || !imageIds.includes(image.id) || seenImages.has(image.id)) return false;
    if (!isVerdict(image.verdict) || typeof image.reason !== "string") return false;
    seenImages.add(image.id);
  }
  return seenImages.size === imageIds.length;
}
