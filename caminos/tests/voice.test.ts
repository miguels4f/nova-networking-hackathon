import { afterEach, describe, expect, it, vi } from "vitest";
import { voicePrompt } from "../src/claude";
import { emptyIntake, type SeekerFile } from "../src/interview";
import { agentConfig, dynamicVariables, LIVE_EDIT, LIVE_MAX_SECONDS, liveEdit, liveToken } from "../src/voice";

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

describe("live words in a voice call (ElevenLabs realtime transcription)", () => {
  const KEY = "xi-test-secret-key";
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete process.env.ELEVENLABS_API_KEY;
    delete process.env.ELEVENLABS_LIVE_TEXT;
    delete process.env.ELEVENLABS_LIVE_EDIT;
  });

  it("the live words are cleaned of stumbles, in the person's own words and language; ELEVENLABS_LIVE_EDIT=off drops that", () => {
    expect(liveEdit()).toBe(LIVE_EDIT);
    expect(LIVE_EDIT).toMatch(/filler/);
    expect(LIVE_EDIT).toMatch(/same language/);
    expect(LIVE_EDIT.length).toBeLessThanOrEqual(2000); // ElevenLabs' limit for the instruction
    process.env.ELEVENLABS_LIVE_EDIT = "off";
    expect(liveEdit()).toBe("");
  });

  it("asks ElevenLabs for a one-use realtime transcription token, with the key in the header and a session limit", async () => {
    process.env.ELEVENLABS_API_KEY = KEY;
    const real = vi.fn(async () => Response.json({ token: "sutkn_abc" }));
    vi.stubGlobal("fetch", real);
    expect(await liveToken()).toBe("sutkn_abc");
    const [url, init] = real.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://api.elevenlabs.io/v1/single-use-token/realtime_scribe?max_session_duration_seconds=${LIVE_MAX_SECONDS}`);
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["xi-api-key"]).toBe(KEY);
  });

  it("without a key, or with ELEVENLABS_LIVE_TEXT=off, there is no token and ElevenLabs is not called", async () => {
    const real = vi.fn(async () => Response.json({ token: "sutkn_abc" }));
    vi.stubGlobal("fetch", real);
    expect(await liveToken()).toBeNull();
    process.env.ELEVENLABS_API_KEY = KEY;
    process.env.ELEVENLABS_LIVE_TEXT = "off";
    expect(await liveToken()).toBeNull();
    expect(real).not.toHaveBeenCalled();
  });

  it("an ElevenLabs failure gives null, never an error: the call must start anyway, and the key stays out of the log", async () => {
    process.env.ELEVENLABS_API_KEY = KEY;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail: { status: "quota_exceeded" } }), { status: 401 })));
    expect(await liveToken()).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network down"); }));
    expect(await liveToken()).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ nothing: true })));
    expect(await liveToken()).toBeNull();
    expect(JSON.stringify(log.mock.calls)).not.toContain(KEY);
  });
});
