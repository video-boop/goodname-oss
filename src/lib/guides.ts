// Step-by-step how-tos shown inside board steps, one per app, carrier, or email provider.
// Menus change; each guide links to the provider's own help page. Paths checked Oct 2026.
// Recheck any guide older than a few months before relying on the exact menu names.

export type Guide = {
  id: string;
  label: string;
  steps: string[];                 // turn the protection on
  devices?: string[];              // see and sign out of logged-in devices
  link?: { href: string; text: string };
};

export type GuideGroup = "social" | "email" | "carrier";

export const GUIDES: Record<GuideGroup, Guide[]> = {
  social: [
    {
      id: "facebook", label: "Facebook",
      steps: ["Open Facebook and go to Menu, then Settings & privacy, then Settings.", "Tap Accounts Center, then Password and security, then Two-factor authentication.", "Pick your Facebook account and choose an authentication app (best) or text message. Follow the prompts."],
      devices: ["In Accounts Center, Password and security, tap Where you're logged in.", "Log out of any phone, computer, or location you don't recognize."],
      link: { href: "https://www.facebook.com/help", text: "Facebook Help Center (search: two-factor)" },
    },
    {
      id: "instagram", label: "Instagram",
      steps: ["Open Instagram, tap your profile picture, then the menu (three lines) at the top.", "Tap Accounts Center, then Password and security, then Two-factor authentication.", "Pick your Instagram account and choose an authentication app (best) or text message."],
      devices: ["In Accounts Center, Password and security, tap Where you're logged in.", "Log out of anything you don't recognize."],
      link: { href: "https://help.instagram.com", text: "Instagram Help Center (search: two-factor)" },
    },
    {
      id: "tiktok", label: "TikTok",
      steps: ["Open TikTok, tap Profile, then the menu (three lines) at the top right.", "Tap Settings and privacy, then Security (on some versions: Security and login).", "Tap 2-step verification, choose at least two methods, and turn it on."],
      devices: ["On the same Security page, tap Manage devices.", "Remove any device you don't recognize."],
      link: { href: "https://support.tiktok.com", text: "TikTok Help Center (search: 2-step verification)" },
    },
    {
      id: "x", label: "X (Twitter)",
      steps: ["Open X and go to Settings and privacy, then Security and account access, then Security.", "Tap Two-factor authentication.", "Choose an authentication app or security key. Text-message codes may not be offered on every account."],
      devices: ["In Security and account access, tap Apps and sessions, then Sessions.", "Log out of any session you don't recognize."],
      link: { href: "https://help.x.com/en/managing-your-account/two-factor-authentication", text: "X help: two-factor authentication" },
    },
    {
      id: "youtube", label: "YouTube (your Google account)",
      steps: ["YouTube uses your Google account. Go to myaccount.google.com and sign in.", "Open Security & sign-in, then select Turn on 2-Step Verification.", "Follow the steps. Google's prompt on your phone is the easiest second step."],
      devices: ["Go to myaccount.google.com/device-activity.", "Sign out of any device you don't recognize."],
      link: { href: "https://support.google.com/accounts/answer/185839", text: "Google help: 2-Step Verification" },
    },
    {
      id: "linkedin", label: "LinkedIn",
      steps: ["On LinkedIn, tap your photo (Me), then Settings & Privacy.", "Open Sign in & security, then Two-step verification, and turn it on.", "Choose an authenticator app (best) or phone number."],
      devices: ["In Sign in & security, open Where you're signed in.", "Sign out of any session you don't recognize."],
      link: { href: "https://www.linkedin.com/help/linkedin", text: "LinkedIn Help (search: two-step verification)" },
    },
  ],
  email: [
    {
      id: "google", label: "Gmail",
      steps: ["Go to myaccount.google.com and sign in.", "Open Security & sign-in, then select Turn on 2-Step Verification.", "Follow the steps. Then check Recovery email and Recovery phone on the same page and remove anything you don't recognize."],
      devices: ["Go to myaccount.google.com/device-activity and sign out of anything you don't recognize."],
      link: { href: "https://support.google.com/accounts/answer/185839", text: "Google help: 2-Step Verification" },
    },
    {
      id: "apple", label: "iCloud (Apple Account)",
      steps: ["On your iPhone, open Settings and tap your name at the top.", "Tap Sign-In & Security, then Two-Factor Authentication. Most accounts already have it on; if not, turn it on.", "Check Email & Phone Numbers on the same screen and remove anything you don't recognize."],
      devices: ["Back on Settings, your name: scroll to the list of devices.", "Tap any device you don't recognize and choose Remove from Account."],
      link: { href: "https://support.apple.com/102660", text: "Apple help: two-factor authentication" },
    },
    {
      id: "microsoft", label: "Outlook, Hotmail, or Live",
      steps: ["Go to account.microsoft.com and sign in.", "Open Security, then Manage how I sign in.", "Turn on Two-step verification and follow the steps."],
      devices: ["On the same Security page, review recent sign-in activity and change the password if anything looks wrong."],
      link: { href: "https://support.microsoft.com/help/12408", text: "Microsoft help: two-step verification" },
    },
    {
      id: "yahoo", label: "Yahoo Mail",
      steps: ["Sign in to Yahoo and open Account Info.", "Open Account Security.", "Turn on Two-step verification and follow the steps."],
      devices: ["On Account Security, review Recent activity and sign out of anything you don't recognize."],
      link: { href: "https://help.yahoo.com/kb/SLN5013.html", text: "Yahoo help: two-step verification" },
    },
    {
      id: "other_email", label: "Another email provider",
      steps: ["Sign in on a computer and open the account or security settings.", "Look for Two-step verification, Two-factor authentication, or 2FA, and turn it on.", "If you can't find it, your provider's help page will have it under the same name."],
      link: { href: "https://2fa.directory", text: "2FA Directory: which services support it" },
    },
  ],
  carrier: [
    {
      id: "verizon", label: "Verizon",
      steps: ["Open the My Verizon app.", "Go to Account, then Profile and settings, then Security settings.", "Turn on Number Lock and SIM Protection. Repeat for each line."],
      link: { href: "https://www.verizon.com/support/", text: "Verizon Support (search: Number Lock)" },
    },
    {
      id: "att", label: "AT&T",
      steps: ["Open the AT&T app and tap the person icon.", "Scroll to Wireless Account Lock and switch it on. It covers every line on the account.", "On AT&T Prepaid: Profile & Settings, then Account Info & Preferences, and lock each number."],
      link: { href: "https://www.att.com/support/", text: "AT&T Support (search: Wireless Account Lock)" },
    },
    {
      id: "tmobile", label: "T-Mobile",
      steps: ["Open the T-Life app and tap Manage, then your phone line.", "Scroll down, select SIM Protection, and turn it on.", "Then open Device details, Manage add-ons and data, and turn on Port Out Protection. You need both."],
      link: { href: "https://www.t-mobile.com/support", text: "T-Mobile Support (search: SIM Protection)" },
    },
    {
      id: "other_carrier", label: "Another carrier",
      steps: ["Call the carrier's customer service number (the one on their website, not one anyone sent you).", "Ask them to add a port-out PIN or number lock, and to block SIM changes without that PIN.", "Write the PIN down somewhere safe, not in your phone's notes."],
    },
  ],
};

// Which board steps get per-app guides, and from which group.
export const GUIDED_ITEMS: Record<string, GuideGroup> = { social_2fa: "social", email_2fa: "email", carrier_pin: "carrier" };

export const guideById = (group: GuideGroup, id: string) => GUIDES[group].find((g) => g.id === id);

// Email provider from an address.
export function emailProvider(email: string): string {
  const d = email.split("@")[1]?.toLowerCase() ?? "";
  if (["gmail.com", "googlemail.com"].includes(d)) return "google";
  if (["icloud.com", "me.com", "mac.com"].includes(d)) return "apple";
  if (["outlook.com", "hotmail.com", "live.com", "msn.com"].includes(d)) return "microsoft";
  if (["yahoo.com", "ymail.com", "rocketmail.com"].includes(d)) return "yahoo";
  return "other_email";
}

// All sub-step ids that are valid to store (parent:guide).
export const SUBSTEP_IDS = new Set(Object.entries(GUIDED_ITEMS).flatMap(([item, group]) => GUIDES[group].map((g) => `${item}:${g.id}`)));
