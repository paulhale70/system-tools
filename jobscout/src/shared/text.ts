/** Text helpers shared by scoring, filtering and deduplication. No dependencies, no I/O. */

const STOPWORDS = new Set(
  `a an and any are as at be been being both but by can could did do does each either etc for from had has have he her
  his how i if in into is it its may me might more most must my no nor not of off on once only or other our out over own
  per she should so some such than that the their them then there these they this those through to too under until up us
  use used using very via was we well were what when where which while who whom why will with within without would you
  your yours about above after again against all also am because before below between during few further here same
  ability able across among applicant applicants apply based benefit benefits bonus candidate candidates company
  day days degree demonstrated description employee employees employer employment equal equivalent excellent
  experience experienced full good great help high include included includes including job jobs join least level like
  location looking make many minimum month months new note now offer offers one opportunity opportunities part pay
  people plus position preferred provide qualification qualifications range related required requirement requirements
  responsibilities responsibility responsible role salary senior seeking sr jr junior staff lead ii iii iv skill skills strong
  successful take team teams time two three type various want week weeks work working world year years`
    .split(/\s+/)
    .filter(Boolean),
);

export const isStopword = (word: string): boolean => STOPWORDS.has(word);

/** Different spellings of the same thing, folded to one before tokenizing. */
const ALIASES: [RegExp, string][] = [
  [/\bquality[\s-]+assurance\b/g, 'qa'],
  [/\bci\s*\/\s*cd\b|\bci[\s-]cd\b/g, 'cicd'],
  [/\bjs\b/g, 'javascript'],
  [/\bk8s\b/g, 'kubernetes'],
  [/\bartificial intelligence\b/g, 'ai'],
  [/\bmachine learning\b/g, 'ml'],
];

/** Lowercase words, keeping the symbols in terms such as c++, c# and .net. */
export function tokenize(text: string): string[] {
  let t = text.toLowerCase().replace(/[’']s\b/g, '');
  for (const [from, to] of ALIASES) t = t.replace(from, to);
  return t.match(/\.net\b|c\+\+|[cf]#|[\p{L}\p{N}]+/gu) ?? [];
}

const hasVowel = (s: string): boolean => /[aeiouy]/.test(s);
const undouble = (s: string): string => (/([bdfgmnprt])\1$/.test(s) ? s.slice(0, -1) : s);

/** A deliberately small suffix stripper: plurals, -ing, -ed, -ion and a final e. See docs/SCORING.md. */
export function stem(word: string): string {
  let w = word;
  if (!/^[a-z]+$/.test(w)) return w;
  if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
  else if (w.endsWith('sses')) w = w.slice(0, -2);
  else if (w.length > 4 && /(x|z|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);

  if (w.length > 5 && w.endsWith('ing') && hasVowel(w.slice(0, -3))) w = undouble(w.slice(0, -3));
  else if (w.length > 4 && w.endsWith('ed') && !w.endsWith('eed') && hasVowel(w.slice(0, -2)))
    w = undouble(w.slice(0, -2));
  else if (w.length > 5 && /[ts]ion$/.test(w)) w = w.slice(0, -3);

  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}

/** Stemmed text padded with spaces, so ` phrase ` lookups only hit whole words. */
export const searchable = (text: string): string => ` ${tokenize(text).map(stem).join(' ')} `;

/** True when the phrase appears as whole words, in order. `haystack` comes from `searchable`. */
export function containsPhrase(haystack: string, phrase: string): boolean {
  const needle = searchable(phrase);
  return needle.trim() !== '' && haystack.includes(needle);
}

/** True when every word of the phrase appears somewhere. */
export function containsAllWords(haystack: string, phrase: string): boolean {
  const words = tokenize(phrase).map(stem);
  return words.length > 0 && words.every((w) => haystack.includes(` ${w} `));
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
};

/** Turns an HTML fragment from an API into readable plain text. The UI only ever renders text. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<br\s*\/?>|<\/(p|div|li|ul|ol|h[1-6]|tr)>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, code: string) => {
      if (code.startsWith('#')) {
        const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
      }
      return NAMED_ENTITIES[code.toLowerCase()] ?? all;
    })
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
