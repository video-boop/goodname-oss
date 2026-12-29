// Where fake profiles show up, and how each platform takes impersonation reports.
// Links verified Oct 2026 where noted; others point to the platform's help center with the option to choose.
// Recheck before quoting a link to a client if it is more than a few months old.

export type Platform = {
  key: string;
  label: string;
  closed: boolean;             // true when Goodname cannot see the profile (needs a member to look)
  how: string;                 // what the client does
  link?: string;
  linkLabel?: string;
  needs: string;               // what the report form asks for
  whoCanReport: string;
};

export const PLATFORMS: Platform[] = [
  {
    key: "facebook", label: "Facebook profile or page", closed: false,
    how: "In the app: open the fake profile, tap ⋯, Find support or report, then Pretending to be someone. Without logging in, use Facebook's impersonation form.",
    link: "https://www.facebook.com/help/contact/295309487309948", linkLabel: "Facebook impersonation form",
    needs: "Link to the fake profile, your real profile link, and a photo ID if asked.",
    whoCanReport: "You, or anyone who sees it (in the app).",
  },
  {
    key: "facebook_dating", label: "Facebook Dating", closed: true,
    how: "Dating profiles are only visible to other Facebook Dating users. Ask the person who saw it to report it inside Dating (profile, ⋯, Report). Also file Facebook's impersonation form for the account behind it.",
    link: "https://www.facebook.com/help/contact/295309487309948", linkLabel: "Facebook impersonation form",
    needs: "Screenshots of the Dating profile (name, age, photos, bio) and your real profile link.",
    whoCanReport: "The person who saw it (inside Dating), plus you via the form.",
  },
  {
    key: "instagram", label: "Instagram", closed: false,
    how: "In the app: profile, ⋯, Report, Report account, It's pretending to be someone else, Me. Or use Instagram's impersonation form.",
    link: "https://help.instagram.com/contact/636276399721841", linkLabel: "Instagram impersonation form",
    needs: "The fake username, your real username, and a photo ID.",
    whoCanReport: "Only you (Instagram does not accept impersonation reports from friends).",
  },
  {
    key: "hinge", label: "Hinge", closed: true,
    how: "Submit a request to Hinge support and choose Safety and Reporting. Include everything visible on the profile.",
    link: "https://help.hinge.co/hc/en-us/articles/360010851874-I-need-to-report-an-impersonation-or-fake-profile", linkLabel: "Hinge: report an impersonation",
    needs: "Exact name, age, bio, photos (screenshots), and any location, phone, or email details.",
    whoCanReport: "You, or someone legally authorized to act for you. The person who matched can also report in the app.",
  },
  {
    key: "bumble", label: "Bumble", closed: true,
    how: "Ask the person who saw it to report it in the app (profile, Report, Fake profile). You contact Bumble support through its help center and choose the option for someone using your photos.",
    link: "https://bumble.com/help", linkLabel: "Bumble help center",
    needs: "Screenshots of the profile and proof the photos are yours (links to your real accounts).",
    whoCanReport: "The person who saw it (in the app), plus you via support.",
  },
  {
    key: "tinder", label: "Tinder", closed: true,
    how: "In Tinder's help center, choose Someone is impersonating me. The person who matched can also report it in the app.",
    link: "https://www.help.tinder.com", linkLabel: "Tinder help center",
    needs: "Screenshots of the profile and, if asked, a photo ID or links to your real social accounts.",
    whoCanReport: "You via the help center; the person who matched in the app.",
  },
  {
    key: "match_group", label: "Match, Plenty of Fish, OkCupid, other dating sites", closed: true,
    how: "Use the site's help center or contact form and ask for an impersonation review. The person who saw it should also report it in the app.",
    needs: "Screenshots, the profile name and age shown, and proof the photos are yours.",
    whoCanReport: "You via support; members in the app.",
  },
  {
    key: "tiktok", label: "TikTok", closed: false,
    how: "In the app: profile, ⋯, Report, Report account, Pretending to be someone, Me.",
    needs: "The fake username.",
    whoCanReport: "You, in the app.",
  },
  {
    key: "x", label: "X (Twitter)", closed: false,
    how: "Use X's impersonation form and choose the option that an account is impersonating you.",
    link: "https://help.twitter.com/en/forms/authenticity/impersonation", linkLabel: "X impersonation form",
    needs: "The fake username and a government photo ID.",
    whoCanReport: "You.",
  },
  {
    key: "linkedin", label: "LinkedIn", closed: false,
    how: "On the profile: More, Report/Block, Report content on profile, Profile information, Fake account or impersonation.",
    needs: "The fake profile link.",
    whoCanReport: "You or any member.",
  },
  {
    key: "messages", label: "Text, WhatsApp, phone, or email", closed: true,
    how: "Not a platform report. If they asked for money, report it to the FTC and IC3, and warn the person to stop replying. Forward scam texts to 7726 (SPAM).",
    link: "https://reportfraud.ftc.gov", linkLabel: "FTC ReportFraud",
    needs: "Screenshots of the messages, the number or address used, and any payment details requested.",
    whoCanReport: "The person who was contacted, plus you.",
  },
  {
    key: "classifieds", label: "Craigslist or other classifieds", closed: false,
    how: "Flag the listing as prohibited on the site, then email the site's abuse contact with the link and screenshots.",
    needs: "The listing link and screenshots.",
    whoCanReport: "Anyone.",
  },
  {
    key: "other_site", label: "Other website", closed: false,
    how: "Contact the site owner, then the hosting provider's abuse address (look it up with a WHOIS search).",
    link: "https://www.whois.com/whois/", linkLabel: "WHOIS lookup",
    needs: "The page link and screenshots.",
    whoCanReport: "Anyone.",
  },
  {
    key: "other_app", label: "Other app", closed: true,
    how: "Ask the person who saw it to report it in the app, and contact the app's support with screenshots.",
    needs: "Screenshots and the profile name.",
    whoCanReport: "The person who saw it, plus you.",
  },
];

export const platformByKey = (k?: string | null) => PLATFORMS.find((p) => p.key === k) ?? null;
