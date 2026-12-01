# Website support chatbot ("Ask FITR8")

The help chat on every public page of fitr8.com. A visitor asks a question; the bot answers from our
FAQ and nothing else. No sign-in, nothing stored about the visitor. Built 2026-11-28. Not the same
thing as the signed-in AI **coach** (`modules/coach`, Premium, docs/ARCHITECTURE.md §3.4).

- **Answers:** `packages/db/prisma/data/support/*.md` (128 questions, 11 files (11-troubleshooting.md = fixes for common problems)). Human-readable copy of the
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

RAG over the FAQ (2026-12-01): the model only ever sees the few FAQ entries retrieved for the question.

```
visitor question (≤ 500 chars) + last 6 turns
  → greeting / thanks / off-topic?  → fixed reply, no model call
  → retrieve (support-retriever.ts), hybrid, top 5:
       keyword search over the FAQ (typo-tolerant full text)
     + meaning search: cosine over FAQ embeddings (in memory, rebuilt when the FAQ changes;
       OpenAI text-embedding-3-small or Gemini gemini-embedding-001, AI_MODELS in models.ts),
       similarity ≥ 0.35
     merged by reciprocal rank fusion
  → nothing retrieved → "not sure" (WhatsApp / email) + question saved for the team, no model call
  → AI model answers from the retrieved entries only
        ├─ answer + up to 3 follow-up questions (only real FAQ questions are kept)
        └─ NO_ANSWER → "I'm not sure" + a "Chat on WhatsApp" button
```

- **With a model key** retrieval catches rewording, typos and Hindi/Hinglish through the meaning search, and the
  prompt is small (5 entries, not the whole FAQ). The model replies in the visitor's language and says `NO_ANSWER`
  when the retrieved entries don't answer the question, instead of guessing.
- **Without a key (mock)** retrieval is keyword-only and the bot answers with the best match. **If the model or the
  embeddings fail** the best retrieved match is used (embedding failure falls back to keywords).
- Problems ("sign-in isn't working", "my data is missing") get the fix as up to four numbered steps from the
  Troubleshooting topic; answers can combine several retrieved entries; partly covered questions point to WhatsApp
  for the rest (2026-12-01).
- The empty chat's quick questions (`SUGGESTIONS` in the widget) are real FAQ questions word for word: What is
  FITR8? · Is FITR8 free? · What is the AI coach? · Is my data private and safe?
- The prompt lives in `apps/api/src/modules/ai/support/prompt.ts` (plain text sent with the FAQ on every question).
- The only thing stored is an `ai_calls` row (type `SUPPORT_CHAT`: model, tokens, time). Never the
  visitor's words.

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
   answer under it, optional last `Keywords:` line for words people type that the question doesn't contain):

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
```

By hand, in the chat, with a Gemini key set:

| Ask                                  | Expect                                                |
| ------------------------------------ | ----------------------------------------------------- |
| "is it on adnroid"                   | The iPhone and Android answer (typo understood)       |
| "can i get a routine"                | The weekly workout plan (Premium) answer              |
| "kya ye free hai"                    | A free-plan answer in Hindi or Hinglish               |
| "and how do I cancel?" after pricing | The cancellation answer (follow-up understood)        |
| "what's the weather?" / "jj"         | "I'm not sure" with a **Talk to the team** button     |
| tap **Talk to the team**             | `/contact` opens with the question in the message box |
| refresh the page                     | The chat is still there                               |

## 6. Not built yet

- Thumbs up/down on answers (a thumbs-down could feed the same Chat questions list).
- Streaming replies (word by word). Replies are one plain response today.
- The same bot inside the mobile app (Help screen). The endpoint is ready for it.
