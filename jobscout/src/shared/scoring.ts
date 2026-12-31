import { SKILLS } from './skills';
import { isStopword, stem, tokenize } from './text';

/** Bump when the method or the word lists change; stored scores are then recomputed at startup. */
export const SCORING_VERSION = 1;

export const WEIGHTS = { title: 3, skill: 2, word: 0.25 } as const;
export type TermKind = keyof typeof WEIGHTS;

export interface ScoredTerm {
  /** The term as the job listing writes it. */
  term: string;
  kind: TermKind;
  weight: number;
}

export interface ScoreResult {
  /** 0 to 100, rounded. */
  score: number;
  matchedWeight: number;
  totalWeight: number;
  matched: ScoredTerm[];
  missing: ScoredTerm[];
}

const SKILL_KEYS = new Map<string, string>();
let longestSkill = 1;
for (const skill of SKILLS) {
  const parts = tokenize(skill).map(stem);
  SKILL_KEYS.set(parts.join(' '), skill);
  longestSkill = Math.max(longestSkill, parts.length);
}

interface Extracted {
  key: string;
  label: string;
  isSkill: boolean;
}

/** Splits text into skill phrases (longest first) and remaining meaningful words. */
export function extractTerms(text: string): Extracted[] {
  const words = tokenize(text);
  const stems = words.map(stem);
  const found = new Map<string, Extracted>();
  for (let i = 0; i < words.length;) {
    let used = 0;
    for (let n = Math.min(longestSkill, words.length - i); n >= 1; n--) {
      const key = stems.slice(i, i + n).join(' ');
      const skill = SKILL_KEYS.get(key);
      if (skill === undefined) continue;
      if (!found.has(key)) found.set(key, { key, label: skill, isSkill: true });
      used = n;
      break;
    }
    if (used === 0) {
      const word = words[i] as string;
      const key = stems[i] as string;
      if (word.length > 1 && !/^\d+$/.test(word) && !isStopword(word) && !found.has(key))
        found.set(key, { key, label: word, isSkill: false });
      used = 1;
    }
    i += used;
  }
  return [...found.values()];
}

/** Everything the resume can match: its skill phrases plus every single word, stemmed. */
export function resumeTermKeys(resume: string): Set<string> {
  const keys = new Set(tokenize(resume).map(stem));
  for (const t of extractTerms(resume)) keys.add(t.key);
  return keys;
}

/**
 * Weighted keyword overlap: the weight of the job's terms found in the resume, divided by the weight of all
 * the job's terms. Each term counts once, at its highest weight. docs/SCORING.md works through an example.
 */
export function scoreJob(
  job: { title: string; description: string },
  resume: string | Set<string>,
): ScoreResult {
  const have = typeof resume === 'string' ? resumeTermKeys(resume) : resume;
  const terms = new Map<string, ScoredTerm>();
  for (const t of extractTerms(job.title))
    terms.set(t.key, { term: t.label, kind: 'title', weight: WEIGHTS.title });
  for (const t of extractTerms(job.description)) {
    if (terms.has(t.key)) continue;
    const kind: TermKind = t.isSkill ? 'skill' : 'word';
    terms.set(t.key, { term: t.label, kind, weight: WEIGHTS[kind] });
  }

  const matched: ScoredTerm[] = [];
  const missing: ScoredTerm[] = [];
  for (const [key, term] of terms) (have.has(key) ? matched : missing).push(term);
  const heaviestFirst = (a: ScoredTerm, b: ScoredTerm) => b.weight - a.weight || a.term.localeCompare(b.term);
  matched.sort(heaviestFirst);
  missing.sort(heaviestFirst);

  const sum = (list: ScoredTerm[]) => list.reduce((total, t) => total + t.weight, 0);
  const matchedWeight = sum(matched);
  const totalWeight = matchedWeight + sum(missing);
  const score = totalWeight === 0 ? 0 : Math.round((100 * matchedWeight) / totalWeight);
  return { score, matchedWeight, totalWeight, matched, missing };
}
