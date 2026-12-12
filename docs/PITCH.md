# Pitch: run-of-show, trailer, deck, script, backup video, Q&A

Sun 15:30 slot: 5:00 for presentation and live demo together, then 3:00 Q&A. Judging: MVP 50%, business 25%,
pitch 25% (`docs/BRIEF.md`). The jury wants a live demo, on time. The live steps stay in `docs/DEMO.md`
(live-flow table, persona "aeronautical engineer who wants to become a Forward Deployed Engineer", FDE).
Rule for everything below: only invented names, no real Nova profiles, no real brands, and anything not
built is marked "next step".

## 1. Run-of-show (5:00)
Roles: **P1** = opening speaker and voice of the pitch; **P2** = second speaker (business and close);
**Driver** = whoever types and taps in the app (can be P1 with the presenter panel at `?demo=1`).

| Time | Who | What is said | On screen |
|---|---|---|---|
| 0:00-0:30 | Trailer (VO) | The trailer lines in section 2 | Trailer video, full screen, sound on |
| 0:30-0:50 | P1 | "That person exists in our data: 125 of 200 people in Nova's survey have nobody they would dare ask for help. And 76 of 200 want one thing: someone who made their same jump. We built the agent that finds that person and asks them for you." | Slide 1 (problem + user) |
| 0:50-1:20 | P1 + Driver | Steps 1-4 of `docs/DEMO.md`: the four lines of the persona, by voice. P1 talks over the waits: "No forms. It interviews me and closes by itself." | App, interview screen (`/comunidad/index.html?demo=1`) |
| 1:20-2:05 | P1 | Steps 5-6: routes, then the FDE path. "These are real-shaped paths of people who started in engineering. Each reason cites a profile fact. I write nothing: the agent writes to the mentor as a declared agent." | Routes list, mentor card with reasons, intro draft |
| 2:05-2:35 | P1 | Step 7: "Mentor says yes, I pick a time." (Call skipped.) Step 8: "Fast-forward to after the chat", one answer, **Done**. | "Demo mode" card, booking, conclusions card (the 15 s analysis: say what it does) |
| 2:35-3:00 | P1 | Step 9: "Now I am not alone after one call: I join the FDE community." | Join, Home with first post |
| 3:00-3:30 | P1 | Community close (section 4, beat 7): the mentor sees how it went for the person they helped. | The mentor room (panel: Open the mentor's room): "What they did with your advice" |
| 3:30-3:55 | P2 | How it works: voice agent, Nova's MCP for real trajectories, Claude ranks and writes, MySQL, mentor email. | Slide 3 |
| 3:55-4:35 | P2 | Business: three buyers (organisations with alumni networks, public employment services and job portals, individuals by subscription), Nova is the data partner, why now. | Slide 4 |
| 4:35-5:00 | P2 | Next steps, team names, one-line close. | Slide 5 |

The live part (0:50-3:30) is 2:40, 10 s longer than the old 0:45-3:15 slot, because it now ends in the
community beat; the trailer takes 30 s and "how it works" shrinks to 25 s. Rehearse with a timer: two runs
under 5:00 before we go on.

**If running late (cut in this order):** (1) shorten the trailer to shots 1, 4, 7, 8 (about 15 s) or skip
it; (2) say steps 1-2 as one line, skip the typed fallback; (3) drop slide 3 to one sentence; (4) skip
the "analysis" wait in step 8 and go straight to Join; (5) never cut: one live route list, the "I write
nothing" moment, the mentor outcome, the "who pays" sentence.
**If the app fails:** go to the 1-minute backup video (section 5) without apologising, then continue at 3:30.

## 2. Trailer (target 30 s, hard max 35 s)
Idea: a person stuck in their job talks to their "future self", someone they have not met yet. The app makes
that conversation real. It ends on the line that hands over to the live demo. The character is invented:
"Alex", early 30s, an engineer. No logos, no real brands, no Nova data.

| # | Dur | Visual | On-screen text | VO / dialogue |
|---|---|---|---|---|
| 1 | 4 s | Alex at a desk at night, laptop light on their face, spreadsheets, an untouched coffee | "Monday. Again." | (VO, tired) "Same job. Same screen. Same answers." |
| 2 | 3 s | Alex at a window looking at a plane trail in the sky, phone in hand | | VO: "I know where I want to be." |
| 3 | 3 s | Alex's phone: a blank message box, cursor blinking, thumb hovering, then locks the phone | "Who do I even write to?" | VO: "I just don't know who to ask." |
| 4 | 4 s | Soft light change: Alex's reflection in the window becomes an older, calmer version of Alex in a different office | | Future self (VO, warm): "Hi, Alex. I was where you are." |
| 5 | 4 s | Over-the-shoulder: Alex and future self, two silhouettes talking, split-screen, two cities | | Alex: "How did you do it?" Future self: "I asked someone who had done it first." |
| 6 | 4 s | Quick cuts: Alex nods, takes notes, smiles for the first time | | VO: "Someone you have not met yet. Someone who already walked your path." |
| 7 | 4 s | Alex opens the app on the phone, the agent's voice wave pulsing | "Your future self is a person." | VO: "We find them. We ask for you." |
| 8 | 4 s | Black, title card | "[Product name]: talk to the person you could become" | VO: "Let me show you." (cut to live demo) |

Total 30 s. The product name is not fixed in the docs: use the team's name, or "TBD".
Honesty check: "future self" is a metaphor; the demo shows a real mentor who did the move, never an AI
pretending to be someone.

**Text-to-video prompts (Higgsfield or similar).** Paste the CHARACTER block at the start of every prompt.
CHARACTER: "Alex, a woman in her early 30s, shoulder-length dark brown wavy hair, olive skin, grey wool
cardigan over a white shirt, small silver stud earrings, tired but kind eyes. FUTURE SELF: the same
woman about ten years older, short hair with a few silver strands, charcoal blazer, calm confident
expression, same face shape."
STYLE (append to all): "cinematic, shallow depth of field, soft natural light, 35mm, muted teal and warm amber
palette, 16:9, no text, no logos, no brand names, no real people, generic anonymous setting."

1. "[CHARACTER] sits alone at a desk in a dim open-plan office at night, laptop glow on her face, a cold
   untouched coffee, rows of spreadsheets on screen (blurred). Slow push-in. [STYLE]"
2. "[CHARACTER] stands at an office window at dusk, looks up at a thin white aircraft contrail across the
   sky, holding a phone. Gentle rack focus from the glass to the sky. [STYLE]"
3. "Close-up of a phone screen with an empty message box and a blinking cursor, [CHARACTER]'s thumb hovering,
   then she locks the phone and exhales. Screen content blurred and generic. [STYLE]"
4. "[CHARACTER]'s reflection in a window slowly changes into [FUTURE SELF] in a different bright office,
   one continuous dissolve, warm light rising. [STYLE]"
5. "Split screen, two cities: left [CHARACTER] on a sofa with a laptop, right [FUTURE SELF] at a kitchen
   table with a laptop, both talking and nodding in a video call, no readable screen content. [STYLE]"
6. "Quick montage: [CHARACTER] listening, writing in a notebook, then smiling for the first time, hopeful.
   Handheld, warm light. [STYLE]"
7. "[CHARACTER] on a train platform at morning, holding a phone, a soft blue audio waveform on the phone
   screen, she speaks to it and smiles. No readable text. [STYLE]"
8. "Plain near-black background with soft light grain, leave empty space for a title added in editing. [STYLE]"

**Keeping Alex consistent:** generate shot 1 first and pick one frame; reuse it as the reference image (or
the platform's character/"soul" reference) in every following shot, with the same CHARACTER text word for
word. Keep clothing and hair fixed; shoot mostly medium and close shots; fix the seed if the tool allows.
Generate 2-3 takes per shot and keep the best; add all text, titles and the voice in the editor (CapCut or
similar), not in the generator. Record the VO once, in one voice.
**Fallback if generation fails or looks wrong:** (a) 6-8 still images of the same character (same prompts,
image mode) with slow zoom and the same VO; (b) VO over a black screen with the on-screen text lines; (c)
skip the trailer and start at 0:30 with the problem slide (the demo gets 30 s more). Decide by Sun 11:00;
do not spend credits after the 12:00 freeze. Check the generator's terms before showing the clip publicly (red line 3).

## 3. Deck (BuilderBase: max 5 slides)
Every figure: base and how it was measured. Dataset figures are from `docs/ANALYSIS.md` (the organisers'
synthetic survey, 200 people, counted in Python). `docs/EVAL.md` is still empty: no product figure yet.

| # | Slide | Bullets | The one figure |
|---|---|---|---|
| 1 | Problem | You do not know the path or its name; you do not dare write to a stranger; one call is not a relationship | "125 of 200 have nobody they would dare ask for help" (kit, `relaciones` table, counted in code; synthetic data, a hypothesis not proof) |
| 2 | User | Students and career changers, 20-35; they want someone who made their jump; strangers reply to "you are where I was" | "76 of 200 want to meet someone who made their same transition" (kit P11, open-answer themes assigned by Claude Sonnet, counted in code). Check: `docs/IDEA.md` says 72, see open questions |
| 3 | Product | Voice interview, no forms; real paths with reasons that cite a profile fact; the agent asks the mentor as a declared agent and you only hear about yeses; community afterwards | TBD: needs a measured figure (mentor order agrees with hand order in k of 20 seekers, `docs/EVAL.md` template). Fallback: "one live run, 12 Dec: interview closed after 4 answers, 5 engineering-to-AI paths, n=1, not a benchmark" |
| 4 | Business | Three buyers: (1) organisations with strong alumni networks (universities, business schools, companies with alumni programmes) license it as a service for their members; (2) public employment services such as SEPE and job portals, for people whose jobs AI is reshaping; (3) individuals who pay themselves, a one-off pack or a subscription. Nova's Recruiter MCP is the data partner; why now: AI is making many jobs lose their sense, and AI messages flood inboxes | "91 of 200 often get messages that look AI-written" (kit P21, count of closed answers). Price: TBD, needs a measured figure. Supply: 200 of 200 offer mentoring in something (P22) |
| 5 | Next steps | Real phone call for mentors who miss data; weekly community digest; mentor outcome report for all mentors (if not finished tonight); pilot with one university; measure second conversations | TBD: needs a measured figure (share of chats that reach a second one, to be measured with users) |

## 4. Live-demo script (spoken, 0:50-3:30)
Follow `docs/DEMO.md` live flow, steps 1-9, skip the call. Presenter lines in quotes; the app lines are
those of the live-flow table.
1. **0:50 Say, then speak to the app (step 1-2):** "I am an aeronautical engineer in Madrid. I want to move into
   AI, in a technical role close to clients, like a Forward Deployed Engineer." (Use the full lines of the
   table.) While it replies: "It listens and reflects. No form."
2. **1:05 Worry and question (steps 3-4):** say the worry (niche profile) and "If I could ask someone who made
   that move: how did you land your first AI job...". "It closes the interview by itself after four answers."
3. **1:20 Routes (step 5):** tap Tecnologia. "Five people who started in engineering and now work in AI. Every
   reason cites a fact from their profile, so I can see why this person. Names are hidden, as it should be."
4. **1:40 Ask (step 6):** tap the FDE path, **Request intro**. "I did not write a word. The agent introduces itself
   as an agent, says who I am and what we share. If the mentor says no, I never see it, and it finds another."
5. **2:05 Booked, call skipped (steps 7-8):** **Simulate the mentor's yes**, pick a time. "Demo mode, nobody is
   emailed. The call is 30 minutes; let's fast-forward. In the real app Routes knows the call is over and asks me
   by itself; on stage this button stands in." Tap **I had the chat**, then (panel) **Add a sample transcript**,
   give the one answer, **Done**. Over the 15 s wait: "It reads the transcript and my feedback, builds my next
   steps and rates the match for the next seeker." Panel **Open my profile** if there is time: everything the
   agent knows about me, in one place.
6. **2:35 Community (step 9):** **Tell <mentor> how it went** (the seeker chooses; notes and rating stay private),
   then **Join**. "The relationship does not end with a call: I am in the FDE community."
7. **3:00 The mentor's reward (built 12 Dec night: the mentor room).** Panel **Open the mentor's room**: "The
   mentor who helped me sees what I took from the chat and my next steps, and that I joined the community. The
   agent also interviewed them about their path before the chat and asked them how it went after: that is
   their profile card. People help when they know it was worth their time. That is why they say yes again."
8. **3:30 Hand over to P2 for slides 3-5.**
Do not: type the question as a question, mention a real name from Nova, or open the video call.

## 5. Backup video (1:00)
Record Sun before 15:30 on the demo laptop, and keep a copy on a phone. Play it without apologising if the
network or the API fails. Silent screen recording with a short VO, subtitles in English.
| Time | Content |
|---|---|
| 0:00-0:08 | Trailer shots 1, 4, 7 (or still images) with one VO line: "Someone who already walked your path." |
| 0:08-0:25 | Screen: interview (steps 1-4 sped up 2x), routes appear |
| 0:25-0:40 | Screen: pick the FDE path, intro draft, "Simulate the mentor's yes", booking |
| 0:40-0:50 | Screen: conclusions card, Join the community |
| 0:50-1:00 | Mentor outcome screen if built (else the community Home), then a title card with the repo link |
Record only the demo account; check no real names are visible (checklist in `docs/DEMO.md`).

## 6. Q&A prep (3:00)
1. **Who pays and why?** Three buyers. Organisations with alumni networks (universities, business schools,
   companies' alumni programmes): a service they give their members, and a network they cannot activate today.
   Public employment services (SEPE, regional services) and job portals: AI is making many jobs lose their sense,
   and these people need to reinvent themselves. Individuals: a one-off pack or a subscription paid out of pocket.
   No price is validated yet; Nova is the data partner (decisions log, 12 Dec). In the survey 81 of 200 would pay
   themselves (P18), but those who suffer most pay least (8 of 44): that is why organisations and public services
   are the main buyers and the individual plan is the complement.
2. **How is this different from LinkedIn or Boardy-style agents?** On LinkedIn you write cold and take the
   silence. Boardy-style agents connect within their own network; we find people who walked the path from
   real trajectories, including alumni not on the platform yet (`docs/IDEA.md`).
3. **Is the data real? Does the agent invent mentors?** The kit is synthetic (invented names, anonymised
   real trajectories); Nova profiles are real-derived and anonymised. Every ranking reason must cite a
   profile field; reasons that do not are dropped. We say that figures are hypotheses, not validation.
4. **Why would a mentor say yes?** The top reason a stranger replies is a shared place, school or path (81
   of 200, P25), and 200 of 200 offer to mentor in something (P22). The ask is 30 minutes, they can say no
   without reasons, are not saturated by caps, and (tonight's feature) see the outcome. Whether that is
   enough is not measured yet.
5. **What is real and what is mocked in the demo?** Real: Claude interview and ranking, pool of mentors,
   routes, intro draft, conclusions. Mocked in demo mode: the mentor's yes and the email send (nobody is
   contacted). The call itself was skipped for time; it works in the app via an embedded Jitsi room.
6. **How do you know it works? What is your metric?** Not proven yet: `docs/EVAL.md` has no results. The
   metric we will use is the share of chats that reach a second one, and our check is the team's hand order
   against the agent's mentor order on 20 seekers. One live run (12 Dec, n=1) closed the interview in 4 answers.
   Also on privacy: seekers hear only about yeses, we state who we are in the first mail and how to opt out.
