// Screen switch. Signed out: the entry screen. Signed in: the screen of the current path (router.ts).
// One screen at a time: routes, mentors, the draft, the guide and the call are not stacked in the chat.
import { Fragment, useEffect, useRef } from "react";
import { api } from "./api";
import { NavContext, screenToPath, useRouter, type Screen } from "./router";
import { useSession } from "./session";
import { EntryScreen } from "./screens/entry/EntryScreen";
import { InterviewScreen } from "./screens/interview/InterviewScreen";
import { ProfileScreen } from "./screens/interview/ProfileScreen";
import { RoutesScreen } from "./screens/routes/RoutesScreen";
import { MentorsScreen } from "./screens/routes/MentorsScreen";
import { DraftScreen } from "./screens/routes/DraftScreen";
import { AskScreen } from "./screens/routes/AskScreen";
import { CallScreen } from "./screens/call/CallScreen";
import { PrepScreen } from "./screens/call/PrepScreen";
import { FeedbackScreen } from "./screens/call/FeedbackScreen";
import { LiveCallScreen } from "./screens/call/LiveCallScreen";

function screenView(s: Screen) {
  switch (s.name) {
    case "interview": return <InterviewScreen />;
    case "profile": return <ProfileScreen />;
    case "routes": return <RoutesScreen />;
    case "mentors": return <MentorsScreen route={s.route} />;
    case "draft": return <DraftScreen route={s.route} mentorId={s.mentorId} />;
    case "ask": return <AskScreen question={s.question} />;
    case "call": return <CallScreen requestId={s.requestId} />;
    case "prep": return <PrepScreen requestId={s.requestId} />;
    case "feedback": return <FeedbackScreen requestId={s.requestId} />;
    case "live": return <LiveCallScreen requestId={s.requestId} />;
  }
}

export function App() {
  const { auth, setMeetings } = useSession();
  const router = useRouter();

  // Once per page load, after sign-in: load the calls; a seeker who opens the interview (/entrevista) with a booked
  // call that has no feedback yet lands on that call (S1), the soonest first. The calls also feed the interview's call button.
  const landed = useRef(false);
  useEffect(() => {
    if (!auth || landed.current) return;
    landed.current = true;
    api.meetings().then(({ meetings }) => {
      setMeetings(meetings);
      if (location.pathname !== screenToPath({ name: "interview" })) return;
      const next = meetings.filter((m) => m.call && !m.call.feedbackGiven).sort((a, b) => a.call!.when.localeCompare(b.call!.when))[0]
        ?? meetings.find((m) => !m.call && m.slots.length > 0); // a mentor offered times: the seeker approves one on S1
      if (next) router.replace({ name: "call", requestId: next.requestId });
    }).catch(() => setMeetings([])); // the app works without calls
  }, [auth]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!auth) return <EntryScreen />;
  // The key remounts a screen when only its path changes (another route, another call), so no state leaks across.
  return <NavContext.Provider value={router}><Fragment key={screenToPath(router.screen)}>{screenView(router.screen)}</Fragment></NavContext.Provider>;
}
