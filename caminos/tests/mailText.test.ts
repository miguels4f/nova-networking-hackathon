import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { esc, introEmail, logoUrl, introReminderEmail, meetingCancelledEmail, meetingReminderEmail, refreshEmail, scheduleEmail, whenText, type IntroInput } from "../src/mailText";

// The logo depends on PUBLIC_URL: every test starts without one (the text wordmark), the logo tests set it.
beforeEach(() => { vi.stubEnv("PUBLIC_URL", ""); });
afterEach(() => { vi.unstubAllEnvs(); });

// Invented fixtures: no real person, address or link.
const PIC = "https://lh3.googleusercontent.com/a/ACg8ocJ_x=s96-c";
const intro: IntroInput = {
  mentorFirstName: "Lucía",
  subject: "Ana, from gestora to producto: a 30-minute chat?",
  intro: "I'm Routes, an AI assistant that connects people who want to change jobs with people who already made that move. Ana would like to talk to you.",
  why: "I'm writing to you because you started as a bank advisor.\n\nIt's exactly the path Ana is considering.",
  ask: "Could you spare 30 minutes to help someone start the path you walked? If you accept, I'll put you in touch.",
  seeker: { firstName: "Ana", picture: PIC, line: "Gestora de banca · Madrid", studies: "Grado en ADE", destination: "Tecnología" },
  cited: [{ text: "Same degree: Grado en ADE" }, { text: "Made the jump 2 years ago" }, { text: "Third" }, { text: "Fourth, not shown" }],
  acceptUrl: "https://routes.test/m/accept?t=AAA&x=1",
  declineUrl: "https://routes.test/m/decline?t=BBB",
  onboardingUrl: "https://routes.test/mentor/CCC",
  contactOrigin: "We have your contact from the Nova database.",
  stopUrl: "https://routes.test/m/stop?t=DDD",
};

/** Every width the html sets: width="N" attributes and width:Npx styles (max-width included). */
const widths = (html: string) => [...html.matchAll(/(?:\bwidth="(\d+)"|width:(\d+)px)/g)].map((m) => Number(m[1] ?? m[2]));

describe("esc and whenText", () => {
  it("escapes html", () => expect(esc(`<a href="x">&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;"));
  it("writes the date in English, in Madrid time", () => {
    expect(whenText("2026-12-13T15:00:00Z")).toBe("Sunday 13 December, 16:00");
    expect(whenText("2026-07-14T20:30:00Z")).toBe("Tuesday 14 July, 22:30");
  });
});

const PUBLIC = "https://caminos-production.up.railway.app";
const LOGO = `${PUBLIC}/comunidad/assets/routes-mail-green.png`;

describe("the Routes logo in the header", () => {
  it("builds the absolute png url from PUBLIC_URL, with or without a trailing slash, and drops path tails and queries", () => {
    expect(logoUrl(PUBLIC)).toBe(LOGO);
    expect(logoUrl(`${PUBLIC}/`)).toBe(LOGO);
    expect(logoUrl(`  ${PUBLIC}///  `)).toBe(LOGO);
    expect(logoUrl("https://routes.example.org/app/?x=1#y")).toBe("https://routes.example.org/app/comunidad/assets/routes-mail-green.png");
  });
  it("is null (the text wordmark) without PUBLIC_URL, with http, with localhost or a private address, or with junk", () => {
    for (const bad of [undefined, "", "   ", "not a url", "http://caminos-production.up.railway.app", "ftp://x.example.com", "https://localhost:3000", "https://127.0.0.1", "https://192.168.1.20", "https://10.0.0.5", "https://172.16.4.1", "https://mylaptop", "https://mylaptop.local"])
      expect(logoUrl(bad as string | undefined)).toBeNull();
  });
  it("every email shows the logo as a png <img alt=Routes> when PUBLIC_URL is a public https url", () => {
    vi.stubEnv("PUBLIC_URL", `${PUBLIC}/`);
    const base = { toFirstName: "Lucía", otherFirstName: "Ana", whenIso: "2026-12-13T15:00:00Z", meetingUrl: "https://m.test/x", stopUrl: null as string | null };
    const all = [
      introEmail(intro),
      introReminderEmail({ mentorFirstName: "Lucía", seekerFirstName: "Ana", subject: null, acceptUrl: "https://r.test/a", declineUrl: "https://r.test/d", onboardingUrl: null, contactOrigin: "o", stopUrl: "https://r.test/s" }),
      scheduleEmail({ ...base, otherFirstName: "Ana", canReply: true }),
      meetingReminderEmail({ ...base, cancelUrl: "https://r.test/c" }),
      meetingCancelledEmail({ ...base, by: "seeker" }),
      refreshEmail({ mentorFirstName: "Lucía", profileUrl: "https://r.test/p", freshUrl: "https://r.test/f", stopUrl: "https://r.test/s" }),
    ];
    for (const m of all) {
      expect(m.html).toContain(`<img src="${LOGO}" alt="Routes"`);
      // Gmail and Outlook apps ignore color-scheme: the header pill and the white card carry bgcolor as well as the css background
      expect(m.html).toContain('bgcolor="#ffffff" style="background:#ffffff;border:1px solid #d3e2da;border-radius:30px"'); // the header
      expect(m.html).toContain('bgcolor="#ffffff" style="width:100%;background:#ffffff;border:1px solid #d3e2da;border-radius:24px'); // the card
      expect(m.html).not.toMatch(/\.svg|localhost/);
      expect(m.html.match(/>Routes<\/td>/g)).toHaveLength(1); // the name next to the image, once: not the text wordmark as well
      expect(m.html).not.toMatch(/background(-image)?:\s*url|url\(/i);
      expect(m.text.startsWith("Routes\n\n")).toBe(true);
    }
  });
  it("without a public https PUBLIC_URL there is no image at all, only the text wordmark (a laptop never sends a localhost logo)", () => {
    for (const url of ["", "http://localhost:3000", "https://localhost", "http://caminos-production.up.railway.app"]) {
      vi.stubEnv("PUBLIC_URL", url);
      const m = introEmail({ ...intro, seeker: { ...intro.seeker, picture: null } });
      expect(m.html).not.toContain("<img");
      expect(m.html).not.toContain("localhost");
      expect(m.html).toContain(">Routes</td>");
    }
  });
  it("escapes the url it puts in src", () => {
    vi.stubEnv("PUBLIC_URL", 'https://x.example.com/a"b');
    const m = introEmail({ ...intro, seeker: { ...intro.seeker, picture: null } });
    expect(m.html).not.toContain('a"b');
  });
});

describe("introEmail", () => {
  const e = introEmail(intro);
  it("holds every link, the origin, the AI line and the cited texts, in text and html", () => {
    expect(e.subject).toBe(intro.subject);
    for (const part of [e.text, e.html]) {
      expect(part).toContain("Routes is an AI assistant, not a person.");
      expect(part).toContain(intro.contactOrigin);
      expect(part).toContain("Same degree: Grado en ADE");
      expect(part).toContain("Made the jump 2 years ago");
      expect(part).toContain("What you have in common");
    }
    expect(e.text).toContain(`Yes, I accept: ${intro.acceptUrl}`);
    expect(e.text).toContain(`No, thanks: ${intro.declineUrl}`);
    expect(e.text).toContain(`If you don't want to receive more messages: ${intro.stopUrl}`);
    expect(e.text).toContain(`review your mentor profile (two minutes): ${intro.onboardingUrl}`);
    expect(e.html).toContain(`href="https://routes.test/m/accept?t=AAA&amp;x=1"`);
    expect(e.html).toContain(`href="${intro.declineUrl}"`);
    expect(e.html).toContain(`href="${intro.stopUrl}"`);
    expect(e.html).toContain(`href="${intro.onboardingUrl}"`);
    expect(e.html).toContain("Yes, I accept");
    expect(e.html).toContain("No, thanks");
  });

  it("keeps the 'why you' paragraph and the intro line, and has no Spanish copy of its own", () => {
    for (const part of [e.text, e.html]) {
      expect(part).toContain("writing to you because you started as");
      expect(part).toContain("Routes, an AI assistant that connects people who want to change jobs");
      expect(part).not.toMatch(/Hola|Sí, acepto|No, gracias|Quiere llegar|charla|minutos/);
    }
    expect(e.html).toContain('<html lang="en">');
  });

  it("shows at most 3 cited texts", () => {
    for (const part of [e.text, e.html]) {
      expect(part).toContain("Third");
      expect(part).not.toContain("Fourth");
    }
  });

  it("text and html go in the same order: wordmark, greeting and intro, the seeker, why, common, ask, answers, footer", () => {
    const marks = ["Routes", "Hello Lucía,", "would like to talk to you", "Gestora de banca · Madrid", "Grado en ADE", "Wants to move into Tecnología", "writing to you because", "What you have in common", "Same degree", "Could you spare 30 minutes", "Yes, I accept", "No, thanks", "first time", "Nova", "AI assistant, not a person", "more messages"];
    for (const part of [e.text, e.html]) {
      const at = marks.map((m) => part.indexOf(m));
      expect(at.every((i) => i >= 0)).toBe(true);
      expect(at).toEqual([...at].sort((x, y) => x - y));
    }
    expect(e.text.startsWith("Routes\n\nHello Lucía,\nI'm Routes,")).toBe(true);
  });

  it("the seeker card: round 64px photo with the name as alt text, the name, the line, the studies and the destination", () => {
    expect(e.html).toContain(`<img src="${PIC}" width="64" height="64" alt="Ana"`);
    expect(e.html).toContain("border-radius:32px");
    expect(e.html).toContain(">Ana</div>");
    expect(e.html).toContain("Wants to move into Tecnología");
    expect(e.text).toContain("Ana\nGestora de banca · Madrid\nGrado en ADE\nWants to move into Tecnología");
  });

  it("without a picture (or with one that is not Google's) there is a round initial and no img; without a name, 'Someone'", () => {
    for (const picture of [null, "https://evil.example.com/a.png", "http://lh3.googleusercontent.com/a", "https://lh9.googleusercontent.com/a", "javascript:alert(1)", `https://lh3.googleusercontent.com/${"a".repeat(500)}`]) {
      const x = introEmail({ ...intro, seeker: { ...intro.seeker, picture } });
      expect(x.html).not.toContain("<img");
      expect(x.html).not.toContain("evil.example.com");
      expect(x.html).toMatch(/28px\/64px[^>]*>A<\/div>/);
    }
    const anon = introEmail({ ...intro, cited: [], seeker: { ...intro.seeker, firstName: null, picture: null, studies: null } });
    expect(anon.text).toContain("Someone\nGestora de banca · Madrid\nWants to move into Tecnología");
    expect(anon.html).toContain(">Someone</div>");
    expect(anon.html).not.toContain("Grado en ADE");
  });

  it("greets the mentor by name, or bare", () => {
    expect(e.text).toContain("Hello Lucía,\n");
    expect(e.text.match(/Hello/g)).toHaveLength(1);
    const anon = introEmail({ ...intro, mentorFirstName: null });
    expect(anon.text).toContain("Hello,\n");
    expect(anon.html).toContain(">Hello,</p>");
  });

  it("adds the onboarding line only with a url, and leaves out an empty common section", () => {
    const none = introEmail({ ...intro, onboardingUrl: null, cited: [] });
    expect(none.text).not.toContain("first time");
    expect(none.html).not.toContain("first time");
    expect(none.text).not.toContain("What you have in common");
    expect(none.html).not.toContain("What you have in common");
    expect(e.text).toContain("This is the first time we write to you.");
    expect(e.html).toContain("This is the first time we write to you.");
  });

  it("escapes data and draft text in the html: a name with markup, a why, a cited text, a destination", () => {
    const x = introEmail({
      ...intro,
      mentorFirstName: `Lu<i>cía</i>`,
      intro: "I'm <b>the agent</b>",
      why: "Line <b>1</b>\n\nOther & more",
      cited: [{ text: "<script>alert(1)</script>" }],
      ask: `a & "b"`,
      seeker: { ...intro.seeker, firstName: `<img src=x onerror=alert(1)>`, line: "<u>role</u>", studies: "<s>x</s>", destination: "<script>d</script>" },
    });
    for (const bad of ["<script", "<img src=x", "<b>", "<i>", "<u>", "<s>"]) expect(x.html).not.toContain(bad);
    expect(x.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(x.html).toContain("alt=\"&lt;img src=x onerror=alert(1)&gt;\"");
    expect(x.html).toContain("Line &lt;b&gt;1&lt;/b&gt;");
    expect(x.html).toContain("Other &amp; more");
    expect(x.html).toContain("a &amp; &quot;b&quot;");
    expect(x.html).toContain("Wants to move into &lt;script&gt;d&lt;/script&gt;");
    expect(x.html).toContain("<p");
    expect(x.text).toContain("<img src=x onerror=alert(1)>"); // plain text is not escaped
  });

  it("is email-safe: one table of at most 560px, inline styles, no external css, fonts or scripts, serif headline with Georgia", () => {
    expect(Math.max(...widths(e.html))).toBeLessThanOrEqual(560);
    expect(e.html).toContain("max-width:560px");
    expect(e.html).toContain("align=\"center\"");
    expect(e.html.match(/<body/g)).toHaveLength(1);
    expect(e.html).not.toMatch(/<style|<script|<link|@import|@font-face|url\(/i);
    expect(e.html).toContain("Georgia");
    expect(e.html).toContain('bgcolor="#066756"'); // the primary pill's solid teal, also for Outlook (no gradients there)
    expect(e.html).toContain("border:2px solid #005e52;color:#005e52"); // the outlined pill
    expect(e.html).toContain("border-radius:25px");
  });

  it("looks like the app: light mint page, a white rounded card with a soft border, serif greeting under a mint marker, ink text", () => {
    expect(e.html).toContain('<body bgcolor="#eef6f2" style="margin:0;padding:20px 12px;background:#eef6f2">'); // the page
    expect(e.html).toMatch(/background:#ffffff;border:1px solid #d3e2da;border-radius:24px/); // the card
    expect(e.html).toMatch(/font:normal 26px\/1\.15 'New York',Georgia[^>]*color:#123737">Hello Lucía,<\/p>/);
    expect(e.html).toContain('bgcolor="#a7f3d0"'); // the mint marker
    expect(introEmail({ ...intro, own: "In my words." }).html).toContain("border-left:3px solid #10b981"); // the quote's emerald bar
    expect(e.html).toContain("color:#123737");
  });

  it("keeps nothing of the old blue and gold deck colours", () => {
    for (const old of ["#003594", "#192a6b", "#ffb81c", "#53565a", "#edf1f8", "#d5deef"]) expect(e.html.toLowerCase()).not.toContain(old);
  });

  it("is Outlook-safe and light only: an MSO-only 560px table around the card, and color-scheme light", () => {
    expect(e.html).toContain('<meta name="color-scheme" content="light">');
    expect(e.html).toMatch(/<!--\[if mso\]><table role="presentation" align="center" width="560"[^>]*><tr><td><!\[endif\]-->/);
    expect(e.html).toContain("<!--[if mso]></td></tr></table><![endif]-->");
    expect(e.html.indexOf("<!--[if mso]><table")).toBeLessThan(e.html.indexOf("max-width:560px"));
  });
});

describe("scheduleEmail", () => {
  const base = { toFirstName: "Lucía", otherFirstName: "Pepe", whenIso: "2026-12-13T15:00:00Z", meetingUrl: "https://meet.test/abc-def", stopUrl: "https://routes.test/mentor/r/tok/optout", canReply: true };
  it("the mentor's copy: greeting, Madrid time, 30 minutes, meeting url, reply line naming the seeker, stop link", () => {
    const e = scheduleEmail(base);
    expect(e.subject).toBe("Your 30-minute Routes chat: Sunday 13 December, 16:00");
    expect(e.text.startsWith("Routes\n\nHello Lucía,")).toBe(true);
    expect(e.text).toContain("Your 30-minute chat now has a date: Sunday 13 December, 16:00 (Madrid time)");
    expect(e.text).not.toContain("20-minute");
    expect(e.text).toContain("https://meet.test/abc-def");
    expect(e.text).toContain("If you want to write before the chat, reply to this email: it will reach Pepe.");
    expect(e.text).toContain("Routes is an AI assistant, not a person. If you don't want to receive more messages from Routes: https://routes.test/mentor/r/tok/optout");
    expect(e.html).toContain(`href="https://meet.test/abc-def"`);
    expect(e.html).toContain(`href="https://routes.test/mentor/r/tok/optout"`);
    expect(e.html).toContain("it will reach Pepe.");
    expect(e.html).toContain('<meta name="color-scheme" content="light">');
    expect(e.html).toContain("<!--[if mso]><table");
  });
  it("the seeker's copy has no stop link and no /mentor/ url at all, in text and html", () => {
    const e = scheduleEmail({ ...base, toFirstName: "Pepe", otherFirstName: "Lucía", stopUrl: null });
    for (const part of [e.text, e.html]) {
      expect(part).not.toContain("/mentor/");
      expect(part).not.toContain("more messages");
      expect(part).toContain("Routes is an AI assistant, not a person.");
      expect(part).toContain("it will reach Lucía.");
    }
    expect(e.text.startsWith("Routes\n\nHello Pepe,")).toBe(true);
    expect(e.text).toContain("https://meet.test/abc-def");
    expect(e.html).not.toContain("href=\"https://routes.test");
  });
  it("names 'the other person' without a name, drops the reply line when the other side cannot be written to, and greets bare without a name", () => {
    expect(scheduleEmail({ ...base, otherFirstName: null }).text).toContain("it will reach the other person.");
    const none = scheduleEmail({ ...base, canReply: false });
    expect(none.text).not.toContain("reply to this email");
    expect(none.html).not.toContain("reply to this email");
    expect(scheduleEmail({ ...base, toFirstName: null }).text.startsWith("Routes\n\nHello,\n")).toBe(true);
  });
  it("has the same frame as the intro: wordmark, one pill button to the meeting link, at most 560px, no external resources", () => {
    const e = scheduleEmail(base);
    expect(e.html).toContain(">Routes</td>");
    expect(e.html).toContain("Join the chat");
    expect(e.html.match(/<a href="https:\/\/meet\.test\/abc-def"/g)).toHaveLength(1);
    expect(e.html).toContain("border-radius:25px");
    expect(Math.max(...widths(e.html))).toBeLessThanOrEqual(560);
    expect(e.html).not.toMatch(/<style|<script|<link|<img|@import|url\(/i); // PUBLIC_URL is empty here: no logo image
    expect(e.text.startsWith("Routes\n\n")).toBe(true);
  });
  it("neither copy, in text or html, carries a /mentor/ link (the stop link of the mentor's copy is the pool's /mentor/r/... one only when given)", () => {
    const seeker = scheduleEmail({ ...base, toFirstName: "Pepe", otherFirstName: "Lucía", stopUrl: null });
    expect(seeker.text + seeker.html).not.toContain("/mentor/");
    const mentor = scheduleEmail({ ...base, stopUrl: null });
    expect(mentor.text + mentor.html).not.toContain("/mentor/");
    expect(mentor.html).not.toContain("more messages");
  });
});

describe("introReminderEmail", () => {
  const x = { mentorFirstName: "Lucía", seekerFirstName: "Ana", subject: "Ana, from gestora to producto: a 30-minute chat?", acceptUrl: "https://routes.test/m/accept", declineUrl: "https://routes.test/m/decline",
    onboardingUrl: null, contactOrigin: "We have your contact from the Nova database.", stopUrl: "https://routes.test/m/stop" };
  it("is short, names the seeker, offers a no-rejection way out and has the same two buttons and the usual footer", () => {
    const r = introReminderEmail(x);
    expect(r.subject).toBe("Reminder: Ana, from gestora to producto: a 30-minute chat?");
    for (const part of ["Hello Lucía,", "A few days ago I wrote to you on behalf of Ana", "30 minutes to hear how you made your move", "they will never receive a rejection", "Yes, I accept: https://routes.test/m/accept", "No, thanks: https://routes.test/m/decline", "AI assistant, not a person", "https://routes.test/m/stop", "Nova database"])
      expect(r.text).toContain(part);
    expect(r.text).not.toContain("first time"); // no onboarding line without onboardingUrl
    expect(r.html).toContain(">Yes, I accept</a>");
    expect(r.html).toContain(">No, thanks</a>");
    expect(Math.max(...widths(r.html))).toBeLessThanOrEqual(560);
  });
  it("falls back to 'someone' and to the generic subject, adds the onboarding line when given, and caps the subject at 200", () => {
    const r = introReminderEmail({ ...x, seekerFirstName: null, subject: null, onboardingUrl: "https://routes.test/mentor/CCC" });
    expect(r.subject).toBe("A quick reminder from Routes");
    expect(r.text).toContain("on behalf of someone");
    expect(r.text).toContain("first time we write to you");
    expect(introReminderEmail({ ...x, subject: "x".repeat(200) }).subject).toHaveLength(200);
  });
});

describe("meetingReminderEmail", () => {
  const x = { toFirstName: "Lucía", otherFirstName: "Ana", whenIso: "2026-12-13T15:00:00Z", meetingUrl: "https://routes.test/reunion/V", cancelUrl: "https://routes.test/mentor/x/X", stopUrl: "https://routes.test/m/stop" };
  it("says coming up (not tomorrow), the Madrid time and who, with the join button and a one-click cancel", () => {
    const r = meetingReminderEmail(x);
    expect(r.subject).toBe("Coming up: your 30-minute Routes chat with Ana");
    expect(r.subject + r.text + r.html).not.toContain("Tomorrow");
    for (const part of ["Hello Lucía,", "Coming up: your 30-minute chat with Ana at Sunday 13 December, 16:00 (Madrid time).", "https://routes.test/reunion/V", "Can't make it? Cancel in one click and we'll let Ana know kindly.", "https://routes.test/mentor/x/X", "https://routes.test/m/stop"])
      expect(r.text).toContain(part);
    expect(r.html).toContain(">Join the chat</a>");
    expect(r.html).toContain('href="https://routes.test/mentor/x/X"');
  });
  it("without a confirmUrl the join button is the primary one and there is no 'I'll be there'", () => {
    for (const r of [meetingReminderEmail(x), meetingReminderEmail({ ...x, confirmUrl: null })]) {
      expect(r.text + r.html).not.toContain("be there");
      expect(r.html).toMatch(/<a href="https:\/\/routes\.test\/reunion\/V"[^>]*background:#066756;background-image:linear-gradient\(135deg,#0c8971 0%,#066756 100%\);[^"]*border:2px solid #066756;color:#ffffff">Join the chat<\/a>/);
    }
  });
  it("with a confirmUrl: a primary 'I'll be there' button before the outlined join link, the cancel stays, and the text has the link", () => {
    const r = meetingReminderEmail({ ...x, confirmUrl: "https://routes.test/m/confirm?t=A&x=1" });
    expect(r.html).toMatch(/<a href="https:\/\/routes\.test\/m\/confirm\?t=A&amp;x=1"[^>]*background:#066756;background-image:linear-gradient\(135deg,#0c8971 0%,#066756 100%\);[^"]*border:2px solid #066756;color:#ffffff">I&#39;ll be there<\/a>/);
    expect(r.html).toMatch(/<a href="https:\/\/routes\.test\/reunion\/V"[^>]*background:#ffffff;border:2px solid #005e52;color:#005e52">Join the chat<\/a>/);
    expect(r.html.indexOf("I&#39;ll be there")).toBeLessThan(r.html.indexOf(">Join the chat<"));
    expect(r.html).toContain(">Cancel the chat</a>");
    expect(r.html).toContain("Can&#39;t make it? Cancel in one click");
    expect(r.text).toContain("I'll be there: https://routes.test/m/confirm?t=A&x=1");
    expect(r.text.indexOf("I'll be there")).toBeLessThan(r.text.indexOf("Join here at that time"));
    expect(r.text).toContain("Can't make it? Cancel in one click and we'll let Ana know kindly.");
  });
  it("escapes everything from data in the reminder, the confirm link and the names included", () => {
    const r = meetingReminderEmail({ ...x, toFirstName: "<b>L</b>", otherFirstName: `"><script>x</script>`, confirmUrl: `https://routes.test/c"><script>1</script>`, meetingUrl: `https://routes.test/j"onclick="x` });
    expect(r.html).not.toMatch(/<script|<b>|"onclick=|"><script/);
    expect(r.html).toContain("&lt;b&gt;L&lt;/b&gt;");
    expect(r.html).toContain("&quot;&gt;&lt;script&gt;x&lt;/script&gt;");
  });
  it("the copy without a stop link has none, in text or html", () => {
    const r = meetingReminderEmail({ ...x, stopUrl: null });
    expect(r.text + r.html).not.toMatch(/stop|more messages/);
  });
});

describe("meetingCancelledEmail", () => {
  it("to the seeker when the mentor cancelled: kind, not about them, where to go on", () => {
    const r = meetingCancelledEmail({ toFirstName: "Ana", otherFirstName: "Lucía", whenIso: "2026-12-13T15:00:00Z", by: "mentor", stopUrl: null });
    expect(r.text).toContain("Lucía can't make it to your chat on Sunday 13 December, 16:00");
    expect(r.text).toContain("These things happen, and it isn't about you.");
    expect(r.text).toContain("You can talk to someone else on your route in Routes.");
    expect(r.text + r.html).not.toContain("another time");
    expect(r.text + r.html).not.toMatch(/stop|more messages/);
  });
  it("to the mentor when the seeker cancelled: thanks them, and carries the stop link", () => {
    const r = meetingCancelledEmail({ toFirstName: "Lucía", otherFirstName: "Ana", whenIso: "2026-12-13T15:00:00Z", by: "seeker", stopUrl: "https://routes.test/m/stop" });
    expect(r.text).toContain("Ana can't make it to your chat on Sunday 13 December, 16:00");
    expect(r.text).toContain("Thank you for offering your time; we'll get in touch if someone else would like to talk.");
    expect(r.text).toContain("https://routes.test/m/stop");
  });
  it("copes with missing names", () => {
    expect(meetingCancelledEmail({ toFirstName: null, otherFirstName: null, whenIso: "2026-12-13T15:00:00Z", by: "mentor", stopUrl: null }).text).toContain("Your mentor can't make it");
    expect(meetingCancelledEmail({ toFirstName: null, otherFirstName: null, whenIso: "2026-12-13T15:00:00Z", by: "seeker", stopUrl: null }).text).toContain("The person who asked can't make it");
  });
});

describe("refreshEmail", () => {
  const r = refreshEmail({ mentorFirstName: "Lucía", profileUrl: "https://routes.test/mentor/M/profile", freshUrl: "https://routes.test/mentor/M/fresh", stopUrl: "https://routes.test/mentor/M/optout" });
  it("asks whether the path is still up to date and offers the two buttons", () => {
    expect(r.subject).toBe("Is your path still up to date?");
    expect(r.text).toContain("It's been a few months since you last checked your profile. People choose who to talk to from it, so it's worth keeping current.");
    expect(r.html).toContain('href="https://routes.test/mentor/M/profile"');
    expect(r.html).toContain(">Update my profile</a>");
    expect(r.html).toContain('href="https://routes.test/mentor/M/fresh"');
    expect(r.html).toContain(">My path is still current</a>");
  });
  it("has the AI assistant line and the stop link", () => {
    expect(r.text).toContain("AI assistant, not a person");
    expect(r.text).toContain("https://routes.test/mentor/M/optout");
    expect(r.html).toContain("stop receiving messages");
  });
});

describe("introEmail with the seeker's own words", () => {
  const own = "I want to make the same move you made.\n\nWhat do you wish you had known in your first year?";
  it("shows them as a labelled quote in place of our paragraph, escaped, in both parts", () => {
    const m = introEmail({ ...intro, own: own + " <b>x</b>" });
    const name = intro.seeker.firstName;
    expect(m.html).toMatch(new RegExp(`In ${name}(&#39;|')s own words`));
    expect(m.html).toContain("What do you wish you had known in your first year?");
    expect(m.html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(m.html).not.toContain("<b>x</b>");
    expect(m.text).toContain(`In ${name}'s own words:\nI want to make the same move you made.`);
    expect(m.text).not.toContain(intro.why.trim());
  });
  it("without them keeps our paragraph", () => {
    const m = introEmail({ ...intro, own: null });
    expect(m.text).toContain(intro.why.trim());
    expect(m.html).not.toContain("own words");
  });
});
