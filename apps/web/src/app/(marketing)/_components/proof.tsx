import { ProofCarousel, type Story } from "./proof-carousel";

/**
 * Real member stories, published only with the member's written OK. Empty until then, and the
 * section stays off the live site: placeholder quotes were removed on purpose in 2026-11 as
 * unsupported claims (commit 107c0ee, docs/WEBSITE.md "Marketing claim").
 */
const STORIES: Story[] = [];

/**
 * Layout preview for local development only: invented Indian sample copy on stock photos (user
 * request 2026-11-30). Never shown in production: these are not real people or real quotes.
 */
const SAMPLE_STORIES: Story[] = [
  {
    quote:
      "I used to focus only on my weight. Now I watch my protein, my strength and my sleep. Snapping my dal-chawal takes two seconds, and I finally see the whole picture.",
    name: "Rohan, Pune (sample)",
    photo: "/landing/testimonial-main.jpg",
    focus: "50% 30%",
  },
  {
    quote:
      "Being vegetarian, protein was always my problem. The coach suggested paneer, chana and curd swaps, and I hit 100 g most days now.",
    name: "Ananya, Bengaluru (sample)",
    photo: "/landing/testimonial-side-3.jpg",
    focus: "40% 40%",
  },
  {
    quote:
      "Morning runs before office, roti-sabzi for lunch, and FITR8 tells me exactly how much room I have for evening chai and biscuits.",
    name: "Meera, Hyderabad (sample)",
    photo: "/landing/testimonial-side-4.jpg",
    focus: "88% 45%",
  },
  {
    quote:
      "I skipped the gym during Diwali week and expected to fall off. The plan adjusted itself and I was back on track in two days.",
    name: "Arjun, Delhi (sample)",
    photo: "/landing/testimonial-side-1.jpg",
    focus: "50% 25%",
  },
  {
    quote:
      "My yoga classes, home workouts and mess food all live in one app. Down 6 kg in four months without giving up rajma.",
    name: "Kavya, Chennai (sample)",
    photo: "/landing/testimonial-side-2.jpg",
    focus: "45% 35%",
  },
];

/** The stories to show: the real ones, else the sample in development, else none (section hidden). */
export function proofStories(): Story[] {
  if (STORIES.length > 0) return STORIES;
  return process.env.NODE_ENV !== "production" ? SAMPLE_STORIES : [];
}

/**
 * "FITR8 works. Their progress proves it." (new Figma, 2026-11-30): a black band with olive light
 * at both sides and the stories carousel. Renders only when there are real stories, or in local
 * development with the sample layout (marked as a sample).
 */
export function Proof() {
  const stories = proofStories();
  if (stories.length === 0) return null;
  const sample = STORIES.length === 0;

  return (
    <section
      aria-labelledby="proof-heading"
      className="relative overflow-hidden bg-black py-24 text-white sm:py-32 lg:py-24"
    >
      {/* Olive light at both edges. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(113,139,0,0.55)_0%,rgba(60,74,0,0.25)_12%,transparent_28%,transparent_72%,rgba(60,74,0,0.25)_88%,rgba(113,139,0,0.55)_100%)] [mask-image:linear-gradient(to_bottom,transparent,black_22%,black_78%,transparent)]"
      />
      <div className="relative mx-auto max-w-[1200px] px-4">
        <h2
          id="proof-heading"
          className="text-center text-[30px] leading-[1.15] font-semibold tracking-[-0.02em] sm:text-[40px]"
        >
          FITR8 works.
          <br />
          Their progress proves it.
        </h2>
        {sample && (
          <p className="mx-auto mt-3 w-fit max-w-[min(100%,34rem)] rounded-2xl border border-amber-300/40 bg-amber-300/10 px-3 py-1.5 text-center text-[11px] leading-snug text-balance text-amber-200 sm:rounded-full sm:text-[12px]">
            Layout sample (local only): add real, approved stories in proof.tsx
          </p>
        )}
        <div className="mt-12 sm:mt-14">
          <ProofCarousel stories={stories} />
        </div>
      </div>
    </section>
  );
}
