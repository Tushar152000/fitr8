/**
 * The landing FAQ (`faq.tsx`), shared with the page's FAQPage structured data so the two always
 * say the same thing.
 */
// Only the first answer is written in Figma; the rest describe what the app does today and need
// product sign-off. 2026-11-28: "Is FITR8 free?" matches the real free plan (photo scans are
// Premium, not 3 a day); added the coach and Apple Health questions.
export const FAQS: readonly { q: string; a: string }[] = [
  {
    q: "What is FITR8?",
    a: "FITR8 is your all-in-one fitness companion that brings nutrition tracking, workout logging, and progress tracking together to help you stay consistent and work towards your fitness goals.",
  },
  {
    q: "How does FITR8 track my food?",
    a: "Snap a photo of your plate, type what you ate, scan a packaged food’s barcode, or photograph its nutrition label. FITR8 finds the foods and portions, you confirm them, and the calories and macros are logged against your daily targets.",
  },
  {
    q: "Can FITR8 help me improve my workouts?",
    a: "Yes. FITR8 builds a weekly plan of gym, running, yoga or walks from your goal, experience and equipment, and every gym session sets the target for your next one. On the free plan you see your plan for the week and can do one full session each week; Premium unlocks every session.",
  },
  {
    q: "What can the AI coach do?",
    a: "The coach knows your goal, meals, workouts and progress. Ask what to eat, how your protein is going, or how to adjust your training, and it can draft a meal for you to review and log. It gives general guidance, not medical advice. The coach is part of FITR8 Premium.",
  },
  {
    q: "Does FITR8 work with Apple Health?",
    a: "Yes. On iPhone you can connect Apple Health, and on Android Health Connect, to see your steps, sleep, heart rate and recovery in FITR8. FITR8 only reads this data, never writes to it, and never uses it for advertising.",
  },
  {
    q: "Is FITR8 suitable for beginners?",
    a: "Yes. You tell FITR8 your experience level when you set up, and your plan starts from there. It gives general fitness guidance, not medical advice.",
  },
  {
    q: "Is FITR8 free?",
    a: "Yes, you can start for free. Logging meals by typing, relogging your usual meals, water, streaks and your weekly workout preview (with one full session a week) are free. FITR8 Premium adds photo and barcode scanning, the AI coach and your full workout plan.",
  },
];
