# Organisers' talk to all teams: connecting people (Sat 12 Dec, 19:53)

An 11-minute talk to every team on building products that connect people. Machine transcript below
(faster-whisper large-v3, run locally; names and jargon may be misheard, the audio is the source of
truth). The audio is a WhatsApp recording kept outside the repo.

## What it means for Routes

| Point in the talk | Routes today | What we do |
|---|---|---|
| Nobody replies: plan reminders (how many, what they say, which channel) | One intro email | One reminder to a mentor who has not answered after 48 h, with different text and the same links; never a third. Other channels (LinkedIn, phone) are next steps |
| No-shows: remind before the meeting, make cancelling easy, confirm the day before, track who does not show, speak with empathy | One schedule email to each side | A reminder 24 h before the call to both, with a one-click cancel; a cancel tells the other side kindly. No-show tracking (and not introducing a no-show again) is a next step |
| Win-win: frame it as mentorship | The ask was "could you spare 30 minutes" | The ask now says the mentor would be helping someone start the path they walked |
| Never send rejection after rejection | The seeker never sees a decline (docs/DECISIONS.md, 12 Dec 18:00) | Already done: a pitch point |
| Do not flood the popular person | Per-mentor cap in the pool; seeker cap of 10 meetings in 14 days | Already done: a pitch point |
| People's data goes stale fast | Mentors confirm their data once | Every 4 months a mentor who signed up is asked to update their profile or confirm it has not changed; asked again every month until they answer |
| Liquidity: be useful with one user | The routes (real career paths) work without any mentor | Already done: a pitch point |
| Underserved segments (HR, blue-collar) | Students and career changers | A line in the market slide |
| Cold outreach is dead: relevance over customisation | The intro cites the path the two share | Already done: our core |
| Close the loop: feedback after the meeting | Feedback chat and conclusions after the call | Already done; the ranking learning from it is a next step (docs/IDEA.md) |

## Second review (13 Dec): every request of the talk against the product

| Request in the talk | Status | Where |
|---|---|---|
| Reminders when nobody replies | Done: one reminder 48-72 h after an unanswered intro, 09:00-20:00 Madrid, only after a real intro | `pool/src/reminders.ts`, `caminos/src/reminders.ts` |
| Remind before the meeting | Done: "Coming up" email 24 h before a call booked at least 36 h ahead, plus an in-app notification | same; `journeyView` notifications |
| Easy cancel | Done: one-click cancel per side; the other side gets a kind notice | `/mentor/x/<token>`, `meetingCancelledEmail` |
| Double opt-in the day before | Done: "I'll be there" in the 24 h reminder; the seeker sees "<name> confirmed" in the app | `/mentor/y/<token>` |
| Track no-shows, do not introduce the same person again | Done: "Did <name> join?" in the app after the call; a mentor reported absent is left out of matching for 30 days | `POST /api/no-show`, pool mentor export |
| Empathy after a bad experience | Done: the cancel notice ("it isn't about you") | `caminos/src/mailText.ts` |
| Win-win: frame it as mentorship | Done: "help someone start the path you walked" | `caminos/src/intro.ts` |
| No rejection after rejection | Done: the seeker never sees a decline, a waiting request or a count | `journeyView`, decisions 12 Dec 18:00 |
| Do not flood the popular person | Done: per-mentor cap; seeker cap of 10 meetings in 14 days | `pool/src/requests.ts`, `mentors.ts` |
| Data goes stale | Done: profile refresh every 4 months, re-asked monthly | `refreshEmail`, `/mentor/<token>/profile`, `/fresh` |
| Useful with one user (liquidity) | Done: the routes work without any mentor | pitch |
| Underserved segments | Pitch only (students and career changers today) | `docs/PITCH.md` |
| Relevance over customisation | Done: the intro cites the path the two share | `caminos/src/intro.ts` |
| Close the loop with feedback | Done: feedback after the call; no-show answers feed matching | journey, `POST /api/no-show` |
| Other channels for reminders (LinkedIn, phone) | Next step | |

Notifications inside the app (Pablo, 13 Dec): the app's Notifications sheet (the bell) shows the seeker's accepted, booked, coming up, confirmed and cancelled chats and the no-show question; never a waiting or declined request.

## Transcript

[00:00] When you're thinking about, okay, I'm going to build a product that is going to send a message to someone, something like that, please take into consideration that no one replies to messages, okay?
[00:11] So whenever you do those kinds of things, you have to always make sure that you're going to have some kind of strategy for these issues, okay?
[00:21] What are you supposed to do?
[00:24] You're going to need to build a reminder, okay?
[00:27] Okay, when building reminders you have to take two things into consideration, the first one is going to be how many number of reminders are going to have and what's going to be the content that those reminders are going to have, but also think a lot about the channels, okay, because if you are sending emails to someone and he didn't reply the second email, it's quite likely that the third one, that person is going to reply the second email.
[00:57] But also take into consideration that there might be different channels where that person is going to be also available that you probably have the advantage of.
[01:06] So for example, you are connecting people on LinkedIn, they didn't reply, so probably you have the possibility to send them an email.
[01:14] That's usually a strategy that always works. So very important, reminders are super key.
[01:21] Then, when connecting people, there's going to be issues with no-shows, okay?
[01:29] You can see this as a personal thing because you guys are thinking about products related to events.
[01:37] For example, you're going to have a lot of no-shows in events, but also whenever you're connecting with someone on a digital call or in a call, whatever,
[01:46] There are going to be no situations where you are connecting someone who has some expectation about what is going to happen
[01:54] and is going to suffer that very bad experience whenever the other person that you are connecting with
[01:59] they don't reply or they don't appear to the place where they are supposed to appear
[02:04] In this case, very important, again, reminders
[02:09] So if you are having a meeting with two people, make sure that you remind them a few times that that's going to happen, then you have to make sure that they have the possibility to cancel, it's like an easy journey to cancel.
[02:24] Also, if you can do like a double opt-in strategy where the day before they have to say, okay, I'm going to appear, I'm going to go to that place, that's going to also work.
[02:37] Very important, you have to track if you have one person who's not showing up, make sure that the next week you're not introducing someone to that same person because probably it's going to have the same experience again, okay?
[02:52] So having that kind of reputation within your product is going to be important, okay? So you need people having good behaviors in order to promote within your product.
[03:03] Also very important, whenever you're having someone who has a bad experience because of these kind of issues, you have to make sure that you have that communication with empathy, where that person knows that you did your best in order to create that connection or that good experience.
[03:22] It is something that we've been commenting with some of you. Whenever we create a connection, we're looking for win-win situations.
[03:32] So, the fact that you are connected with someone or you want to connect with someone, that doesn't mean that that person wants to connect with you.
[03:41] That's very important. There are some ways in which you can manage those kind of situations.
[03:49] For example, the way you communicate, that communication needs to be played. You can also frame it in a way that works for other places.
[04:01] and the example that I put above.
[04:04] For example, some of you were thinking about
[04:08] connecting junior people with more experienced professionals.
[04:13] Okay, so then you can frame it like a mentorship situation
[04:17] where that person is also going to have the satisfaction
[04:20] of mentoring someone, you know?
[04:22] Even in that situation when the benefit
[04:25] of the senior person is not that evident,
[04:29] you also need to think as a way of making a win-win situation, okay?
[04:35] Very important, if you are building something
[04:39] where a person is going to receive like a lot of rejections,
[04:43] okay, because we're gonna have an agent
[04:45] that connect that person with other people,
[04:47] make sure that that person is not receiving a notification
[04:50] of, okay, someone rejected you, someone rejected you,
[04:52] someone rejected you, okay?
[04:54] Because that one will still have that kind of experience.
[04:57] Also, something that could be like free people in your product is that you have a user who everyone wants to connect with
[05:07] You know, like you manage Elon Musk in your platform, people want to connect with entrepreneurs, so everyone sends a request to Elon Musk
[05:16] So make sure that you have those kind of dynamics where you are not creating that behavior of floating someone with requests
[05:25] Okay, what else? So, this is also important. When we are dealing with people's data, this information gets outdated like very frequently, like very often.
[05:40] So, for example, the fact that nine months ago I was looking for a job, that doesn't mean that right now I'm looking for a job.
[05:50] So take that into consideration because you need to find ways to manage this
[05:56] Like having reminders for the person like, I just did that, that, that, that, that
[06:02] Or you need to find ways in which you tell me, okay, this guy was looking for a job six months ago
[06:10] That's something you need to take also into consideration, it gets outdated like super, super easy
[06:17] Ok, this is I think a problem for many of you. When connecting people, it's very frequent that the main problem that you have is liquidity.
[06:29] So if you want to connect people among themselves, you need people from both sides of the marketplace.
[06:37] so look always to find ways in which even having only one user the product makes a lot of sense
[06:48] so for example, some of you work with an agent that connects you with positions and so on
[06:56] make sure that you don't meet a lot of people here and a lot of recruiters in order to make this useful
[07:03] Make sure that even with only one user, you find the ways to have a good experience for that person.
[07:10] For example, the ones making the letters up, I don't know who of you were building that.
[07:19] You need to make sure that even when there is someone who is not available out there, you find the ways to find that person.
[07:25] Because the whole start in this kind of social dynamics is super, super, super difficult.
[07:31] Not every segment has the same opportunities as today, okay?
[07:44] If you think about this kind of dynamics of networking, there are some segments of the professional market that are a lot more served than others.
[07:55] For example, developers. There are plenty of events for developers, plenty of opportunities to connect.
[08:04] I'm not saying that you don't have opportunities to keep doing things for them, but I just want you to think also about segments where they don't have so many options, like for example, HR people, HR people don't have so many communities where they can connect with others
[08:25] For example, blue-collar, when all of you, or almost all of you, were thinking about white-collar problems, in my case, for example, when I think about this kind of network and so on, I also think about white-collar, but it's like the majority of the population who is having blue-collar experiences, okay?
[08:47] So try to think also of segments where probably they are not so much shared as others.
[08:52] We were talking, Ramon was talking the other day, about the fact that cold outreach is kind of like dead because so many people are sending messages to everyone.
[09:12] In the last years, we've been talking a lot about customization, like how can we make messages super custom.
[09:24] and now every message that you receive from a random people tells you about your publications on LinkedIn and the things that you included in your LinkedIn experience and so on, that's not the key, that's not what you need to do.
[09:41] What is very important is attention and relevancy.
[09:46] Okay, so it's okay if you send a message to 10 people, but they are looking for exactly what you need to offer them. Okay? So whenever you have relevancy in your communications, you're totally fine. No one gets bothered if you offer them a job that is perfect for them. Okay?
[10:08] So, don't think too much about, oh, I'm being annoying, sending too many communications, and so on, or I'm going to become very customized so they don't get bothered.
[10:18] Think much more about how can we find the relevant message for the specific person who needs to receive this message.
[10:26] Because in those occasions, even when you're sending lots of communications, you're fine.
[10:36] Closing the loop. This is also very important.
[10:38] It's not, the task is not done until you create a connection, okay?
[10:47] Make sure that whenever you create a connection, you also make sure that after the connection, you get the feedback.
[10:54] Because that's going to allow you to keep connecting them better in the future, but also to gain the trust,
[11:02] to get the trust of, okay, this is the kind of person where I can keep connecting to other people, okay?
[11:12] That was everything, guys.
[11:14] I hope this was useful for you.
