# How scoring works

A score from 0 to 100 says how much of a listing's vocabulary your resume covers, counting important words more. It is
plain arithmetic in `src/shared/scoring.ts`: no model, no network. Each listing shows the sum and every term in it.

## Steps

1. **Split into words.** Lowercase, keeping `c++`, `c#` and `.net`. A few spellings are folded together: "quality
   assurance" becomes "QA", "CI/CD" one word, "JS" "JavaScript".
2. **Drop stopwords.** Common English, and words every listing uses ("experience", "team", "senior").
3. **Stem.** Plurals, `-ing`, `-ed`, `-ion` and a final `e` go, so "automated", "automate" and "automation" match.
4. **Find skills.** Phrases from `src/shared/skills.ts`, longest first: "root cause analysis" is one term, not three.
5. **Weigh each term once**, at the highest that applies:

   | Term | Points |
   | --- | --- |
   | Any word or skill in the title | 3 |
   | A skill in the description | 2 |
   | Any other word in the description | 0.25 |

6. **Score** = points of the terms in your resume ÷ points of all terms, as a rounded percentage.

## Worked example

`fixtures/scoring/strong-match.json` against `fixtures/scoring/resume.txt`:

> **QA Test Engineer.** Write test plans and automate hardware tests in Python. Track defects in Jira.

| Terms | In the resume | Missing |
| --- | --- | --- |
| Title, 3 each | QA, test, engineer = 9 | |
| Skills, 2 each | test plan, automation, hardware, Python = 8 | Jira = 2 |
| Other words, 0.25 each | defects = 0.25 | write, track = 0.5 |
| **Total** | **17.25** | **2.5** |

17.25 ÷ 19.75 = **87**. The weak match works out as 2 ÷ 14.5 = **14**. `tests/unit/scoring.test.ts` checks both.
"Write" is missing because the resume says "wrote": the stemmer strips endings and does not know irregular verbs.

## What it does not do

- It counts words, not meaning or years of experience. "No Python needed" counts Python.
- A listing with little text swings widely on a few words. Adzuna sends only about 500 characters, so for one you care
  about, paste the full text with **Add listings by hand**: it merges with the original and is scored again.
- Nice-to-have terms are shown on a listing but do not change its score. Must-have and exclude terms only hide listings.

## Changing it

Edit the weights, stopwords or skills, then raise `SCORING_VERSION`. Stored scores are recomputed at the next start.
