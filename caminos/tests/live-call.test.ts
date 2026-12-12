// The live call inside Routes (decision 672): its path and the Jitsi room taken from the server's link.
import { describe, expect, it } from "vitest";
import { pathToScreen, screenToPath } from "../web-app/src/router";
import { roomFromLink } from "../web-app/src/screens/call/jitsi";

describe("live call screen", () => {
  it("has its own path under the call", () => {
    expect(pathToScreen("/charla/r_1/llamada")).toEqual({ name: "live", requestId: "r_1" });
    expect(screenToPath({ name: "live", requestId: "r_1" })).toBe("/charla/r_1/llamada");
    expect(pathToScreen("/charla/r_1")).toEqual({ name: "call", requestId: "r_1" });
  });

  it("takes the room only from a meet.jit.si link", () => {
    expect(roomFromLink("https://meet.jit.si/Routes-b9f4b6483e155ba0")).toBe("Routes-b9f4b6483e155ba0");
    expect(roomFromLink("https://evil.example/Routes-abc")).toBeNull();
    expect(roomFromLink("https://meet.jit.si/a/b")).toBeNull();
    expect(roomFromLink("not a url")).toBeNull();
  });
});
