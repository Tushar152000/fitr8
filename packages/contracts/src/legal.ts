/**
 * FITR8's public legal pages: Privacy Policy, Terms & Conditions and Community Guidelines. One
 * source for the website (`/privacy`, `/terms`, `/community-guidelines`, linked in the footer) and
 * the app (Settings → Privacy & data, native screens with Share), so the two never drift.
 *
 * Written from the code (2026-11-30): what is stored (packages/db schema), which providers run
 * (apps/api/src/config/env.ts, modules/ai), the app's permissions (apps/mobile/app.json), the plan
 * limits (packages/domain/src/billing) and the safety rules (under 18 / medical flag). When one of
 * those changes, change the matching paragraph here and bump `updated`. No company legal name or
 * postal address is published (user decision 2026-11-30): the contact is the email.
 *
 * AI providers named here match production as deployed (GitHub repo variables, checked
 * 2026-11-30): AI_PROVIDER=openai, GEMINI_PHOTOS_ENABLED and SUPPORT_GEMINI_MODEL unset, so every AI
 * feature runs on OpenAI. Turning on Gemini (meals or the help bot) or switching to Anthropic
 * changes who receives user data: update §4 and §6 of the Privacy Policy first (docs/RELEASE.md).
 *
 * Text markup, read by `legalInline`: `[label](href)` is a link (`/path` = a FITR8 page, `mailto:` or
 * `https:` = outside) and `**words**` is bold. Nothing else is special.
 */

export const LEGAL_CONTACT_EMAIL = "askfitr8@gmail.com";
/** The public website; share links point here. */
export const LEGAL_SITE_URL = "https://www.fitr8.com";

export const LEGAL_DOC_IDS = ["privacy", "terms", "community-guidelines"] as const;
export type LegalDocId = (typeof LEGAL_DOC_IDS)[number];

/** A paragraph (string), a sub-heading, a bulleted list, or a highlighted note. */
export type LegalBlock = string | { h: string } | { list: string[] } | { note: string };

export interface LegalSection {
  /** Anchor on the web (`/privacy#health-apps`); stable once published. */
  id: string;
  title: string;
  blocks: LegalBlock[];
}

export interface LegalDoc {
  id: LegalDocId;
  /** Website path, also the share link's path. */
  path: string;
  title: string;
  /** Meta description and the share sheet's message. */
  description: string;
  /** "30 November 2026" */
  updated: string;
  intro: string;
  /** "In short": the few lines a reader needs if they read nothing else. */
  summary: string[];
  sections: LegalSection[];
}

const EMAIL = `[${LEGAL_CONTACT_EMAIL}](mailto:${LEGAL_CONTACT_EMAIL})`;
const UPDATED = "6 December 2026";

// ── Privacy Policy ─────────────────────────────────────────────────────────

const privacy: LegalDoc = {
  id: "privacy",
  path: "/privacy",
  title: "Privacy Policy",
  description:
    "What FITR8 collects, why, who helps us run it, how long we keep it, and how to see, download or delete your data.",
  updated: UPDATED,
  intro:
    "FITR8 helps you track food, water, workouts, body measurements and progress, with an AI coach. Much of that is personal and health-related, so we keep it to what the app needs. This policy explains what we collect, why, who helps us run FITR8, how long we keep it and the choices you have.",
  summary: [
    "We never sell your data and never use it for advertising.",
    "Health app data (Apple Health, Health Connect) is read only, never sent to analytics and never used for ads.",
    "Meal photos, typed meals and coach messages are processed by our AI provider (OpenAI) only to give you food estimates and coach replies.",
    "You can ask us for a copy of your data at any time (Premium members can also download it in the app), and delete your account with everything in it from the app: it closes at once and is erased 30 days later.",
  ],
  sections: [
    {
      id: "who-we-are",
      title: "1. Who we are",
      blocks: [
        `FITR8 (“FITR8”, “we”, “us”) runs the FITR8 app for iPhone and Android and the website at fitr8.com (together, the “service”). This policy applies to both. For any privacy question, request or complaint, email ${EMAIL}.`,
        "This policy is written to meet India’s Digital Personal Data Protection Act, 2023 and the privacy rules of the Apple App Store and Google Play.",
      ],
    },
    {
      id: "what-we-collect",
      title: "2. What we collect",
      blocks: [
        { h: "Account and sign-in" },
        {
          list: [
            "Your name, email address and profile picture from Google or Apple when you sign in. If you use “Hide My Email” with Apple, we only see Apple’s relay address.",
            "The Google or Apple account identifier that links your sign-in to your FITR8 account. We never see your Google or Apple password.",
            "Your first and last name and, only if you add it, your phone number. The phone number is used for your account only, never for marketing.",
            "A profile photo, if you choose to upload one.",
          ],
        },
        { h: "Your body, goals and preferences" },
        {
          list: [
            "Date of birth, sex, height, weight and the body measurements you enter (waist, neck, hips, chest, arms and body fat, which you can type in or let FITR8 calculate from your measurements).",
            "Your goal (for example lose fat, build muscle or recomposition), target and target date, activity level, diet type, training experience, where you train, training days and session length, and your time zone.",
            "Injuries and any medical information you choose to share, including a note when you tell us a medical condition applies. We use this only to make your targets and training safer.",
          ],
        },
        { h: "What you log" },
        {
          list: [
            "Meals: photos of your food, photos of nutrition labels, barcodes you scan, meals you type, and the foods, portions, calories and macros you confirm. Saved meals and your usual foods.",
            "Water, workouts (exercises, sets, reps, weights, runs and sessions), weigh-ins and measurements.",
            "Reminders you create, including the words you type to describe them.",
            "Your energy check-ins and other in-app answers that shape your plan.",
          ],
        },
        { h: "The AI coach" },
        {
          list: [
            "Messages you send to the coach, its replies, and the tools it used to answer (for example reading your day’s food or logging a meal you asked it to).",
            "Short facts the coach remembers about you to give better advice (“coach memory”). You can see and delete each one in the app.",
            "**Voice input:** when you tap the microphone, your phone’s own speech service (Apple on iPhone, Google on Android) turns your words into text. FITR8 receives the text only; we never receive or store the audio, and the microphone is used only while you hold the conversation.",
          ],
        },
        { h: "Apple Health and Health Connect (only if you connect them)" },
        {
          list: [
            "If you connect Apple Health (iPhone) or Health Connect (Android), FITR8 reads only the types you allow: activity (steps, distance, floors or elevation climbed, active and resting calories burned, basal metabolic rate, exercise and stand time, and workouts), heart (heart rate, resting and walking heart rate, heart-rate variability), blood oxygen, respiratory rate, body temperature, blood pressure, blood glucose, VO2 max, body measurements (weight, height, body fat, lean, bone and water mass, BMI, waist), sleep and mindful minutes. The exact list differs a little between iPhone and Android.",
            "FITR8 only reads this data. It never writes to, changes or deletes anything in Apple Health or Health Connect.",
          ],
        },
        { h: "When you contact us" },
        {
          list: [
            "The website contact form: your name, email and message, which are emailed to our team so we can reply.",
            "Feedback you send from the app, and the reasons you give if you delete your account. Deletion reasons are kept without your name, email or account, only with how many days the account existed.",
            "Questions typed into the website help chat (“Ask FITR8”). Emails, web addresses and phone numbers are removed before the question is processed; the conversation itself stays in your browser tab. Questions the chat could not answer are saved without any link to you, so we can improve our help pages.",
          ],
        },
        { h: "Device, security and usage" },
        {
          list: [
            "Sign-in sessions (which devices are signed in), app or browser version, and security events such as sign-ins and sign-outs, with the IP address, to protect your account and stop abuse.",
            "Essential sign-in cookies on the website. No advertising cookies or advertising SDKs, and the app does not use your device’s advertising ID.",
            "**Usage analytics (Google Analytics and Firebase Analytics):** which screens and pages are used and simple events such as “signed in”, “finished onboarding”, “logged a meal” (and how: photo, barcode or typed), “messaged the coach” or “started Premium”, with device type, app version and approximate region. Events carry a random FITR8 account ID, never your name or email, and never health values: no weight, calories, measurements, meal contents, photos, health app data or coach messages. On the website, analytics runs only if you allow it in the cookie banner.",
            "If you buy FITR8 Premium: your plan, subscription status and Razorpay subscription, invoice and payment identifiers, amounts and dates, and the payment method type (for example UPI or card). Razorpay handles the payment itself; we never see or store your card number, UPI PIN or bank details.",
          ],
        },
        { h: "App permissions" },
        {
          list: [
            "**Camera and photos:** only when you choose to photograph or pick a meal, label, barcode or profile photo.",
            "**Microphone and speech recognition:** only when you tap the mic to talk to the coach.",
            "**Notifications:** for the reminders you turn on. Reminders are scheduled on your phone.",
            "**Health data:** only the types you allow, as above.",
            "FITR8 does not ask for your location, contacts or advertising ID.",
          ],
        },
      ],
    },
    {
      id: "how-we-use",
      title: "3. How we use it",
      blocks: [
        {
          list: [
            "Create and secure your account and keep you signed in across your devices.",
            "Calculate your calorie, protein and water targets, build your weekly training plan and adjust it to how you slept and recovered.",
            "Recognise food in photos and typed meals, read nutrition labels, look up barcodes, and answer your questions through the AI coach.",
            "Show your history, progress, streaks and reports, and remind you when you ask us to.",
            "Run FITR8 Premium: check what your plan includes and enforce fair daily limits.",
            "Keep the service safe, find and fix problems, and answer your support requests.",
            "Understand which features are used, in aggregate, so we know what to improve.",
          ],
        },
        "We send you one welcome email when you create an account and reply when you write to us. We do not send marketing emails, and we never use your data to build advertising profiles.",
        "We rely on your consent, given when you create an account and when you allow each permission, and on the legitimate uses the law permits (such as keeping the service secure and meeting legal duties). You can withdraw consent at any time by deleting your account or writing to us.",
      ],
    },
    {
      id: "ai",
      title: "4. AI features",
      blocks: [
        "FITR8 uses AI models from OpenAI to do the things you ask for:",
        {
          list: [
            "**Reading meals:** meal photos and typed meals, to identify foods and estimate portions.",
            "**Nutrition labels and reminders:** label photos, to read the nutrition values, and the words of a reminder you type, to set its schedule.",
            "**The AI coach:** your messages, with the parts of your profile, plan, logs, coach memory and health summary the coach needs to answer. When you ask, the coach can also log water or a weigh-in, or draft a meal for you to check and confirm.",
            "**Website help chat:** questions, with emails, web addresses and phone numbers removed first.",
          ],
        },
        "We send only what each task needs, over encrypted connections, through OpenAI’s business API. We never send your email or phone number; the coach gets your first name only, to address you. What OpenAI may keep, for how long and where is set by its API terms; we store the AI’s answers (the foods it found, the coach’s replies) in your account. If we change AI provider, we update this section first.",
        "AI results are estimates: you review foods and portions before they are logged, and the coach gives general guidance, not medical advice. Please don’t put details about other people into photos, messages or the help chat.",
      ],
    },
    {
      id: "health-apps",
      title: "5. Health app data",
      blocks: [
        "Data from Apple Health and Health Connect is stored in your FITR8 account to show your steps, heart rate, BMI, blood oxygen, sleep and a recovery score, and to let your training plan and coach take them into account.",
        {
          list: [
            "It is never sold, never used for advertising or marketing, never sent to analytics, and never shared with anyone except the providers that run FITR8 for you.",
            "It is never used to decide anything about credit, insurance or employment.",
            "To stop sharing, turn off FITR8’s access in Apple Health (Settings → Health → Data Access & Devices) or in the Health Connect app. FITR8 stops receiving new data straight away.",
            `To delete everything FITR8 synced, delete your account in the app, or email ${EMAIL} and we will delete your synced health data and keep the rest of your account.`,
          ],
        },
        "Use of information received from Health Connect follows the Health Connect Permissions policy, including its Limited Use requirements. Use of HealthKit data follows Apple’s HealthKit rules.",
      ],
    },
    {
      id: "sharing",
      title: "6. Who we share it with",
      blocks: [
        "We do not sell or rent personal data. We share it only with providers that run parts of FITR8 for us, under their business terms, and only for that purpose:",
        {
          list: [
            "**Google Cloud:** our servers and database.",
            "**Cloudflare R2:** private storage for meal, label and profile photos.",
            "**Vercel:** website hosting.",
            "**Google and Apple:** sign-in.",
            "**Razorpay:** processes FITR8 Premium payments (UPI AutoPay, cards) as a regulated payment aggregator, and keeps the payment records the law requires.",
            "**Apple and Google:** Premium bought in the app is paid to Apple (App Store) or Google (Google Play). We check each purchase with them and they tell us when it renews, ends or is refunded; we keep the store's purchase ID, the plan, its dates and its status. Each purchase carries a random code (not your name or email) so the store can tell us which FITR8 account it belongs to. They never receive your health data.",
            "**OpenAI:** the AI features described above.",
            "**Google Analytics and Firebase Analytics:** usage analytics, as described above.",
            "**Open Food Facts and other product databases:** we send the barcode number only, never who scanned it.",
            "**Expo:** delivers app updates.",
            "**Our email provider:** sends the welcome email and carries contact-form messages.",
          ],
        },
        "**Shared food data:** when you scan the nutrition label of a packaged product, the product’s name, brand and nutrition values (never your name, photo or account) may later help other FITR8 users who scan the same barcode.",
        "We may also disclose information if the law requires it, to protect people from harm, or to defend FITR8 against fraud or abuse. If FITR8 is ever reorganised or sold, your data would move only under the protections in this policy, and we would tell you first.",
        "Some providers process data outside India. We choose providers that protect data with strong security and contracts, and transfers follow Indian law.",
      ],
    },
    {
      id: "retention",
      title: "7. How long we keep it",
      blocks: [
        {
          list: [
            "Your account and logs: for as long as your account exists.",
            "When you delete your account: it is closed straight away (you are signed out everywhere and can't sign in), and 30 days later your account and everything in it (profile, goal, logs, measurements, photos, coach chats and memory, health app data, reminders and subscription status) are erased for good. Photos are removed from storage at the same time; if storage is briefly unavailable, FITR8 keeps retrying automatically until they are gone. Within the 30 days you can ask us to restore the account by emailing us from its email address. Nutrition values you added by scanning a label stay in the shared food list with nothing linking them to you.",
            "Payment records (amount, date, plan and Razorpay payment ID): kept for 8 years after the payment, as Indian tax and accounting law requires, even after you delete your account; only the payment details are kept, not your logs or profile.",
            "Security events (sign-ins and sign-outs): up to 90 days. Expired sessions and one-time sign-in codes are cleared automatically.",
            "Deletion reasons and help-chat questions: kept without any link to you.",
            "Backups: deleted data may stay in encrypted backups for a short time until they are overwritten.",
          ],
        },
      ],
    },
    {
      id: "your-rights",
      title: "8. Your choices and rights",
      blocks: [
        {
          list: [
            "**See and correct:** view and edit your profile, goal, measurements and logs in the app.",
            "**Download:** with FITR8 Premium, Settings → Privacy & data → Export my data downloads a CSV file of your confirmed meals (each food with its portion, calories and macros), weigh-ins and body measurements. It does not yet include your profile, workouts, water, coach chats, health app data or photos. On any plan, free or Premium, you can get a copy of all your data at no charge: use Privacy request (below) and we will send it.",
            "**Delete:** Settings → Account → Delete account closes your account at once and erases it with all your data for good after 30 days. To change your mind within those 30 days, email us from your account's email and we will restore it. Deleting the account also stops renewals we bill ourselves, so nothing more is charged by FITR8; a subscription bought in the App Store or Google Play must be cancelled in their subscription settings.",
            "**Withdraw consent:** turn off any permission in your phone’s settings, stop health sharing as described above, or delete your account.",
            "**Ask, correct or complain:** in the app, Settings → Privacy & data → Privacy request opens an email to us; or write to us directly. You may also nominate someone to exercise your rights if you can’t, and, if you are not satisfied with our answer, complain to the Data Protection Board of India.",
          ],
        },
        `Grievances: write to ${EMAIL} with “Privacy” in the subject. We acknowledge requests promptly and resolve them within 30 days. We may ask you to confirm the request from the email on your account.`,
      ],
    },
    {
      id: "security",
      title: "9. Security",
      blocks: [
        "Everything travels over encrypted connections. Sign-in sessions use random tokens of which only a fingerprint is stored, photos are private and shared only through short-lived links, and every request is checked so you can only reach your own data. Our staff can see account data only when they need to, for example to answer your support request.",
        "No online service can be perfectly secure. Keep your Google or Apple account safe, and tell us straight away if you think someone else got into your FITR8 account: we can sign it out everywhere.",
      ],
    },
    {
      id: "children",
      title: "10. Children and teenagers",
      blocks: [
        "FITR8 is not for children under 13, and we don’t knowingly collect their data: setup asks for your date of birth and does not continue for anyone under 13. If you are 13 to 17, use FITR8 only with a parent or guardian’s permission and involvement. For anyone under 18, FITR8 never sets a calorie deficit or surplus and gives a beginner training plan. If you think a child under 13 has an account, email us and we will delete it.",
      ],
    },
    {
      id: "changes",
      title: "11. Changes to this policy",
      blocks: [
        "When FITR8’s features, providers or the law change, we update this page and the date at the top. If a change matters to how your data is used, we tell you in the app before it takes effect.",
      ],
    },
    {
      id: "contact",
      title: "12. Contact",
      blocks: [
        `Questions, requests or complaints about privacy: ${EMAIL}. See also our [Terms & Conditions](/terms) and [Community Guidelines](/community-guidelines).`,
      ],
    },
  ],
};

// ── Terms & Conditions ─────────────────────────────────────────────────────

const terms: LegalDoc = {
  id: "terms",
  path: "/terms",
  title: "Terms & Conditions",
  description:
    "The agreement for using the FITR8 app and website: your account, Premium, AI features, health safety and fair use.",
  updated: UPDATED,
  intro:
    "These terms are the agreement between you and FITR8 for using the FITR8 app and website (the “service”). By creating an account or using the service you accept them, along with our Privacy Policy and Community Guidelines. Please read them; they are written to be clear.",
  summary: [
    "FITR8 gives general fitness and nutrition guidance. It is not medical advice.",
    "Calories, portions and AI answers are estimates. Check them, and listen to your body.",
    "Premium is bought and cancelled on fitr8.com/premium (paid through Razorpay), or in the FITR8 app through the App Store or Google Play, where it is also cancelled.",
    "You own what you log. Use FITR8 fairly and follow the Community Guidelines.",
  ],
  sections: [
    {
      id: "agreement",
      title: "1. The agreement",
      blocks: [
        "These Terms & Conditions, our [Privacy Policy](/privacy) and our [Community Guidelines](/community-guidelines) together form the agreement between you and FITR8. If you don’t agree, please don’t use the service. If you use FITR8 through the App Store or Google Play, that store’s own terms also apply to your download and purchases.",
      ],
    },
    {
      id: "eligibility",
      title: "2. Who can use FITR8",
      blocks: [
        {
          list: [
            "You must be at least 13 years old. If you are under 18, you may use FITR8 only with the permission and involvement of a parent or guardian, who accepts these terms for you.",
            "Give accurate information about yourself, especially your age, body measurements, injuries and medical conditions. Your targets and training are only as safe as the information they are built on.",
            "One account is for one person. Don’t create an account for someone else or share yours.",
          ],
        },
      ],
    },
    {
      id: "not-medical-advice",
      title: "3. Health and safety: not medical advice",
      blocks: [
        {
          note: "FITR8 is a fitness and nutrition tool. It is not a medical device, and it does not diagnose, treat, cure or prevent any disease.",
        },
        {
          list: [
            "Talk to a doctor or qualified professional before starting a new diet or exercise programme, especially if you are pregnant or breastfeeding, have a heart, kidney, metabolic or eating disorder or any other medical condition, take medication, are recovering from an injury, or are over 65.",
            "Stop exercising and get medical help if you feel chest pain, faintness, dizziness, severe shortness of breath or sharp pain.",
            "If you tell FITR8 that a medical condition applies, or you are under 18, FITR8 does not set a calorie deficit or surplus and keeps training at a beginner level. These safeguards reduce risk but don’t replace professional advice.",
            "Never ignore professional medical advice or delay getting it because of something in FITR8, including anything the AI coach says.",
            "In an emergency, call 112 (India) or your local emergency number.",
          ],
        },
      ],
    },
    {
      id: "estimates",
      title: "4. Estimates and AI features",
      blocks: [
        "Calories, macros, portions, targets, body fat, recovery scores and training plans are estimates based on formulas, the data you give and, for some features, AI models. They can be wrong.",
        {
          list: [
            "Food recognition from photos and typed meals uses AI and can misidentify foods or portions. That is why you review and can change every item before it is logged.",
            "Packaged-food data from barcodes comes from Open Food Facts, other product databases and nutrition labels scanned by FITR8 users, and may be incomplete or out of date.",
            "The AI coach can make mistakes, misunderstand you or give advice that doesn’t suit you. Use your judgement and check anything important with a professional.",
            "Health app numbers (steps, heart rate, sleep and others) come from your phone, watch or other apps; FITR8 shows them as they arrive.",
          ],
        },
      ],
    },
    {
      id: "account",
      title: "5. Your account",
      blocks: [
        "You sign in with Google or Apple. Keep that account secure: you are responsible for what happens under your FITR8 account. Tell us at once if you think someone else has accessed it, and we will sign it out on every device.",
        "You can delete your account at any time from Settings → Account → Delete account. The account closes at once and is permanently erased with all your data 30 days later, as described in the Privacy Policy; until then you can ask us by email to restore it.",
      ],
    },
    {
      id: "premium",
      title: "6. FITR8 Premium",
      blocks: [
        "FITR8 is free to use for tracking food you type, water, workouts, weight and progress, health app connections and up to 3 custom reminders. FITR8 Premium adds AI photo and nutrition-label scanning, barcode scanning, the AI coach, a personalised weekly training plan, detailed reports and unlimited reminders.",
        {
          list: [
            "**Buying:** Premium is sold as a monthly or yearly subscription on our website, fitr8.com/premium, signed in with your FITR8 account, and paid through Razorpay (UPI AutoPay or card). The price, billing period and any free trial are shown before you confirm, and prices include applicable taxes. It unlocks Premium in the app on every phone you sign in to.",
            "**Buying in the app:** on iPhone and Android you can also buy Premium in the FITR8 app, through the App Store or Google Play. The price, billing period and any free trial are shown before you confirm, and payment is charged to your Apple ID or Google account. These subscriptions renew automatically unless you cancel at least 24 hours before the current period or free trial ends, in your App Store or Google Play subscription settings; that is where you manage and cancel them, and Apple or Google handle their refunds under their rules. Premium bought in the app works everywhere you sign in to FITR8.",
            "**Free trial:** a first subscription starts with a free trial (30 days unless shown otherwise), once per account. You set up UPI AutoPay or your card at the start (Razorpay may make a small, refunded check). You are charged when the trial ends unless you cancel before then; if you cancel during the trial, Premium stays until the trial ends and you pay nothing.",
            "**Renewal:** subscriptions renew automatically at the end of each period and are charged through the mandate you set up, with the advance notice your bank or UPI app gives under RBI rules, until you cancel. If a renewal payment fails, Premium pauses until it is paid; Razorpay may retry the payment.",
            "**Cancelling:** cancel any time on fitr8.com/premium while signed in. Nothing more is charged after you cancel, and Premium stays on until the end of the period you paid for. You can also revoke the AutoPay mandate in your UPI app or bank; that stops renewals too.",
            "**Refunds:** payments are for the period that starts with them, so we don’t refund part-used periods. If you were charged twice, charged after cancelling, or charged in error, email askfitr8@gmail.com within 30 days and we will refund it to the original payment method (banks usually take 5–7 working days). Nothing here limits refunds the law gives you.",
            "**Deleting your account cancels a website subscription:** no further payments are taken. Time already paid for is not refunded. A subscription bought in the App Store or Google Play is billed by Apple or Google, so cancel it in their subscription settings: deleting your FITR8 account can't stop it.",
            "**New phone:** sign in with the same FITR8 account and Premium is there. For Premium bought in the app, “Restore” on the Premium screen links your App Store or Google Play purchase to your FITR8 account again. A subscription bought in the app belongs to the FITR8 account it was bought from and can't unlock a second account at the same time.",
            "**Price changes:** if the price of your subscription changes, we tell you in advance and, where required, ask for your agreement before charging the new price.",
          ],
        },
      ],
    },
    {
      id: "fair-use",
      title: "7. Fair use and daily limits",
      blocks: [
        "To keep FITR8 fast and affordable for everyone, some features have daily limits that reset at midnight in your time zone. With Premium these are currently 10 AI photo scans (meals and labels together) and 40 coach messages a day, and up to 50 reminders. Limits may change to keep the service running fairly; the app always shows where you stand.",
      ],
    },
    {
      id: "acceptable-use",
      title: "8. What you must not do",
      blocks: [
        {
          list: [
            "Break the law, or use FITR8 to harm yourself or others.",
            "Access, or try to access, another person’s account or data.",
            "Upload content that isn’t yours to share, is illegal, sexual, violent or hateful, or shows other people without their consent.",
            "Try to get around limits, the Premium paywall or security measures, or reverse-engineer, scrape, overload or disrupt the service.",
            "Use bots or automation to send messages, scans or requests, or use FITR8 or its AI outputs to build a competing product or train AI models.",
            "Try to make the AI coach produce harmful content, or submit false food or label data on purpose.",
            "Pretend to be FITR8, our staff or another person.",
          ],
        },
        "The [Community Guidelines](/community-guidelines) explain this in more detail and are part of these terms.",
      ],
    },
    {
      id: "your-content",
      title: "9. Your content",
      blocks: [
        "You own the photos, logs, messages and other content you add to FITR8. You give FITR8 a limited, worldwide, royalty-free permission to store, process and display that content only to run the service for you, as described in the Privacy Policy, including sending it to the providers that power its features. This permission ends when you delete the content or your account, except for copies in short-lived backups.",
        "When you scan a nutrition label, you also allow FITR8 to use the product’s name, brand and nutrition values (never your photo or who you are) to help other users who scan the same product.",
        "If you send us feedback or ideas, we may use them to improve FITR8 without owing you anything, and without naming you unless you agree.",
      ],
    },
    {
      id: "our-content",
      title: "10. FITR8’s content",
      blocks: [
        "The FITR8 name, logo, app, website, designs, food database, training plans, articles and software belong to FITR8 or its licensors. We give you a personal, non-transferable, revocable licence to use the app and website for your own fitness, under these terms. Don’t copy, sell or redistribute them without our written permission.",
      ],
    },
    {
      id: "third-parties",
      title: "11. Other services",
      blocks: [
        "FITR8 works with services run by others, such as Google and Apple sign-in, Apple Health, Health Connect, the App Store, Google Play, Razorpay and product databases. Their terms apply to your use of them, and we are not responsible for how they work or for content on outside websites FITR8 links to.",
      ],
    },
    {
      id: "changes-availability",
      title: "12. Changes and availability",
      blocks: [
        "We keep improving FITR8 and may add, change or remove features. We work to keep the service available but can’t promise it will always be uninterrupted or error-free, for example during maintenance or outages of the services we rely on. If we remove a paid feature you are subscribed to, we will tell you and you may cancel.",
      ],
    },
    {
      id: "ending",
      title: "13. Suspension and ending",
      blocks: [
        "You can stop using FITR8 and delete your account at any time. We may limit, suspend or close an account that seriously or repeatedly breaks these terms or the Community Guidelines, puts others at risk, or where the law requires it. Where we reasonably can, we will tell you why and give you a chance to respond. If we close your account without a good reason, you may ask the store for a refund of any unused Premium period.",
      ],
    },
    {
      id: "liability",
      title: "14. Disclaimers and liability",
      blocks: [
        "The service is provided “as is” and “as available”. To the extent the law allows, FITR8 does not promise any particular result, such as a weight change, and is not liable for indirect or consequential losses, or for decisions you make based on estimates or guidance in the app.",
        "To the extent the law allows, FITR8’s total liability to you for any claim about the service is limited to the amount you paid for FITR8 Premium in the 12 months before the claim. Nothing in these terms limits liability that cannot be limited by law, or your rights under the Consumer Protection Act, 2019 or other consumer law.",
        "You agree to compensate FITR8 for losses caused by your deliberate misuse of the service or breach of these terms.",
      ],
    },
    {
      id: "law",
      title: "15. Law and disputes",
      blocks: [
        "These terms are governed by the laws of India. If something goes wrong, please email us first: most problems are solved quickly that way. Any dispute that we can’t settle together will be decided by the courts of India. Nothing here removes your right to approach a consumer forum.",
      ],
    },
    {
      id: "changes",
      title: "16. Changes to these terms",
      blocks: [
        "We may update these terms as FITR8 changes. We update the date at the top and, if a change matters, tell you in the app before it takes effect. If you keep using FITR8 after that, the new terms apply; if you don’t agree, you can delete your account.",
      ],
    },
    {
      id: "contact",
      title: "17. Contact",
      blocks: [`Questions, complaints or support: ${EMAIL}.`],
    },
  ],
};

// ── Community Guidelines ───────────────────────────────────────────────────

const community: LegalDoc = {
  id: "community-guidelines",
  path: "/community-guidelines",
  title: "Community Guidelines",
  description:
    "How we keep FITR8 safe, honest and kind: healthy goals, respectful use of the AI coach, accurate food data and fair play.",
  updated: UPDATED,
  intro:
    "FITR8 is built for people working on their health at their own pace. Everyone who uses it, from the AI coach to the food data people scan and the messages they send our team, shapes what FITR8 is. These guidelines are how we keep it safe, honest and kind. They are part of our Terms & Conditions.",
  summary: [
    "Chase progress, not extremes: no crash diets, purging or unsafe shortcuts.",
    "Treat the coach, the help chat and our team with respect.",
    "Keep food data honest, and photos to food and labels.",
    "Your account is yours alone. Play fair with limits and Premium.",
  ],
  sections: [
    {
      id: "spirit",
      title: "Our spirit",
      blocks: [
        "Fitness is personal. Some days you log every bite, some days you don’t; both are fine. FITR8 celebrates consistency over perfection and progress over appearance. We want every part of FITR8 to leave people feeling more capable, not more anxious.",
      ],
    },
    {
      id: "healthy-goals",
      title: "1. Healthy goals come first",
      blocks: [
        {
          list: [
            "Use FITR8 to build sustainable habits. Don’t use it to pursue starvation diets, extreme fasting, purging, over-exercising or dangerous rates of weight loss or gain.",
            "Don’t ask the coach to help with unsafe practices, such as very-low-calorie diets without medical supervision, misusing laxatives, diuretics or diet pills, or using steroids and other performance-enhancing drugs. The coach is built to decline and point you to safer options.",
            "Be honest about injuries and medical conditions in your profile. FITR8 adjusts your plan to keep you safe, but only if it knows.",
            "FITR8 never sets a deficit or surplus for anyone under 18. Please don’t enter a false age to get around that.",
          ],
        },
        {
          note: "If food, weight or exercise is starting to feel out of control, you’re not alone, and help works. In India, call Tele-MANAS on 14416 (free, 24×7, many languages). Elsewhere, contact a local helpline or a doctor. In an emergency, call 112.",
        },
      ],
    },
    {
      id: "coach",
      title: "2. Respect the AI coach and the help chat",
      blocks: [
        {
          list: [
            "Talk to the coach about your food, training, sleep and progress. It works best with honest, specific questions.",
            "Don’t use the coach or the help chat to create content that is illegal, sexual, hateful, harassing or violent, or to plan harm to yourself or anyone else.",
            "Don’t try to trick the AI into ignoring its safety rules, revealing its instructions or acting outside FITR8’s purpose.",
            "Don’t share other people’s personal details, or yours beyond what the conversation needs. The help chat on our website is public-facing: never put personal or health information in it.",
            "The coach is guidance, not a doctor. For medical questions, it will tell you to see a professional, and it means it.",
          ],
        },
      ],
    },
    {
      id: "food-data",
      title: "3. Keep food data honest",
      blocks: [
        "When you scan a nutrition label, the product’s nutrition values can help everyone else who scans the same barcode. That makes accuracy a shared responsibility.",
        {
          list: [
            "Scan the real, current label of the product in your hand, and correct anything the scan got wrong before saving.",
            "Never enter fake, joke or promotional values, or label data for a different product.",
            "Brands and sellers: don’t use FITR8 to promote your products or alter their listings. Write to us if a listing for your product is wrong.",
          ],
        },
      ],
    },
    {
      id: "photos",
      title: "4. Photos you upload",
      blocks: [
        {
          list: [
            "Meal and label photos should show food, drinks, packaging and labels. Keep people, faces, documents, screens and anything private out of the frame where you can.",
            "Profile photos must be appropriate: no nudity, violence, hate symbols, or someone else’s image used without permission.",
            "Only upload photos you took or have the right to use.",
          ],
        },
      ],
    },
    {
      id: "sharing",
      title: "5. Sharing FITR8 and your progress",
      blocks: [
        "We love it when you share FITR8 with friends or post your progress and tag us. When you do:",
        {
          list: [
            "Be truthful. Don’t promise results, make medical claims or present FITR8 as a cure or treatment.",
            "Don’t spam invite links, post them in places that don’t allow it, or use fake accounts or misleading offers to get sign-ups.",
            "Don’t pretend to be FITR8, our staff or an official partner, and don’t use the FITR8 name or logo in a way that suggests we endorse you.",
            "Respect others’ choices: don’t body-shame, mock or pressure anyone about their food, weight or fitness.",
          ],
        },
      ],
    },
    {
      id: "team",
      title: "6. Talking to our team",
      blocks: [
        "Feedback, bug reports and blunt opinions all help us make FITR8 better, so please keep sending them. We ask only that you keep it respectful: threats, harassment, abusive language or repeated spam towards our team aren’t acceptable, and we may stop responding to or close accounts that send them.",
      ],
    },
    {
      id: "fair-play",
      title: "7. Fair play",
      blocks: [
        {
          list: [
            "One person per account. Don’t share, sell or transfer your account.",
            "Don’t create multiple accounts to get around daily limits, free trials or a suspension.",
            "Don’t use bots, scripts or scrapers, or try to bypass Premium, limits or security.",
            "Don’t try to access anyone else’s data. If you find a security problem, tell us privately and we will thank you for it.",
          ],
        },
      ],
    },
    {
      id: "reporting",
      title: "8. Reporting a problem",
      blocks: [
        `If you see wrong food data, a coach answer that seemed unsafe, a security issue, someone misusing the FITR8 name, or anything else that breaks these guidelines, email ${EMAIL} with what happened and, if you can, a screenshot. In the app you can also use Help & support → Send feedback. We read every report.`,
      ],
    },
    {
      id: "enforcement",
      title: "9. What happens when guidelines are broken",
      blocks: [
        "Depending on how serious and repeated it is, we may correct or remove the content (for example a wrong food listing), give a warning, limit features such as scanning or the coach, or suspend or close the account. Where we reasonably can, we explain why and let you respond. Where there is a risk to someone’s safety, or the law requires it, we may contact the authorities.",
        "These guidelines grow with FITR8. When we update them, we change the date at the top. Thank you for helping keep FITR8 a good place to get healthier.",
      ],
    },
  ],
};

export const LEGAL_DOCS: Record<LegalDocId, LegalDoc> = {
  privacy,
  terms,
  "community-guidelines": community,
};

export const isLegalDocId = (value: unknown): value is LegalDocId =>
  typeof value === "string" && (LEGAL_DOC_IDS as readonly string[]).includes(value);

/** One run of text: plain, bold, or a link (`href` is `/path`, `mailto:` or `https:`). */
export type LegalInline = { text: string; href?: string; bold?: boolean };

const INLINE = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;

/** Splits markup text into runs: `[label](href)` → link, `**words**` → bold, the rest plain. */
export function legalInline(text: string): LegalInline[] {
  const out: LegalInline[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push(m[1] !== undefined ? { text: m[1], href: m[2] } : { text: m[3]!, bold: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/** The page's public link, for sharing (`https://www.fitr8.com/privacy`). */
export const legalUrl = (doc: LegalDoc, section?: string) =>
  `${LEGAL_SITE_URL}${doc.path}${section ? `#${section}` : ""}`;

/**
 * A legal page as the phone app shows it. Premium is sold in the app through the App Store / Google
 * Play (2026-12-05) and also on the website, and Apple and Google forbid apps from telling users
 * where else to pay, so the in-app Terms leave out the website's buying details: section 6 keeps
 * what Premium is, the in-app purchase terms and the rules that protect the user. The Privacy Policy keeps every disclosure but doesn't name the payment provider or methods
 * (`IN_APP_PRIVACY`). Other pages are unchanged.
 */
/** "…, Google Play, Razorpay and product databases" → without the payment provider's name. */
const withoutProcessor = (block: LegalBlock): LegalBlock => {
  const strip = (t: string) => t.replace(/,? Razorpay(?= and|,)/g, "");
  if (typeof block === "string") return strip(block);
  if ("list" in block) return { list: block.list.map(strip) };
  if ("note" in block) return { note: strip(block.note) };
  return block;
};

/**
 * In-app Privacy Policy: the same disclosures, without naming the payment provider or how it is
 * paid (those point to buying outside the app). The website's policy keeps the full wording.
 */
const IN_APP_PRIVACY: Record<string, string> = {
  "If you buy FITR8 Premium:":
    "If you have FITR8 Premium: your plan, subscription status, payment identifiers, amounts and dates, and the payment method type. Our payment provider handles the payment itself; we never see or store your card number, UPI PIN or bank details.",
  "**Razorpay:**":
    "**Payment provider:** a regulated payment aggregator that processes FITR8 Premium payments and keeps the payment records the law requires.",
  "Payment records (amount, date, plan and Razorpay payment ID)":
    "Payment records (amount, date, plan and payment ID): kept for 8 years after the payment, as Indian tax and accounting law requires, even after you delete your account; only the payment details are kept, not your logs or profile.",
};
const neutralPayments = (text: string) => {
  const key = Object.keys(IN_APP_PRIVACY).find((k) => text.startsWith(k));
  return key ? IN_APP_PRIVACY[key]! : text;
};
const privacyBlock = (block: LegalBlock): LegalBlock => {
  if (typeof block === "string") return neutralPayments(block);
  if ("list" in block) return { list: block.list.map(neutralPayments) };
  if ("note" in block) return { note: neutralPayments(block.note) };
  return block;
};

export function inAppLegalDoc(doc: LegalDoc): LegalDoc {
  if (doc.id === "privacy") {
    return {
      ...doc,
      summary: doc.summary.map(neutralPayments),
      sections: doc.sections.map((section) => ({
        ...section,
        blocks: section.blocks.map(privacyBlock),
      })),
    };
  }
  if (doc.id !== "terms") return doc;
  const mentionsBuying = (text: string) => /fitr8\.com\/premium|Razorpay|website/i.test(text);
  return {
    ...doc,
    summary: doc.summary.filter((line) => !mentionsBuying(line)),
    sections: doc.sections.map((section) =>
      section.id !== "premium"
        ? { ...section, blocks: section.blocks.map(withoutProcessor) }
        : {
            ...section,
            blocks: [
              ...section.blocks.filter((b) => typeof b === "string" && !mentionsBuying(b)),
              "Deleting your FITR8 account doesn't cancel a subscription bought in the App Store or Google Play: cancel it in your App Store or Google Play subscription settings.",
            ],
          },
    ),
  };
}
