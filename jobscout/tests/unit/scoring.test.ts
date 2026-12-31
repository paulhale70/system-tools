import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractTerms, scoreJob } from '@shared/scoring';
import { containsPhrase, htmlToText, searchable, stem, tokenize } from '@shared/text';

const fixture = (name: string) =>
  readFileSync(new URL(`../../fixtures/scoring/${name}`, import.meta.url), 'utf8');
const resume = fixture('resume.txt');
const names = (list: { term: string }[]) => list.map((t) => t.term);

describe('scoreJob on fixtures', () => {
  // Worked by hand; docs/SCORING.md shows the same sums.
  it('scores the strong match 87', () => {
    const r = scoreJob(JSON.parse(fixture('strong-match.json')), resume);
    // Title: QA, test, engineer = 3 x 3 = 9, all matched.
    // Skills: test plan, automation, hardware, Python matched = 8; Jira missing = 2.
    // Words: defects matched = 0.25; write, track missing = 0.5.
    expect(r.matchedWeight).toBe(17.25);
    expect(r.totalWeight).toBe(19.75);
    expect(r.score).toBe(87);
    expect(names(r.missing)).toEqual(['Jira', 'track', 'write']);
    expect(names(r.matched)).toContain('test plan');
  });

  it('scores the weak match 14', () => {
    const r = scoreJob(JSON.parse(fixture('weak-match.json')), resume);
    // Title: data annotation (one phrase), specialist = 6, both missing.
    // Skills: Python matched = 2; labeling, bounding box, annotation guidelines missing = 6.
    // Words: images, follow missing = 0.5.
    expect(r.matchedWeight).toBe(2);
    expect(r.totalWeight).toBe(14.5);
    expect(r.score).toBe(14);
    expect(names(r.matched)).toEqual(['Python']);
  });
});

describe('scoreJob rules', () => {
  it('weights a title match above a body match', () => {
    const inTitle = scoreJob({ title: 'Python', description: 'Jira' }, 'Python').score;
    const inBody = scoreJob({ title: 'Jira', description: 'Python' }, 'Python').score;
    expect(inTitle).toBe(60);
    expect(inBody).toBe(40);
  });

  it('counts each term once, at its title weight', () => {
    expect(scoreJob({ title: 'Python', description: 'python Python PYTHON' }, '').totalWeight).toBe(3);
  });

  it('returns 0 for an empty listing or resume instead of dividing by zero', () => {
    expect(scoreJob({ title: '', description: '' }, resume).score).toBe(0);
    expect(scoreJob({ title: 'QA', description: '' }, '').score).toBe(0);
  });

  it('prefers the longest skill phrase', () => {
    expect(names(extractTerms('root cause analysis').map((t) => ({ term: t.label })))).toEqual([
      'root cause analysis',
    ]);
  });
});

describe('text helpers', () => {
  it.each([
    ['testing', 'test'],
    ['automation', 'automat'],
    ['automated', 'automat'],
    ['automate', 'automat'],
    ['debugging', 'debug'],
    ['companies', 'company'],
    ['boxes', 'box'],
    ['analysis', 'analysis'],
    ['string', 'string'],
  ])('stems %s to %s', (word, expected) => expect(stem(word)).toBe(expected));

  it('keeps symbols that carry meaning and folds aliases', () => {
    expect(tokenize('C++, C# and .NET; Quality Assurance, CI/CD')).toEqual([
      'c++',
      'c#',
      'and',
      '.net',
      'qa',
      'cicd',
    ]);
  });

  it('matches phrases on word boundaries, whatever the punctuation', () => {
    expect(containsPhrase(searchable('Commission-only role'), 'commission only')).toBe(true);
    expect(containsPhrase(searchable('Prepaid internship'), 'paid')).toBe(false);
  });

  it('turns HTML into plain text', () => {
    expect(htmlToText('<p>Test &amp; ship</p><script>x()</script><ul><li>One</li></ul>')).toBe(
      'Test & ship\n\n• One',
    );
  });
});
