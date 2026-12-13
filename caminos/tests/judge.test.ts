import { expect, test, vi } from "vitest";
import { evidenceFromHtml, inspectResource, publicAddress } from "../src/resourceReview";
import { reviewedTurn, reviewCandidates } from "../src/judge";

const text = "Real practical material about deploying language models to a user-facing application with tests and evaluation.";
test("rejects HTTP 200 error pages and empty shells", () => {
  for (const body of ["<title>Page not found</title>" + text,
    "<title>Courses</title>It looks like nothing was found at this location." + text,
    "<title>Application</title><script>" + text + "</script>"]) {
    expect(evidenceFromHtml("https://example.com", body)).toBeUndefined();
  }
  expect(evidenceFromHtml("https://example.com", "<h1>Course</h1>" + text)?.excerpt).toBe(text);
});
test("rejects local destinations before opening a page", async () => {
  for (const ip of ["127.0.0.1", "10.0.0.4", "169.254.169.254", "::1", "::ffff:192.168.1.1"]) expect(publicAddress(ip)).toBe(false);
  for (const url of ["https://127.0.0.1/", "file:///tmp/x", "http://example.org/", "https://example.org:8080/"])
    expect(await inspectResource(url)).toBeUndefined();
});
test("raw URLs cannot bypass review and rejected indices cannot be revived", async () => {
  const result = await reviewCandidates([{reply:"See https://example.com"}, {reply:"Draft a test case."}], {}, async () => [0,1,55]);
  expect([...result]).toEqual([1]);
});
test("a missing course cannot be sent even if approved", async () => {
  const generate = vi.fn(async () => ({reply:"Try a great course", skillUsed:"course" as const}));
  expect(await reviewedTurn({skill:"course",prompt:"A course",history:[],context:"{}"},generate,async()=>[0])).toBeUndefined();
  expect(generate).toHaveBeenCalledTimes(2);
});
test("a rejected answer is replaced once, never published alongside the revision", async () => {
  const generate = vi.fn().mockResolvedValueOnce({reply:"Try harder"}).mockResolvedValueOnce({reply:"Test the prototype on one sample."});
  const judge = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([0]);
  const answer = await reviewedTurn({skill:"chat",prompt:"What next?",history:[],context:"{}"}, generate,judge);
  expect(answer?.reply).toBe("Test the prototype on one sample.");
});

test("the reported link cannot be recommended again", async () => {
  const url = "https://wandb.ai/site/courses/llm-apps/";
  const generate = vi.fn(async () => ({
    skillUsed: "course" as const, reply: "Try again",
    resource: { title: "Course", kind: "course" as const, source: "W&B", why: "Learn", url },
  }));
  const review = vi.fn(async () => [0]);
  const turn = { skill: "chat" as const, prompt: "That link does not open anything", context: "{}",
    history: [{ role: "guide" as const, text: "Course " + url }] };
  expect(await reviewedTurn(turn, generate, review)).toBeUndefined();
  expect(review).not.toHaveBeenCalled();
});
