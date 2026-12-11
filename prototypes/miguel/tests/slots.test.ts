import { describe, expect, it } from "vitest";
import { callsInMonth, findSlot } from "@/lib/slots";

// Mon 14 Dec 2026, 09:00 local time (tests run with TZ=Europe/Madrid).
const monday = new Date(2026, 11, 14, 9, 0);
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m);

describe("findSlot", () => {
  it("books the first overlap of guide and seeker windows", () => {
    const slot = findSlot({
      guideWindows: [{ day: 0, start: "15:00", end: "17:00" }],
      seekerWindows: [{ day: 0, start: "15:30", end: "16:30" }],
      booked: [],
      capPerMonth: 2,
      from: monday,
    });
    expect(slot).toEqual(at(14, 15, 30));
  });

  it("never books outside the guide's windows", () => {
    const slot = findSlot({
      guideWindows: [{ day: 2, start: "19:00", end: "21:00" }],
      seekerWindows: [{ day: 0, start: "19:00", end: "21:00" }],
      booked: [],
      capPerMonth: 2,
      from: monday,
    });
    expect(slot).toBeNull();
  });

  it("needs the whole 20 minutes inside the overlap", () => {
    const slot = findSlot({
      guideWindows: [{ day: 0, start: "15:00", end: "15:15" }],
      seekerWindows: [{ day: 0, start: "15:00", end: "17:00" }],
      booked: [],
      capPerMonth: 2,
      from: monday,
    });
    expect(slot).toBeNull();
  });

  it("skips past a call the guide already has", () => {
    const slot = findSlot({
      guideWindows: [{ day: 0, start: "15:00", end: "17:00" }],
      seekerWindows: [{ day: 0, start: "15:00", end: "17:00" }],
      booked: [at(14, 15)],
      capPerMonth: 3,
      from: monday,
    });
    expect(slot).toEqual(at(14, 15, 20));
  });

  it("does not start in the past on the current day", () => {
    const slot = findSlot({
      guideWindows: [{ day: 0, start: "15:00", end: "17:00" }],
      seekerWindows: [{ day: 0, start: "15:00", end: "17:00" }],
      booked: [],
      capPerMonth: 2,
      from: at(14, 16, 5),
    });
    expect(slot).toEqual(at(14, 16, 15));
  });

  it("respects the monthly cap and moves to next month", () => {
    const slot = findSlot({
      guideWindows: [{ day: 0, start: "15:00", end: "17:00" }],
      seekerWindows: [{ day: 0, start: "15:00", end: "17:00" }],
      booked: [at(7, 15)],
      capPerMonth: 1,
      from: at(14, 9),
      horizonDays: 30,
    });
    expect(slot).toEqual(new Date(2027, 0, 4, 15, 0));
  });

  it("returns null when the cap is used and the horizon ends this month", () => {
    const slot = findSlot({
      guideWindows: [{ day: 0, start: "15:00", end: "17:00" }],
      seekerWindows: [{ day: 0, start: "15:00", end: "17:00" }],
      booked: [at(7, 15)],
      capPerMonth: 1,
      from: monday,
      horizonDays: 14,
    });
    expect(slot).toBeNull();
  });
});

describe("callsInMonth", () => {
  it("counts only the same calendar month", () => {
    expect(callsInMonth([at(1, 10), at(31, 10), new Date(2027, 0, 1, 10)], at(15, 9))).toBe(2);
  });
});
