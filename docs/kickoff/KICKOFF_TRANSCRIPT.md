# Kickoff transcript, Fri 11 Dec 2026

Phone recording of the opening talks, transcribed locally with faster-whisper large-v3. Machine
transcript: the audio is the source of truth. Speakers are inferred from the content (each talk
introduces the next). Lines are verbatim, with [mm:ss] from the start of each recording.

Misheard words to read through: NOAA, Mova, NOVA = Nova; NobodyGluter, Lenovo Recruiter = Nova
Recruiter; Romo = Ramon; Karomi, Karon = Karumi; Claude.consult, Platform.Claude.ai = the Claude
Console (platform.claude.com); LDP = MVP; BuilderSpace = BuilderBase; Cristia = Cristian.

## Key points
- Thesis (part 1, 08:15): AI made applications and outreach free, so trust and relationships are
  what remains. Referred candidates are about 13x more likely to be hired (07:20); 95% of the hires
  at Nova's clients do not come from published jobs (07:20). Figures as stated in the talk.
- Challenge (part 1, 08:38): connect the right person to the right person at the right time.
- Judging (part 1, 10:28): 50% MVP (quality, complexity, how well built, scalable), 25% business,
  25% pitch and demo. The PDF adds: real use of the data, good use of Claude, live demo, on time.
- Format (part 1, 11:04): submit Sun 15:30 on BuilderBase (code and deck), 5 slides, 5 minutes for
  presentation and demo plus 3 minutes of Q&A, a backup video.
- Prizes (part 1, 11:48): 1st 1,000 EUR in Amazon vouchers and lifetime Nova memberships; 2nd and
  3rd memberships; everyone gets a fast track to Nova if interested.
- Tips (part 1, 13:54): go niche and solve it well, not another social network; something working
  by Saturday evening; quote users and bring data on the real problem; say who pays and how it
  grows; test the product with other teams in the building, traction by Sunday scores better.
- Talks (part 1, 13:03): Sat, Karumi's co-founder and CTO; Cristian (Nova CPO) on everything Nova
  tried and failed in community building; Sun, Eduardo on how Shakers' engineers use Claude Code.
- Credits (part 2, 06:06): 100 in API credits through BuilderBase > Resources > Files; for the
  Claude Console, not claude.ai; redeem with your organization ID; one organization per person.
- Venue (part 2, 09:41): open until 23:00, again from 09:00. Do not share attendees' leads; tell the
  organisers if you do not want to appear in photos.
- Dataset (part 3, 00:20): synthetic, built from the summaries Nova makes of its members; segments
  include architects, freelancers, students, expats; both sides (employees and employers).
  Suggested uses: cluster analysis, and interviewing the personas with Claude (01:35).
- Nova Recruiter MCP (part 3, 02:39): a stand-in for the LinkedIn API that nobody can use; staging
  environment, Growth plan with the Stripe test card; profiles are real but anonymised (part 1, 10:08).

## Part 1. Opening and the challenge (Ramon, Nova), 15.4 min

Recording: WhatsApp audio sent 19:30:21; Audio: 15.4 min; language: en (p=0.99)

[00:00] Networking is broken and that actually AI is having a pretty bad impact on these certain aspects of networking.
[00:08] If you think about it, why would someone do networking or why, you know, do we, you know, or everybody says that their network is your net worth, right?
[00:17] And why is this relevant for all of us?
[00:20] In the end, if you do networking, it's because we all know that relationships are a way to get a better future, right?
[00:27] A way to get better jobs. We humans love to have friends and therefore by networking we meet people that we love to spend time with and so on.
[00:37] And there's a lot of data points out there that are making this a bit more challenging with the rise of AI.
[00:46] So, starting from the obvious.
[00:50] So, I mean, 2026, I believe we all probably agree the fact that it will be studied in the books of history, you know, it's the year where intelligence has been a problem, probably you're on Twitter, these two graphs have been on everybody's feeds, so the first is problems solved by year, and now, you know, the last are solving some of the world's more difficult problems like the Riemann hypothesis recently.
[01:19] and the other one is from Bridgewater Associates on estimator cyber attacks, which are also on the rise and was announced recently by the labs and some big corporates on how the latest models are very dangerous for cyber security in general.
[01:37] We protect ourselves, I was going to say 10 years, but maybe it's not 10 years, maybe it's 5 years, I don't know, a few years into the future and we, you know,
[01:45] and AGI or ASI or however you want to call it is clearly in our lives, we probably live in a world where
[01:53] knowledge is abundant, there's infinite content, we probably get up there whether our Instagram feed is
[01:59] truly AI or is it actually humans, anything will be able to be automated, right? So if you project
[02:06] yourselves in that future, what are the things that could still be valuable? My opinion
[02:13] So, my opinion on this is that there's three things that probably will still be valuable, I don't know for how long, but at least for the near future.
[02:21] First is judgment. If you're playing with AI, it's clear when someone has taste and knows about a subject, they are able to get so much more from the AI.
[02:30] Typically, AI is very good in those areas where you don't have judgment.
[02:33] If you are, let's say, you don't know about marketing, you ask Claude for marketing ideas, they are all crazy good.
[02:40] If you're a marketing expert, probably there are flaws and you can help the AI to get better outcomes.
[02:47] Second is agency. I think this is actually a bit more durable as a skill, as something viable.
[02:56] Agency is your capacity to make things happen.
[02:59] And for now, AI doesn't have agency or we haven't been able to give it agency.
[03:04] Probably at some point, through things like hardware for instance, through accountability,
[03:08] might be a point where you get it, but probably, you know, today's success is a lot about using the tokens correctly, right?
[03:16] Like, understanding where you should invest the tokens and what are the problems for solving them.
[03:20] And then, on the third level, I believe that even more durable in the world of AI is actually relationships.
[03:27] Because in the end, you know, the further you grow in your career, you understand that if you don't have access to the right people,
[03:33] there are certain things that you are simply not allowed to do.
[03:36] There's certain companies that probably none of us here in this room are allowed to build, even if we, you know, there's some obvious problems around the world that probably we don't have the connections and the relationships to be made, and probably to create those companies you have to live in San Francisco and, you know, get to work at Anthropic or one of these big companies, right?
[03:54] and, you know, that's clear in many areas of your life, and particularly your professional life,
[04:01] to do sales, to grow your career, to create companies, there's lots of things for which relationships are key,
[04:07] and relationships are very human, right?
[04:09] I always tell young students now at uni that early work in sales is one of those things that would continue being very human
[04:17] and not being as affected by AI probably in the near future.
[04:21] So that's why we believe that of everything AI may commoditize in the near future, probably the relationship is one of the latest.
[04:31] And that's why we chose it for the...
[04:59] So getting a bit deeper into the problem.
[05:03] this week I was talking with a senior engineer that was wanting to change jobs and he basically
[05:08] as we probably would all have done he built a bot he applied started applying to lots of jobs each
[05:13] job had a specific application and a CV right and to his astonishment because this guy is very
[05:19] talented he applied to 120 companies or only got five replies right this was used to be the average
[05:26] you know across LinkedIn a couple of years ago but for a senior engineer that is very good today
[05:31] AI typically should have gone much more than this and the reality is that we are living in this kind of arms race
[05:39] where both the candidates and the companies are using AI to build their jobs
[05:45] I posted this on LinkedIn also a few weeks or months ago, I don't remember
[05:50] This meme of Spiderman, where it's kind of a death spiral
[05:55] There's lots of people saying, yeah this year we got record number of applications
[05:59] I don't think that's no longer relevant because everybody's playing with AI, and therefore the net value probability is actually negative.
[06:08] Also this week I read this article that I just posted on Twitter, it's a very good article where they actually got to analyse this with more depth
[06:16] and they found out that applications for job posting are already at a 3x level, 40% of the text of the profiles of LinkedIn seem to be generated by AI
[06:28] and that actually makes profiles less relevant or less easy to predict the job performance of someone right and those that are in the way there and 75% of managers
[06:40] are saying that AI is making it harder to make good hires and probably most relevant is that the
[06:45] number of people that have found a job through an online job application right that has been
[06:50] had been on the rise for the last 15 years has actually gone down that means that people are not
[06:54] They are not finding jobs through LinkedIn, but they are finding jobs somehow else, so they may be attending an event or getting a referral, they are getting in through another door
[07:05] And probably that can inspire you for what you might be able to build during this weekend
[07:11] More data that I found is that NanoVPN has about 11% applications per minute, 45% year-on-year
[07:20] Referred candidates have about 13x more likelihood of being hired for a job, and our experience at NOVA as being the same headhunters is that now 95% of the candidates that get hired from our clients, they are not coming from the jobs we publish, so very few of them are, even if we have a job for them in the community and so on, it's no longer where people will find jobs.
[07:45] I love this tweet as well, call outreach is also dying a little bit, right, because now AI is able to do call outreach with hyper personalization, so it's becoming very difficult to tell if an email was sent to you actually by someone that, you know, really knew you and, you know, was relevant versus someone trying to sell to you and doing mass emailing on Google, right, so it's also making this networking thing a bit more complicated.
[08:15] So yeah, basically, the conclusion is that AI made applications free, AI made outreach for free, so the trust and the relationships is probably what remains and, you know, there's certainly need for tools to make the relationship building more relevant.
[08:33] So, what would be the challenge today? And you get more details, but just an overview.
[08:38] basically, you know, build a product with some kind of AI or not, but most likely with some kind of AI
[08:44] and if you set it, you're going to use AI to build it right, otherwise you won't have the time
[08:49] so that the right person can be, you know, connected to the right person at the right time
[08:53] a little bit in line with what we say is our, you know, our mode 12 NOVA
[08:57] so what we're going to analyze is not only the quality of the MVP, the product
[09:03] but it's also we are there's no quantitative metric to the quality of
[09:10] of that product right so we are also going to assess the quality of the
[09:14] business you could regenerate around that MVP and how would you present it
[09:26] so you're going to get 100 credits and Eduardo is going to tell you more on the API of Claude to build a product
[09:34] You're going to get a dataset from us, a synthetic dataset we built, basically we do the service we do to the NOVA's, we anonymize it, we play a bit around with it, but you're going to get real feedback of what we get told at NOVA, what are the problems with people doing networking and trading with new people.
[09:57] You're going to get also access to one of our tools, basically the Lenovo Recruiter that has an MCP for you to then search across millions of profiles
[10:08] We have, for the sake of the hackathon, anonymized those profiles, you're not going to get the real names
[10:14] But the rest of the profiles are real, right, like real experiences, real backgrounds, everything you get from the real tool
[10:21] and we just anonymized it in case someone wouldn't do a good use of it.
[10:28] How we'll judge, so 50% is going to be an assessment of the quality of it, the LDP, the complexity, how well it was built, how scalable it is.
[10:39] 25% is how good is the business idea or what's our impression if we could make a business out of it.
[10:45] As you'll see from the dataset, it's harder than it seems to build resources around communities and networking, like it's not easy.
[10:53] And last but not least, as I said, the remaining 25% will be on the quality of your pitch of the presentation, both how tech looks, but also how you do a demo and how you explain it.
[11:04] You have a meal Sunday at 3.30. At 3.30 we'll ask you to submit through BuilderSpace your code and the recommend.
[11:19] You're gonna have five slides. It's only five minutes to do both presentation and demo so we don't want you to lose too much time building the slides.
[11:26] trying to generate a video as a backup because, as you know, sometimes demos fail at the, unless you use Karomi, right, demos fail at the worst time, and there you have three minutes of Q&A, right, so it's going to be eight minutes per team, so you're going to spend about two hours to run the whole thing.
[11:48] What's at stake? The most important part.
[11:51] So the winner team is going to get a thousand euro in Amazon vouchers, which is almost cash, right, with the Christmas coming.
[11:57] And the entire team will get lifetime memberships to no one.
[12:01] The second team will get 500 euro in yearly memberships, and the third team will get annual memberships to the community.
[12:11] The annual membership is something like 200 euro per year, and the lifetime is something like 500 euro per month.
[12:19] and everybody regardless of you know whether you are a winner or not if you're not a winner we'll
[12:27] give you a fast track if you are interested in it. In terms of the schedule, now Eduardo will tell
[12:36] you more about how to get your credits on Claude, then Cristia will explain the challenge in a bit
[12:41] more depth, we'll walk you through a little bit of the data set, the MCP to the recruiter and
[12:47] We'll later today bring pizzas for dinner, I think there was a couple of people, someone who wants a large fish and so on, there's always going to be options for you, there's one vegetarian, one of our burgers, but we asked for one veggie burger, so it should be a problem then.
[13:03] Tomorrow, we're going to have a couple of talks. First, in the morning, probably Tony, or most likely Tony, the co-founder and CTO of Karon, is going to come to give a speech and tell you about their company and their business. They are literally killing it.
[13:21] Javi is going to be an engineer from his team. He's going to be one of the judges.
[13:25] And then Cristian, our CPO, please take a new, raise your hand, CPO at NOVA, will also give a session on everything we have tried and failed doing in the community building and product at NOVA.
[13:41] And then tomorrow, tomorrow Eduardo will show you how the engineering team of Shakers, which is one of Spain's fastest growing scale-ups, is working with Claude and building Claude Code.
[13:54] Some final tips from my side. You know, you only have not even 48 hours, so I'd rather, if I were you, I'd rather go on a niche problem and solve it well than try to build yet another one.
[14:09] I mean, from experience, it is very hard to build another social network, so I'd try to go niche.
[14:16] I'd rather have something working by Saturday evening, because if nothing works by Saturday evening, it's hard that on Sunday you fix everything.
[14:25] You know, try to, I should pitch, quote users, bring data on what's the real problem, like, you also have to convince them straight from a business and pitch perspective, so just don't be on a solution that nobody wants to use.
[14:40] Try to answer who pays and what's the business model and how you expect to grow it. It doesn't have to be a VC-backed company, it could be perfectly a good lifestyle business that you run on the side and makes good money.
[14:50] and then, you know, maybe there's an opportunity for you to use the product in the building, right?
[14:56] Like, we're going to all be here for the entire weekend, so maybe your product can be tested by other teams,
[15:01] you know, be creative about how you get, also, maybe you can get traction by Sunday.
[15:06] Like, if a team has traction by Sunday, then probably that team has got to get a better score
[15:11] and these other business side of things.
[15:13] So, that's it. Thanks a lot for your attention and welcome to the hackathon.

## Part 2. Claude Community, rules and API credits (Eduardo, Claude Community Madrid), 10.4 min

Recording: WhatsApp audio sent 19:30:19; Audio: 10.4 min; language: en (p=0.86)

[00:00] Hello everyone and welcome to the second hackathon here at NOAA. Thank you Romo for the introduction and thank you NOAA for hosting us today.
[00:07] My name is Eduardo, hello to all of you. I am part of the Claude Club community here at Madrid.
[00:14] Today is my privilege to have you all here. I think it's amazing to see so many faces, so many people that join together in order to learn, to share and to grow as AI builders.
[00:26] This is something that we have been trying to promote from the Claude community for the past three months.
[00:30] I'm pretty excited. This is actually my first full-time hackathon with the community.
[00:34] So, sorry for any mistakes before they happen.
[00:37] And I'm happy to help you with anything Claude or hackathon related.
[00:42] I just wanted to give you like a quick walk to what do we do at the community here.
[00:48] Just in case that somebody or some of you don't know us.
[00:51] Basically, this is a community that is run by users and core builders.
[00:54] We are not paid, it is a voluntary base. It's a group of eight amazing people that we work in different topics.
[01:03] For example, my specialization is HR tech because, as Ramon has said, this is a huge problem, this is a huge area of work.
[01:12] We are actually like, really running many events in this amazing area, but there are many others.
[01:19] So if you're interested in public government, or if you're interested in life science, or if you're
[01:23] If you are interested in startups or if you are interested in education, there is many different groups, and basically we run events that are not keynotes, we have plenty of events just to talk, or to have beers, or both
[01:38] But basically we try to prefer events where we do things, because we think, and Anthropic believes that learning is actually achieved by doing, by experiencing, and that's what we are trying to promote
[01:50] If you join our events expect to do things and expect things to happen and because we are working on AI this doesn't mean that we are only focusing on people who actually knows how to work with AI, actually quite the opposite.
[02:03] We love to bring people to our events that is completely on the opposite side of AI that have never touched anything related to code and just to solve what they can achieve if they use this kind of product.
[02:14] So, be free, feel welcome to the event, whether it is related to your interest or not, just feel like you want to learn and to do what the people get, just feel welcome.
[02:25] Of course, this is something that Anthropic is behind us, we are really really grateful for them to provide not only the credit, but to provide us with the support to run this event.
[02:36] We don't provide direct access to the company, so if somebody is asking me, hey, can I apply to be an engineer at Anthropic, maybe this is not the right channel, but if you have doubts about the products, if you want to be on some kind of testing list, or if you want to have a better connection with them, in that kind of sense, we are happy to assist you to go there.
[02:58] So, we basically have like a few rules, but this is just common sense. Basically, we welcome everybody, and we try to be respectful with everybody, so please be polite with the people that are in your teams, try to make friends, try to make lifelong, lasting connections, and just be mindful that others might share or not share your views, just try to be like a normal human, to establish that you like to be treated yourself.
[03:23] If you work in a product or in a company, just try to share your ideas. This is not a place for promotion, it's a place to learn, basically.
[03:31] And we don't share attendees' leads. If you want to connect with somebody, ask. It works amazing.
[03:37] We are here to learn how to make it do networking. Maybe we can also learn how humans work with themselves.
[03:44] So, just ask and share the information with people. In case that you don't want to appear in pictures or you don't want to appear in social media, please let us know in advance so we can just remove it and stop making pictures with you and respect your decisions.
[03:57] And credits, we are going to provide you with some credits for the API. Use them for the hackathon. If you have some left, use them for whatever thing you want to do, but don't try to hack the system or make something shabby.
[04:10] Probably Anthropic is going to let me know, I'm going to have a not-so-pleasant conversation with you guys, so let's try to keep it simple.
[04:17] In case that you want to have more information, you can join several different software groups.
[04:23] So for example, that's the WhatsApp link for the HR Tech Group, but there are other WhatsApp groups in case you are interested, you can join the community,
[04:30] or you can just follow us on LinkedIn, we have more than 3,000 people already following the community news page,
[04:36] or even like the one where we tell and maybe make an announcement about the data.
[04:42] Just to make, like to use another, we are like in like 800 people already, there was a group,
[04:47] 2,000 people who submitted, so it's a good way to be, if you want to be like connected to the community,
[04:52] like the cloud community instance.
[04:56] Just to give you like a few like kind of events, you can see that we have events on building for salespeople,
[05:03] for building for education, for building for HR, for building for bibliography, like we have many many different things
[05:10] and there are many many different things coming. So in the next three months from here to February
[05:15] I think there are probably like seven, eight different events, so stay tuned.
[05:21] Yeah literally there's a few unexpected pictures, don't worry there will be like in the next slides
[05:28] I make, so just make sure that you smile and look amazing and look like you're having fun.
[05:32] And just for some of you that are not from Madrid, actually Claude is from the Claude community in Madrid because this is a local branch, but we already have branches in Barcelona, in Valencia, and there are already branches being opened in Seville, Malaga, Bilbao, and Sao Paulo.
[05:50] So in case that you are from one of these cities or work in one of these cities or are in one of these cities at the moment of one of these events, let me know if you want to be connected to the people running these kind of events or if you want to be part of the community, feel free to do it. This is a volunteer base.
[06:06] So for the credits, this is for giving you the proper information, the credits are available in BuilderBase.
[06:15] BuilderBase is the application that you go to email to do the checking.
[06:19] If you haven't done the checking because you have arrived late, please go with Christian afterwards and do the checking.
[06:26] In that website, you will see that there is a link.
[06:29] There is a site that says resources, and then resources files, and there is a file with the link to your credits, okay?
[06:38] In case that you have any problems doing this kind of getting the credits, just let me know, and I will assist each of you individually.
[06:49] There is one caveat. The credits are for the API, so they are not for Claude.ai, they are for Platform.Claude.ai.
[06:58] AI, just to make sure that everyone knows the difference. In case that you don't, don't worry,
[07:02] come to me and I will help you, okay? And if you are not registered in the API, register. And at
[07:09] the moment of your registration, you will have an organization ID. That's the ID that you need to
[07:15] redeem the credit. So it's really simple. Go to platform.claude.ai, create an account if you don't
[07:21] have one, get your organization ID, and you will be able to redeem the credit for those IDs, okay?
[07:28] There is a really easy simple trick. Hey, what if I create two organizations with two different emails. Maybe I can get 200 credits instead of 100 credits.
[07:38] You know, Anthropic is really good at technology. So they are like American people, they are like super friends, super nice, but they don't like to be cheated on.
[07:48] So it's not the first time, not the second, not the third that we got an email.
[07:53] I'm pretty sure that this person is actually creating this couple of accounts, so can you make sure that you don't, then you get the email, then we try to search who is doing what, if you need more credits for the weekend, let me know, and I will provide you, I prefer to ask Anthropic for 300 more credit-like links than trying to, this is not the university, trying to get you, you know, and if we have a few credits left after the weekend, Ramon will just make like a,
[08:23] We can add them to the prices.
[08:25] Yeah, we can add them to the prices.
[08:27] More money.
[08:29] So the key part is not to build a race.
[08:31] Resources, files, and you will find the link.
[08:33] If you are not registered in the platform, go to Claude.ai, get registered, get your organization ID, and you will get it.
[08:42] It's actually not Claude.ai, it's Claude.consult.
[08:45] Claude.consult, yeah.
[08:47] It's not for the subs, it's for the API.
[08:49] Basically, this is all for me. This is built for the community, by the community, by the community, for the community, meaning that in case that you want to join us, to organize events, in case that you want to meet any of the events, or if you work in a place and you say, hey, my, like Ramon did with Nova, I can host an event or I want to be a sponsor of an event, let us know. We are very happy to have a chat.
[09:19] and have a conversation with our ambassadors and we will be happy to welcome you to the family.
[09:26] So, we thank you and thank you.
[09:35] Thank you all, thank you.
[09:41] Just a service, I forgot to tell you a little bit more about some house rules in terms of the venue where we are.
[09:50] So basically, we're going to be able to work here up until 11 p.m., and then we're going to open up again at 9 a.m.
[10:00] The reason for that is that there's going to be someone coming to clean in between.
[10:04] So yeah, typically you should all, then if you want to keep working, by all means, but try to organize yourselves to maybe work online or however you prefer.
[10:13] This is our office space, so try to treat it as if it was your house, so if you are at your house you don't throw things away, try to keep things clean.

## Part 3. The dataset and Nova Recruiter MCP (Cristian, Nova), 4.5 min

Recording: WhatsApp audio sent 19:30:17; Audio: 4.5 min; language: en (p=0.98)

[00:00] Too much time? So I'll talk about the challenge that we are having today, probably, program tools, build tools that connect people, especially if we can connect them by profession.
[00:13] I wanted to give you just the tip that we have shared with you to also have it in the database, a database.
[00:20] As Ramon also mentioned, it's a database that we have created based on the summaries that we do at Mova.
[00:28] Okay, so it's not the same information, but Claude's kind of replicated because we didn't want to provide personal data about our members and so on.
[00:37] But there you have the problems that our NOVA members have.
[00:41] It's interesting because you're going to be able to see their things, as Ramón said, about different segments.
[00:48] Issues that have architects, issues that freelancers have, issues that have students.
[00:54] I think also about expats moving to different cities and not knowing anyone, you know, you have also both sides of the business, you have, you can think about projects that you probably have as employees, but you're also going to be able to see, like, situations, where are the employers, where are having some issues with connecting people, okay, so very interesting for you to see, it's a database of 200 people, you can, if you use, if you use, if you use, if you use, if you use, if you use,
[01:24] you can read it all, but you can also check with Claude like some cluster analysis, you can talk about like interesting topics with Claude about that
[01:35] and you can also something that you can do that can be interesting is that you can use those profiles in order to make them questions and kind of like interview those people, those beautiful people, okay?
[01:49] Yeah, the resource will be available in the platform, if you go to the resources there is this file, there are some tables in these files, you have a submission like the survey responses, you also have information about the companies where they work and you also have the connections between themselves, just in case that you want to build something that connects.
[02:19] As Ramon was mentioning, we really aim for having creativity within the different solutions, so it looks like we go to them all the time and try to think out of the box.
[02:34] As I promised, I'm really like super fast.
[02:39] There is one resource that we suggest you to use, which is Nova Recruiter.
[02:46] NobodyGluter, you can think about it as accessing to the LinkedIn API, okay, if you try to do something that connects people with LinkedIn or something like that, you're going to realize that it's impossible, that the LinkedIn API is not available for you to use, so a proxy could be using NobodyGluter's MCP, okay?
[03:06] You are actually going to be working on a test environment
[03:14] It's going to be something like this, but you can imagine it as a proxy to use in negative solutions
[03:22] In order for you to use the MCP, which is something that you will need, you are going to need to subscribe to the growth plan
[03:30] I recommend you to do it in a free way. Also, this resource will be available in libraries, but just for you to know, the password, the card number is like 42424242, you have to include an expression that is in the feature, and then whatever you see, it will work, okay?
[03:49] If you work in tech, you're probably happy with this. Think about different ideas, you can go to different segments, as we were recommending.
[03:58] Aging Connecting, different ways of finding jobs, what's happening with mentoring, what's the need for mentors and so on
[04:06] Networking within companies, there are many different ideas that you will be able to think about
[04:20] So guys, time to build!
[04:23] The next step will be hanging out
