/**
 * Keyword half of the help bot's retrieval (docs/CHATBOT.md §2), in memory: the FAQ is about a
 * hundred short entries, already cached by `SupportFaqService`, so a BM25 index over it is instant
 * and testable without a database.
 *
 * Why not Postgres full text (the first version): an OR query ranked by `ts_rank` has no idea that
 * "free" is in half the FAQ and "coach" in a dozen entries, so "is the coach free?" ranked "Is FITR8
 * free?" first; and visitor words the FAQ doesn't use ("pro", "ios", "laptop", "kitne", "paise")
 * found nothing at all. Here:
 *  - BM25 with IDF: rare, telling words outweigh common ones; question and Keywords line count 3×.
 *  - Light stemming on both sides ("logged" → "log", "reminders" → "reminder").
 *  - Synonyms and Hinglish (`EXPANSIONS`): extra search words at a lower weight.
 *  - Typos: unknown long words are corrected to the closest FAQ word (`typos.ts`).
 *  - Context: the visitor's previous question joins at a lower weight, so "is that free?" after
 *    "what is the AI coach?" finds the coach's price, while a new topic still wins on its own words.
 *  - Coverage floor: a hit must match a fair share of what was asked, so one shared word ("pay" in
 *    "can I pay with crypto") doesn't count as an answer.
 */
import { correctWord } from "./typos.js";

export interface SearchDoc {
  slug: string;
  question: string;
  answer: string;
  keywords?: string;
}

/** Words that say nothing about which entry fits (English and Hinglish function words). */
const STOP = new Set(
  (
    "a an the and or but if so of on in at to for from by with without about into over as is are was " +
    "were be been being am do does did done doing have has had having can could would should will " +
    "shall may might must i me my mine we our us you your yours it its it's this that these those " +
    "there here they them their he she his her what which who whom whose when where why how " +
    "not no yes all any some much many more most very just also too than then only own same such " +
    "get got getting give tell please want need make use using used app apps fitr8 fitr fitr8s one " +
    "kya hai hain ye yeh ke ki ka ko se me mein mai main pe par aur bhi kaise kese kaisa kaun " +
    "karna karu karun kare karein karo krna kr kar hota hoti hoga hogi chalega milega milta " +
    "sakta sakte sakti skta wala wali ho hu hun tha thi raha rahi rahe toh to na nahi ji bhai " +
    "bro sir mam hello hi hey ok okay pls plz vs versus lagta lagte lagega lagenge chahiye chaiye " +
    "kab kyu kyun kahan kidhar abhi after before happen happens"
  ).split(" "),
);

/**
 * Visitor words → FAQ words. The key is a raw lower-case word or phrase; the values are added to the
 * search at a lower weight. Only words with one clear meaning for FITR8 go here.
 */
export const EXPANSIONS: Record<string, string[]> = {
  // plans and money
  pro: ["premium"],
  paid: ["premium", "price"],
  plus: ["premium"],
  upgrade: ["premium", "buy"],
  membership: ["premium", "price"],
  subscription: ["premium", "price", "cancel"],
  subscribe: ["premium", "buy"],
  cost: ["price"],
  costs: ["price"],
  pricing: ["price"],
  charge: ["price"],
  charged: ["price", "trial", "renew"],
  charges: ["price"],
  fee: ["price"],
  fees: ["price"],
  rupees: ["price"],
  rs: ["price"],
  inr: ["price"],
  expensive: ["price"],
  cheap: ["price"],
  monthly: ["month", "price"],
  yearly: ["year", "price"],
  annual: ["year", "price"],
  kitna: ["price"],
  kitne: ["price"],
  kitni: ["price"],
  paisa: ["price"],
  paise: ["price"],
  daam: ["price"],
  mehenga: ["price"],
  sasta: ["price"],
  muft: ["free"],
  mufat: ["free"],
  trail: ["trial"],
  refund: ["cancel"],
  unsubscribe: ["cancel"],
  band: ["cancel"],
  pay: ["payment", "buy"],
  payment: ["pay", "buy"],
  upi: ["payment", "pay"],
  gpay: ["payment", "upi"],
  paytm: ["payment", "upi"],
  phonepe: ["payment", "upi"],
  card: ["payment"],
  // devices and where to get it
  ios: ["iphone"],
  ipad: ["iphone", "tablet"],
  apple: ["iphone"],
  samsung: ["android"],
  pixel: ["android"],
  oneplus: ["android"],
  xiaomi: ["android"],
  redmi: ["android"],
  vivo: ["android"],
  oppo: ["android"],
  mobile: ["phone"],
  laptop: ["website", "web"],
  computer: ["website", "web"],
  pc: ["website", "web"],
  desktop: ["website", "web"],
  browser: ["website", "web"],
  mac: ["website", "web"],
  windows: ["website", "web"],
  online: ["website"],
  download: ["get", "install"],
  install: ["download"],
  playstore: ["google", "play", "android"],
  appstore: ["app", "store", "iphone"],
  // account and sign-in
  login: ["sign"],
  signin: ["sign"],
  signup: ["sign", "create", "account"],
  register: ["create", "account"],
  otp: ["sign", "password"],
  gmail: ["google"],
  remove: ["delete"],
  erase: ["delete"],
  close: ["delete"],
  deactivate: ["delete"],
  hatana: ["delete"],
  hatao: ["delete"],
  mitana: ["delete"],
  // features
  exercise: ["workout"],
  exercises: ["workout"],
  training: ["workout", "train"],
  gym: ["workout"],
  routine: ["plan", "workout"],
  program: ["plan", "workout"],
  programme: ["plan", "workout"],
  schedule: ["plan"],
  split: ["plan", "workout"],
  kasrat: ["workout"],
  vyayam: ["workout"],
  record: ["log"],
  track: ["log"],
  tracking: ["log", "track"],
  add: ["log"],
  enter: ["log"],
  khana: ["meal", "food"],
  khaana: ["meal", "food"],
  bhojan: ["meal", "food"],
  eat: ["meal", "food"],
  ate: ["meal", "food"],
  diet: ["food", "meal", "calorie"],
  nutrition: ["food", "calorie", "macro"],
  photo: ["photo", "scan"],
  picture: ["photo", "scan"],
  pic: ["photo", "scan"],
  camera: ["photo", "scan"],
  image: ["photo", "scan"],
  qr: ["barcode"],
  scanner: ["scan"],
  scanning: ["scan"],
  packaged: ["barcode", "label"],
  alarm: ["reminder"],
  alarms: ["reminder"],
  notification: ["reminder"],
  notifications: ["reminder"],
  notify: ["reminder"],
  alert: ["reminder"],
  alerts: ["reminder"],
  yaad: ["reminder"],
  trainer: ["coach"],
  chatbot: ["coach"],
  assistant: ["coach"],
  nutritionist: ["coach", "dietitian"],
  wajan: ["weight"],
  vajan: ["weight"],
  wazan: ["weight"],
  weigh: ["weight"],
  paani: ["water"],
  pani: ["water"],
  kcal: ["calorie"],
  smartwatch: ["watch", "health"],
  watch: ["health"],
  wearable: ["health", "watch"],
  fitbit: ["health", "watch"],
  garmin: ["health", "watch"],
  googlefit: ["health", "connect"],
  steps: ["step", "health"],
  heart: ["health"],
  sleep: ["health", "recovery"],
  veg: ["vegetarian"],
  vegan: ["vegetarian"],
  jain: ["vegetarian"],
  eggetarian: ["vegetarian"],
  hinglish: ["hindi"],
  language: ["hindi", "english"],
  languages: ["hindi", "english"],
  // help and data
  helpline: ["contact"],
  call: ["contact"],
  number: ["contact", "phone"],
  whatsapp: ["contact"],
  email: ["contact"],
  privacy: ["data", "private"],
  secure: ["safe", "data"],
  security: ["safe", "data"],
  backup: ["export"],
  // phrases
  "google fit": ["health", "connect"],
  "health connect": ["health", "connect"],
  "apple health": ["apple", "health"],
  "free trial": ["trial"],
  "money back": ["cancel"],
  "sign in": ["sign"],
  "log in": ["sign"],
  "how much": ["price"],
  "kitne ka": ["price"],
  "play store": ["google", "play", "android"],
  "app store": ["iphone"],
  "free vs premium": ["premium", "add"],
  "free and premium": ["premium", "add"],
  "difference between": ["add"],
  "my data": ["data"],
};

const EXPAND = new Map(Object.entries(EXPANSIONS));
const expansionsOf = (word: string) => EXPAND.get(word) ?? [];

/**
 * The search form of one visitor word: typo-corrected when the FAQ doesn't know it ("adnroid" →
 * "android"), or null for a word to ignore (filler, or a short word the FAQ doesn't use).
 */
function visitorWord(index: KeywordIndex, word: string): string | null {
  if (STOP.has(word)) return null;
  if (index.vocab.has(word) || EXPAND.has(word)) return word;
  if (word.length <= 2) return null;
  return correctWord(word, index.vocab);
}

/** Weight of a word added by `EXPANSIONS` against a word the visitor typed. */
const EXPANSION_WEIGHT = 0.6;
/** How much the question and the Keywords line count against the answer text. */
const FIELD_WEIGHT = { question: 3, keywords: 3, answer: 1 };
/** BM25 constants: term-frequency saturation and length normalisation. */
const K1 = 1.2;
const B = 0.5;
/** A hit must cover this share of what was asked (by word weight), else it isn't about the question. */
export const MIN_COVERAGE = 0.34;
/** Hits far below the best one are noise. */
const MIN_RELATIVE_SCORE = 0.2;

/** "logged" → "log", "reminders" → "reminder", "workouts" → "workout": the same on both sides. */
export function stem(word: string): string {
  let w = word;
  if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 4 && /(ss|x|ch|sh)es$/.test(w)) return w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  else return w;
  // "logg" → "log", "cancell" → "cancel"
  if (/([b-df-hj-np-tv-z])\1$/.test(w)) w = w.slice(0, -1);
  return w;
}

/** Lower-case words (letters and digits, any script). */
export const tokens = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[’']/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** A question with case, spacing and punctuation ignored, to spot a visitor asking an FAQ question as written. */
export function normaliseQuestion(text: string): string {
  return tokens(text).join(" ");
}

const terms = (text: string) =>
  tokens(text)
    .filter((w) => !STOP.has(w))
    .map(stem);

interface IndexedDoc {
  doc: SearchDoc;
  tf: Map<string, number>;
  length: number;
  /** Multi-word phrases from the Keywords line ("play store"), matched whole for a bonus. */
  phrases: string[];
  normalisedQuestion: string;
}

export interface KeywordIndex {
  docs: IndexedDoc[];
  df: Map<string, number>;
  avgLength: number;
  /** Every raw word in the FAQ, for typo correction. */
  vocab: Set<string>;
}

export function buildIndex(docs: SearchDoc[]): KeywordIndex {
  const df = new Map<string, number>();
  const vocab = new Set<string>();
  const indexed = docs.map((doc) => {
    const tf = new Map<string, number>();
    let length = 0;
    const fields: [string, number][] = [
      [doc.question, FIELD_WEIGHT.question],
      [doc.keywords ?? "", FIELD_WEIGHT.keywords],
      [doc.answer, FIELD_WEIGHT.answer],
    ];
    for (const [text, weight] of fields) {
      for (const w of tokens(text)) vocab.add(w);
      for (const t of terms(text)) {
        tf.set(t, (tf.get(t) ?? 0) + weight);
        length += weight;
      }
    }
    for (const t of tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
    const phrases = (doc.keywords ?? "")
      .split(",")
      .map((p) => normaliseQuestion(p))
      .filter((p) => p.includes(" "));
    return { doc, tf, length, phrases, normalisedQuestion: normaliseQuestion(doc.question) };
  });
  const avgLength = indexed.reduce((s, d) => s + d.length, 0) / Math.max(indexed.length, 1);
  return { docs: indexed, df, avgLength, vocab };
}

/**
 * The visitor's text as weighted search terms: their own words at `weight`, synonyms at less.
 * Unknown long words are typo-corrected first ("adnroid" → "android").
 */
export function queryTerms(
  index: KeywordIndex,
  text: string,
  weight = 1,
  into = new Map<string, number>(),
): Map<string, number> {
  const add = (term: string, w: number) => into.set(term, Math.max(into.get(term) ?? 0, w));
  const raw = tokens(text);
  const joined = ` ${raw.join(" ")} `;
  for (const [phrase, extra] of Object.entries(EXPANSIONS)) {
    if (phrase.includes(" ") && joined.includes(` ${phrase} `))
      for (const x of extra) add(stem(x), weight * EXPANSION_WEIGHT);
  }
  for (const word of raw) {
    const fixed = visitorWord(index, word);
    if (!fixed) continue;
    add(stem(fixed), weight);
    for (const x of expansionsOf(fixed)) add(stem(x), weight * EXPANSION_WEIGHT);
  }
  return into;
}

export interface SearchHit {
  doc: SearchDoc;
  score: number;
  /** Share of the question's weight this entry matches (0 to 1). */
  coverage: number;
}

/**
 * The best FAQ entries for `text`, best first. `context` (the visitor's previous question) adds its
 * words at `contextWeight`. An FAQ question asked word for word (a suggestion chip) always comes first.
 */
export function searchIndex(
  index: KeywordIndex,
  text: string,
  {
    limit = 6,
    context,
    contextWeight = 0.4,
  }: { limit?: number; context?: string; contextWeight?: number } = {},
): SearchHit[] {
  const n = index.docs.length;
  if (!n) return [];
  const wanted = normaliseQuestion(text);
  const own = queryTerms(index, text);
  const query = context ? queryTerms(index, context, contextWeight, new Map(own)) : own;
  if (!query.size) return [];

  const idf = (t: string) => {
    const df = index.df.get(t) ?? 0;
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  };
  // Coverage is measured on what the visitor typed now (their words and each word's synonyms).
  const typed = [
    ...new Map(
      tokens(text).flatMap((word) => {
        const fixed = visitorWord(index, word);
        if (!fixed) return [];
        const t = stem(fixed);
        return [[t, [t, ...expansionsOf(fixed).map(stem)]] as const];
      }),
    ),
  ];
  // An unknown word counts half as much as the rarest FAQ word: enough that one shared word isn't an
  // answer to "can I pay with crypto", not so much that "what happens when…" hides the trial entry.
  const weightOf = (t: string) => (index.df.has(t) ? idf(t) : idf(t) / 2);
  const ownWeight = typed.reduce((s, [t]) => s + weightOf(t), 0);

  const hits: SearchHit[] = [];
  for (const d of index.docs) {
    if (d.normalisedQuestion === wanted) {
      hits.push({ doc: d.doc, score: Number.MAX_SAFE_INTEGER, coverage: 1 });
      continue;
    }
    let score = 0;
    let covered = 0;
    for (const [t, w] of query) {
      const tf = d.tf.get(t);
      if (!tf) continue;
      const norm = tf / (1 - B + (B * d.length) / index.avgLength);
      score += w * idf(t) * ((norm * (K1 + 1)) / (norm + K1));
    }
    // A visitor word counts as covered when it, or one of its synonyms, is in the entry.
    for (const [t, alts] of typed) if (alts.some((a) => d.tf.has(a))) covered += weightOf(t);
    for (const p of d.phrases) if (` ${wanted} `.includes(` ${p} `)) score += 2;
    if (score > 0)
      hits.push({ doc: d.doc, score, coverage: ownWeight ? Math.min(1, covered / ownWeight) : 0 });
  }
  hits.sort((a, b) => b.score - a.score || a.doc.slug.localeCompare(b.doc.slug));
  const best = hits[0]?.score ?? 0;
  // A follow-up ("and on Android?") may lean on its context, so coverage counts the context too.
  return hits
    .filter((h) => h.coverage >= MIN_COVERAGE || (context !== undefined && h.score >= best * 0.6))
    .filter((h) => h.score >= best * MIN_RELATIVE_SCORE)
    .slice(0, limit);
}
