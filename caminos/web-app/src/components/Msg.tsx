// One chat bubble: the agent (gold "R" avatar) or the seeker (blue, right). `typing` greys it out.
import { useEffect, useRef } from "react";

export function Msg({ role, typing, children }: { role: "agent" | "seeker"; typing?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: "nearest" }); }, [children]);
  return <div ref={ref} className={`msg ${role}${typing ? " typing" : ""}`}>{children}</div>;
}
