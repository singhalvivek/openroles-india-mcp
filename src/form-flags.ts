import type { FormQuestion } from "./types.ts";

/**
 * Questions worth knowing about before starting an application: the ones that can rule a
 * candidate out, or need a fact or a decision of their own.
 */
const FLAGS: [string, RegExp][] = [
  ["residency", /\bbased in\b|\blocated in\b|\breside|\bresiden|\brelocat|current location|currently live/i],
  ["work_authorization", /authori[sz]|\bvisa\b|sponsor|citizen|work permit|right to work|nationality/i],
  ["language", /\b(hindi|kannada|tamil|telugu|marathi|bengali|malayalam|gujarati|german|french|arabic|japanese|spanish|mandarin)\b|fluen|proficien/i],
  ["compensation", /\bctc\b|salary|compensation|expected pay|current pay|\blpa\b/i],
  ["notice_period", /notice period|joining date|start date|earliest.*(start|join)|how soon/i],
  ["declaration", /\baffirm|\battest|\bcertify|\bdeclar|\bi confirm\b|\bi agree\b|\bconsent\b|acknowledg/i],
  ["background_check", /background (check|verification)|criminal|convict|\bbgv\b/i],
  ["recorded_interview", /ai interview|recorded (video|interview)|video interview|brighthire|one-way interview/i],
  ["clearance", /security clearance|\bclearance\b/i],
];

export interface FormFlag {
  kind: string;
  question: string;
  required: boolean;
}

export function formFlags(questions: FormQuestion[]): FormFlag[] {
  const out: FormFlag[] = [];
  for (const q of questions) {
    const text = `${q.label} ${q.help ?? ""}`;
    for (const [kind, re] of FLAGS) if (re.test(text)) out.push({ kind, question: q.label, required: q.required });
  }
  return out;
}
