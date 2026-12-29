// Crisis board: the steps to take when someone is being scammed, extorted, or impersonated,
// laid out as stops on a board so the person can see the whole path and how far they've come.
// The intake interview decides which steps apply and which ones to do first.
// Progress, notes, and case facts live in clients.settings.crisis_board (no migration needed).
import { stateFrom } from "./us-states";

export type Answer = "yes" | "no" | "unsure";
export type Answers = Record<string, Answer>;

export type Question = { id: string; ask: string; hint: string };

export const QUESTIONS: Question[] = [
  { id: "money_sent", ask: "Has any money, gift card, or crypto already been sent?", hint: "Even a small test payment counts. Time matters for getting it back." },
  { id: "bank_exposed", ask: "Have they shown, asked for, or been given bank or card details?", hint: "Including account numbers, deposit dates, or online banking logins." },
  { id: "still_contact", ask: "Is the scammer still in contact?", hint: "Texts, calls, DMs, or someone claiming to help catch them." },
  { id: "images_threat", ask: "Are they threatening to share photos or videos?", hint: "Real or claimed. Most of these threats are bluffs, but there's a specific step for them." },
  { id: "impersonation", ask: "Are fake accounts using the person's name or photos?", hint: "On dating apps, social media, or anywhere else." },
  { id: "has_website", ask: "Does the person run a website or business domain?", hint: "If yes, we check that it can't be hijacked or spoofed." },
];

export type Item = {
  id: string;
  label: string;
  detail: string;
  link?: { href: string; text: string };
  tool?: Tool;                            // an inline step on the board that feeds Goodname's scanners
  only?: string;                          // shown only when this answer is yes
  state?: string;                         // shown only to residents of this state (2-letter code); shown when the state is unknown
  firstIf?: string[];                     // marked "do first" when any of these answers is yes
  note?: string;                          // placeholder for the note field (what to write down for the report). Never ask for account numbers or passwords.
};

// Inline tools on the client board. Each one turns plain answers into monitored assets or evidence,
// so the person never sees the operator screens behind them.
export type Tool = "profile" | "photos" | "check" | "reportlink" | "warnpost" | "emailsites" | "footprint" | "brokers";

export type Stop = { id: string; name: string; title: string; why: string; did: string; next: string; items: Item[] };

export const STOPS: Stop[] = [
  {
    id: "safe", name: "Safe ground", title: "Stop the damage", did: "stopped the damage", next: "cutting off the scammer",
    why: "Nothing else holds while the scammer still has a line in. Cut contact first, then keep everything.",
    items: [
      { id: "stop_contact", label: "Stop replying and block them everywhere", detail: "Every app they used. That includes anyone offering to help catch them or get money back; that's a common second scam.", firstIf: ["still_contact"], note: "Which accounts and numbers were blocked" },
      { id: "no_pay", label: "Don't send money or move money for anyone", detail: "No payments, gift cards, crypto, and no depositing checks or receiving money on someone else's behalf.", firstIf: ["money_sent", "still_contact"] },
      { id: "no_apps", label: "Remove any app they asked you to install", detail: "Screen-sharing and remote-control apps (AnyDesk, TeamViewer, and similar) give them your device." },
      { id: "save_evidence", label: "Save the evidence before anything gets deleted", detail: "Screenshot the conversations, profiles, usernames, phone numbers, and payment requests. Don't delete the chats.", note: "Where the screenshots are saved" },
      { id: "stopncii", label: "Register the images with StopNCII", detail: "Creates a fingerprint of the image on your own device so major platforms block uploads. The image itself is never sent.", link: { href: "https://stopncii.org", text: "StopNCII.org" }, only: "images_threat", firstIf: ["images_threat"] },
    ],
  },
  {
    id: "vault", name: "The vault", title: "Lock down the money", did: "locked down your money", next: "your money",
    why: "If they have bank details, assume they'll try to use them. Banks can do a lot when told early.",
    items: [
      { id: "call_bank", label: "Call the bank", detail: "Use the number on the back of the card, not one anyone sent you. Ask for a new account number, a verbal password on the account, and alerts on every withdrawal.", firstIf: ["bank_exposed", "money_sent"], note: "Bank name, date called, reference or case number" },
      { id: "recall", label: "Ask for any payment already sent to be recalled or disputed", detail: "Wire recalls and card disputes work best within a day or two. Ask the payment app too if one was used.", only: "money_sent", firstIf: ["money_sent"], note: "Amount, date, method, where it went" },
      { id: "cards", label: "Replace any card that was shared", detail: "The bank can issue a new number the same day." },
      { id: "freeze", label: "Freeze credit at all three bureaus", detail: "Free, and stops new accounts being opened in the person's name. Lift it later when applying for credit.", link: { href: "https://www.usa.gov/credit-freeze", text: "How to freeze (USA.gov)" } },
      { id: "payment_apps", label: "Check payment apps", detail: "Zelle, Venmo, PayPal, Cash App: look for unknown payees or linked devices, and turn on alerts." },
    ],
  },
  {
    id: "door", name: "Front door", title: "Secure email and phone", did: "secured your email and phone", next: "your email and phone",
    why: "Email and phone number are how they find you and how they reset everything else.",
    items: [
      { id: "email_pw", label: "New password for the main email", detail: "Long and not used anywhere else." },
      { id: "email_2fa", label: "Turn on two-step verification for your email", detail: "Two-step verification means a second check after your password. For that second check, an authenticator app (Google Authenticator, Microsoft Authenticator) or a passkey is safest. Text-message codes are the weakest, because whoever steals your number gets them. Open each email account below for its steps." },
      { id: "email_sites", label: "See which sites your email is signed up on", detail: "We check about 120 sites for an account using your email. Close any you don't use, and change the password on the ones you keep. Nothing is posted or sent to you by those sites.", tool: "emailsites" },
      { id: "email_rules", label: "Check email forwarding and recovery settings", detail: "Remove any forwarding rule, recovery email, or recovery phone you don't recognize. Scammers add these to keep access." },
      { id: "carrier_pin", label: "Lock your phone number with your carrier", detail: "Stops someone moving your number to their own phone and getting your security codes. Open your carrier below for its steps." },
      { id: "pw_manager", label: "Change any reused passwords", detail: "A password manager makes this a one-time job." },
    ],
  },
  {
    id: "home", name: "Home base", title: "Accounts and websites", did: "locked your accounts", next: "your accounts",
    why: "Social accounts and websites are what get hijacked next, and what a fake account points people away from.",
    items: [
      { id: "social_2fa", label: "Lock down your social accounts", detail: "For each app you use: turn on two-step verification (choose an authenticator app over text codes when it asks), then sign out of devices you don't recognize. Open each one below for its steps." },
      { id: "leaks", label: "Confirm your email addresses and phone numbers", detail: "We check which data breaches they've shown up in and keep watching for new ones.", tool: "profile" },
      { id: "domains", label: "Confirm your website", detail: "We check that it can't be taken over, and that nobody can send email pretending to be it.", tool: "profile", only: "has_website" },
      { id: "registrar_2fa", label: "Two-step on the registrar and web host", detail: "Whoever controls these controls the website and its email.", only: "has_website" },
    ],
  },
  {
    id: "sweep", name: "Clean sweep", title: "Pull personal info off the web", did: "pulled your info off the web", next: "getting your info off the web",
    why: "People-search sites are where scammers get addresses, relatives, and phone numbers.",
    items: [
      { id: "drop", label: "If you live in California: one request to 600+ data brokers", detail: "The state's free DROP tool sends a delete request to every registered data broker at once. You verify you live in California, then they must keep deleting your data every 45 days. Status shows up within about 90 days. You can also file it for a parent or relative.", link: { href: "https://consumer.drop.privacy.ca.gov", text: "California DROP" }, note: "Date filed and DROP reference", state: "CA" },
      { id: "brokers", label: "Remove your people-search listings", detail: "These sites show your address, phone, and relatives to anyone. We look for you on about 70 of them. For each one we find, open it, follow the steps, and tap \"I sent the request\". We check again in six weeks, because listings come back.", tool: "brokers" },
      { id: "google_results", label: "Ask Google to drop results showing address or phone", detail: "Google's Results about you tool.", link: { href: "https://myactivity.google.com/results-about-you", text: "Results about you" } },
    ],
  },
  {
    id: "watch", name: "Watchtower", title: "Start watching the web", did: "started the watch", next: "setting up the watch",
    why: "From here on, your team watches the web for you, so you don't have to.",
    items: [
      { id: "footprint", label: "See your footprint report", detail: "One summary of everything we found about you online, and what to fix first. Run it after you've confirmed your profile.", tool: "footprint" },
      { id: "assets_name", label: "Confirm your name and social accounts", detail: "We search the web, dating sites, and known scam sites for them from now on.", tool: "profile" },
      { id: "assets_images", label: "Add a few photos of yourself", detail: "The ones on your profiles. We watch for them being reused on fake accounts.", tool: "photos" },
      { id: "ai_check", label: "Check the pictures the scammer sent", detail: "We look for hidden signs a picture was made with AI. If it was, that goes in your case report as proof.", tool: "check", firstIf: ["still_contact"] },
      { id: "report_link", label: "Share your report-a-fake link", detail: "If friends or followers run into an account pretending to be you, they can send it to your team here.", tool: "reportlink", firstIf: ["impersonation"] },
      { id: "warn_followers", label: "Post a short warning on your real accounts", detail: "Copy this and post it. It tells people the fakes aren't you.", tool: "warnpost", only: "impersonation" },
    ],
  },
  {
    id: "report", name: "Case file", title: "Report it", did: "filed your report", next: "filing the report",
    why: "Everything gathered on the way is now a case. File it once, in the right places, with the report below.",
    items: [
      { id: "ic3", label: "File with the FBI at IC3", detail: "Covers scams, extortion, and money sent online. Paste from the case report.", link: { href: "https://www.ic3.gov", text: "ic3.gov" }, note: "IC3 complaint ID" },
      { id: "ftc", label: "File with the FTC", detail: "Feeds the database police and regulators search.", link: { href: "https://reportfraud.ftc.gov", text: "ReportFraud.ftc.gov" }, note: "FTC report number" },
      { id: "police", label: "File a local police report", detail: "Banks and credit bureaus often ask for the report number.", note: "Department and report number" },
      { id: "platforms", label: "Report the accounts on each platform", detail: "Use the platform's scam or impersonation option, not a general report.", note: "Platforms and accounts reported" },
      { id: "take_it_down", label: "If any image gets posted, send a TAKE IT DOWN request", detail: "Covers real, altered, and AI-generated intimate images. Use the platform's intimate imagery form; it has 48 hours to remove the image and copies. Your team tracks the clock. If the person is under 18, report to NCMEC instead (report.cybertip.org).", only: "images_threat", note: "Platform, link, and date sent" },
    ],
  },
];

export type Fact = { id: string; label: string; hint: string; long?: boolean };

// Case facts collected for the report. Kept short and factual; this is what investigators ask for.
export const FACTS: Fact[] = [
  { id: "summary", label: "What happened", hint: "In plain words, in order. When it started, how they made contact, what they asked for, what was sent.", long: true },
  { id: "scammer_ids", label: "Scammer accounts and contact details", hint: "Usernames, profile links, phone numbers, emails, websites. One per line.", long: true },
  { id: "money", label: "Money lost", hint: "Amount, date, method (wire, Zelle, gift card, crypto), and where it went. One payment per line.", long: true },
  { id: "first_contact", label: "Date of first contact", hint: "Approximate is fine." },
  { id: "platforms", label: "Where it happened", hint: "TikTok, iMessage, WhatsApp, dating app, etc." },
];

export type BoardState = {
  started_at: string;
  answers: Answers;
  done: Record<string, string>;           // item id -> ISO time checked off
  notes: Record<string, string>;          // item id -> note
  facts: Record<string, string>;          // fact id -> text
  checks?: ImageCheck[];                  // scammer images run through the AI check
  email_sites?: EmailSites[];             // results of the email account check, one entry per email
  photos?: string[];                      // storage paths of the person's own photos
  profile?: Profile;                      // getting-started profile the person confirmed
  discover_runs?: string[];               // ISO times of account searches (rate limit)
};

// What the person confirmed on the getting-started step. Each confirmed entry is a monitored asset.
export type Profile = {
  name: string;
  other_names: string;                    // one per line
  emails: string[];
  phones: string[];
  email?: string;                         // older boards stored one of each
  phone?: string;
  city: string;
  accounts: { platform: string; value: string; url?: string; mine: boolean }[];
  websites: { value: string; mine: boolean }[];
  saved_at?: string;
};

// Boards saved before multiple emails and phones carried a single email and phone.
export function normProfile(p: Profile): Profile {
  return { ...p, emails: p.emails?.length ? p.emails : p.email ? [p.email] : [], phones: p.phones?.length ? p.phones : p.phone ? [p.phone] : [] };
}

export type EmailSites = { email: string; at: string; found: { name: string; domain: string }[]; unchecked: number; checked: number };

export type ImageCheck = { path: string; name: string; verdict: string; summary: string; at: string };

// home: the person's state if known (from the profile's "City, State"). State-specific steps hide for other states.
export const visibleItems = (stop: Stop, answers: Answers, home?: string | null) =>
  stop.items.filter((i) => (!i.only || answers[i.only] === "yes") && (!i.state || !home || i.state === home));
export const isFirst = (item: Item, answers: Answers) => !!item.firstIf?.some((k) => answers[k] === "yes");

export function progress(state: BoardState) {
  const stops = STOPS.map((s) => {
    const items = visibleItems(s, state.answers, stateFrom(state.profile?.city));
    const done = items.filter((i) => state.done[i.id]).length;
    const urgent = items.some((i) => !state.done[i.id] && isFirst(i, state.answers));
    return { stop: s, items, done, total: items.length, complete: done === items.length, urgent };
  });
  const current = stops.findIndex((s) => !s.complete);
  const total = stops.reduce((n, s) => n + s.total, 0);
  const done = stops.reduce((n, s) => n + s.done, 0);
  return { stops, current: current === -1 ? stops.length : current, total, done };
}

// One plain sentence about where the person is, for the top of the board and the operator's client page.
export function progressSentence(p: ReturnType<typeof progress>): string {
  const done = p.stops.filter((s) => s.complete).map((s) => s.stop.did);
  if (p.current >= STOPS.length) return "You've done every stop. Your team keeps watching from here.";
  const next = STOPS[p.current].next;
  if (!done.length) return `First: ${next}.`;
  const list = done.length === 1 ? done[0] : done.length === 2 ? `${done[0]} and ${done[1]}` : `${done.slice(0, -1).join(", ")}, and ${done[done.length - 1]}`;
  return `You've ${list}. Next: ${next}.`;
}

