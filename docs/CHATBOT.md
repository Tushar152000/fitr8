# Website support chatbot ("Ask FITR8")

The help chat on every public page of fitr8.com. A visitor asks a question; the bot answers from our
FAQ and nothing else. No sign-in, nothing stored about the visitor. Built 2026-11-28. Not the same
thing as the signed-in AI **coach** (`modules/coach`, Premium, docs/ARCHITECTURE.md §3.4).

- **Answers:** `packages/db/prisma/data/support/*.md` (110 questions, 10 files; facts re-checked against the code 2026-12-02). Human-readable copy of the
  first version: `docs/CHATBOT-FAQ.md`. The `.md` files in `data/support/` are the source of truth.
- **API:** `POST /api/support/chat` in `apps/api/src/modules/support` (public, rate-limited).
- **Model access:** `apps/api/src/modules/ai/support/` (the `SUPPORT_ANSWERER` port, `chat.answerer.ts`: Gemini when `GEMINI_API_KEY` + `SUPPORT_GEMINI_MODEL` are set, else OpenAI on the main `OPENAI_API_KEY` when `AI_PROVIDER=openai` (model `AI_MODELS.openai.support` in `modules/ai/models.ts`), else the keyword mock).
- **Widget:** `apps/web/src/app/(marketing)/_components/support-chat.tsx`, mounted in the marketing layout.

## 1. Add the Gemini key (what your colleague needs)

The bot runs on **Google Gemini with its own key**. It does **not** use `AI_PROVIDER` or the OpenAI /
Anthropic keys: those stay for photo scanning and the coach only. Without a Gemini key it runs on a
**mock** that returns the best keyword match word for word, which is fine for UI work but does not
understand rewording, typos or Hindi.

### Get a key and a model ID (free)

1. Open https://aistudio.google.com/apikey, sign in with a Google account, **Create API key** (the free
   tier needs no card).
2. Pick a current model: https://ai.google.dev/gemini-api/docs/models. Use a fast, cheap **Flash**-class
   model that the free tier includes (check the free-tier column on
   https://ai.google.dev/gemini-api/docs/rate-limits). Copy its exact model ID. Google renames and
   retires models often, which is why the ID is an env setting, not code.

### Local

1. Edit `.env` in the repo root (never commit it):

   ```bash
   GEMINI_API_KEY="AIza..."
   SUPPORT_GEMINI_MODEL="<the model ID from step 2>"
   ```

   Leave `AI_PROVIDER` as it is (the coach, and the fallback for meal reading). The same key also sends
   meal photos and typed meals to Gemini (`apps/api/src/modules/ai/models.ts`). The key alone is fine
   (the bot then stays on OpenAI, or the keyword fallback with `AI_PROVIDER=mock`); a model ID without the key stops the API from starting.

2. Restart the API (`pnpm stop:all && pnpm start:lite`, or restart `pnpm dev`).
3. Open the site (http://localhost:3000), click **Ask FITR8** and try the checks in §5.

### Production (Cloud Run)

Wired in `.github/workflows/ci-cd.yml`, off until you opt in (nothing changes on deploy until step 2):

1. Create the secret once, with the key from AI Studio (never commit it or paste it into a chat):
   `printf %s "$KEY" | gcloud secrets create GEMINI_API_KEY --data-file=- --project=fitlens-prod`.
   To rotate it later: `gcloud secrets versions add GEMINI_API_KEY --data-file=-`, then deploy.
2. Set the GitHub repository variable `SUPPORT_GEMINI_MODEL` to the model ID (Settings, Secrets and
   variables, Actions, Variables). The next deploy sets it on the API and mounts `GEMINI_API_KEY` (the same secret
   `GEMINI_PHOTOS_ENABLED=true` uses for meal reading; it is mounted once either way).

If the variable is set but the secret doesn't exist, the deploy fails (same as the other optional
features). With the variable unset, production runs the bot on OpenAI (`AI_PROVIDER=openai` and its key, already set); switching to Gemini is only the secret and this variable, no code change.
Settings table: docs/RELEASE.md, docs/DEPLOY.md.

### Free tier: read before launch

- **Data use.** Google's free tier may use prompts and responses to improve its products
  (https://ai.google.dev/gemini-api/docs/pricing). The bot only sends the visitor's question, the last
  few chat turns and our public FAQ, but visitors can type anything. The Privacy Policy
  (`packages/contracts/src/legal.ts`, 30 Nov 2026) names OpenAI only, because production runs the bot
  on OpenAI; before setting `SUPPORT_GEMINI_MODEL`, add Google (Gemini) to Privacy §4 and §6. It
  tells visitors not to put personal information in the chat. A paid Gemini key stops Google using
  the questions to improve its products.
- **Limits.** The free tier has low per-minute and per-day request limits per Google project, not
  guaranteed. When Gemini answers 429 or fails, the bot falls back to the best keyword match instead of an
  error, so visitors still get an answer; the failure is logged as a failed `ai_calls` row. Watch that
  count: many failures means it is time for a paid key.
- `SUPPORT_DAILY_LIMIT` (30 per IP per day) also caps what one visitor can use.

## 2. How a question is answered

RAG over the FAQ (2026-12-01; retrieval rebuilt 2026-12-02): the model only ever sees the few FAQ entries
retrieved for the question, and may combine several of them.

```
visitor question (≤ 500 chars) + last 6 turns
  → greeting / thanks / clearly off-topic?  → fixed reply, no model call
       (off-topic = the coach's code/homework/money check, unless the message is about the app:
        "give me a program" or "is there a promo code" go to the FAQ; isOffTopicForSupport)
  → retrieve (support-retriever.ts), hybrid, top 6:
       keyword search (support-search.ts, in memory, BM25):
         question and Keywords line count 3× the answer; light stemming; rare words outweigh common ones
         synonyms + Hinglish (EXPANSIONS: pro → premium, ios → iphone, laptop → website, kitne/paise → price…)
         typo fix against the FAQ's own words (typos.ts); a hit must cover ≥ 34% of what was asked
       + meaning search: cosine over FAQ embeddings (question + keywords + answer; in memory, rebuilt
         when the FAQ changes; OpenAI text-embedding-3-small or Gemini gemini-embedding-001,
         AI_MODELS in models.ts), similarity ≥ 0.25
       the visitor's previous question always takes part: as low-weight keywords and as a second
       embedded query (message + previous); a follow-up ("and on Android?", "is that free?", ≤ 4 words)
       leans on it strongly (0.8), a new question only lightly (0.3)
       merged by weighted reciprocal rank fusion
  → nothing retrieved → "not sure" (WhatsApp / email) + question saved for the team, no model call
  → AI model answers from the retrieved entries only (prompt.ts)
        ├─ answer (combining entries, partial answers allowed) + up to 3 follow-up questions
        │    (only real FAQ questions are kept)
        └─ NO_ANSWER → "I'm not sure" + a "Chat on WhatsApp" button
```

- **With a model key** retrieval catches rewording, typos and Hindi/Hinglish through both halves, and the prompt is
  small (6 entries, not the whole FAQ). The model uses the chat history for follow-ups, combines entries ("free vs
  Premium", "is the coach free?"), answers the part it knows when only part is covered, replies in the visitor's
  language, and says `NO_ANSWER` only when no entry is about the question. It never invents facts.
- **Without a key (mock, local dev)** retrieval is keyword-only and the bot answers with the best entry word for word:
  good for UI work and for checking retrieval, but it can't combine entries or reword. Judge answer quality with a key.
  **If the model or the embeddings fail** the best retrieved match is used (embedding failure falls back to keywords).
- The prompt lives in `apps/api/src/modules/ai/support/prompt.ts` (plain text sent with the retrieved entries on every question).
- The only thing stored is an `ai_calls` row (type `SUPPORT_CHAT`: model, tokens, time). Never the
  visitor's words.
- **Retrieval check:** `support-search.spec.ts` runs about 25 realistic visitor questions (prices, Hinglish, typos,
  follow-ups) against the real `data/support/*.md` files. If an FAQ edit breaks one, fix the entry's `Keywords:` line.

### What the widget does

- Suggestion chips on the empty chat, and after each answer (real FAQ questions, tap to ask).
- The chat is kept in the tab's `sessionStorage`: it survives page changes and refreshes, and "new chat"
  (the circular arrow) clears it.
- Links in answers work: Privacy Policy, Terms, emails and web addresses.
- **Chat on WhatsApp** (shown when the bot has no answer, WhatsApp icon) opens a WhatsApp chat with the
  team, the visitor's question prefilled. "Talk to the team" was removed (2026-12-01, user).

### Questions the bot couldn't answer

Every question the bot can't answer (the model says `NO_ANSWER`, or the keyword mock finds nothing) is
saved for the team in `support_questions`. Open **/admin/support** (Support → Chat questions; admins and
editors): the list is most asked first. Add an answer to the FAQ (§3), then mark the question
**Answered**, or **Ignore** the ones not worth an answer. "Copy as FAQ stubs" gives ready-made
`## Question` headings to paste into a file in `packages/db/prisma/data/support/`.

- Visitor text is sanitised before anything happens to it: emails, web addresses and phone numbers are
  removed, and the cleaned text is what is searched, sent to Gemini and saved. No IP, session or other
  identity is stored. Details: docs/ADMIN.md "Chat questions section".
- Greetings, off-topic questions and ones the FAQ answers are not saved.
- **Privacy Policy:** it already says the help chat saves questions it can't answer, without contact
  details, to improve the FAQ. Keep it in step if what is saved changes.

## 3. Change or add answers

1. Edit the matching file in `packages/db/prisma/data/support/`. Format (one `##` heading per question,
   answer under it, optional last `Keywords:` line for words and phrases people type that the question doesn't
   contain; a whole phrase typed by the visitor, like "free vs premium", gives that entry a boost):

   ```markdown
   ## Can I use FITR8 on a tablet?

   Yes, sign in with the same account. Phone is the best experience.
   Keywords: ipad, tablet, big screen
   ```

2. Load it: `pnpm db:seed` (production: the `fitlens-migrate` job runs the seed on deploy). Removing an
   entry from the files removes it from the bot on the next seed. The bot picks up changes within about
   5 minutes (the FAQ is cached in memory).
3. Rules: plain words, 2 to 4 sentences, true to what the app does today, no medical advice, prices exactly
   as in docs/PREMIUM.md. A question must be unique (its slug is made from it).

Facts still to confirm before launch are listed at the top of `docs/CHATBOT-FAQ.md` (for example the
landing page says 3 free photo scans a day, but the billing rules say photo scans are Premium only; the
bot follows the billing rules).

## 4. Safety

- Answers only from the FAQ; the prompt forbids inventing features, prices or dates and tells the model to
  say `NO_ANSWER` instead.
- Not a doctor: medical, pregnancy, injury and under-18 questions get "general guidance only, ask a
  professional". The visitor's message is wrapped as data and the prompt ignores instructions inside it.
- The widget tells visitors not to share passwords or health details.
- Abuse: strict per-minute rate limit on the route, `SUPPORT_DAILY_LIMIT` per IP per day, 500-character
  questions, 6 turns of history.

## 5. Check it works

```bash
pnpm --filter @fitr8/api test        # unit + e2e (needs Docker for the e2e database)
pnpm db:seed                         # after editing data/support/*.md (dev database)
```

By hand, in the chat, with a Gemini key set:

| Ask                                  | Expect                                            |
| ------------------------------------ | ------------------------------------------------- |
| "is it on adnroid"                   | The iPhone and Android answer (typo understood)   |
| "can i get a routine"                | The weekly workout plan (Premium) answer          |
| "kya ye free hai"                    | A free-plan answer in Hindi or Hinglish           |
| "and how do I cancel?" after pricing | The cancellation answer (follow-up understood)    |
| "is that free?" after the coach      | The coach is Premium, with the price and trial    |
| "free vs premium"                    | Both lists, combined in one answer                |
| "what's the weather?" / "jj"         | "I'm not sure" with a **Chat on WhatsApp** button |
| refresh the page                     | The chat is still there                           |

## 6. Not built yet

- Thumbs up/down on answers (a thumbs-down could feed the same Chat questions list).
- Streaming replies (word by word). Replies are one plain response today.
- The same bot inside the mobile app (Help screen). The endpoint is ready for it.
