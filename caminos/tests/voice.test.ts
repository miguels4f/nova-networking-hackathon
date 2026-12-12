import { describe, expect, it } from "vitest";
import { voicePrompt } from "../src/claude";
import { emptyIntake, type SeekerFile } from "../src/interview";
import { agentConfig, dynamicVariables } from "../src/voice";

describe("voz natural (ElevenLabs Agents)", () => {
  it("the agent uses our interviewer prompt, in English, with Claude and the per-call variables", () => {
    const c = agentConfig().conversation_config.agent;
    expect(c.language).toBe("en");
    expect(c.prompt.llm).toMatch(/^claude-/);
    expect(c.prompt.prompt).toContain("{{contexto_previo}}");
    expect(c.prompt.prompt).not.toContain("done = true");
    expect(c.first_message).toBe("{{primer_mensaje}}");
    expect(voicePrompt()).toContain("Work personality");
  });

  it("a returning seeker is greeted with what they said last time", () => {
    const fresh: SeekerFile = { id: "abcdefgh", profile: emptyIntake(), sessions: [] };
    expect(dynamicVariables(fresh).contexto_previo).toMatch(/first conversation/);
    const back: SeekerFile = {
      id: "abcdefgh",
      profile: { ...emptyIntake(), currentRole: "gestora de banca", dislikes: "la presión comercial" },
      sessions: [{ id: "s1", startedAt: "2026-12-10T10:00:00Z", updatedAt: "2026-12-10T10:20:00Z", turns: [{ role: "agent", text: "Hola" }, { role: "seeker", text: "Hola" }], done: true, priorProfile: emptyIntake() }],
    };
    const v = dynamicVariables(back);
    expect(v.primer_mensaje).toContain("gestora de banca");
    expect(v.contexto_previo).toContain("2026-12-10");
  });
});
