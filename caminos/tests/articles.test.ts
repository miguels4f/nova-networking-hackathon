import { expect, test, vi } from "vitest";
import { fieldReading, pickArticle } from "../src/articles";

const request = {goal:"Forward Deployment Engineer", background:"Aerospace Engineer", prompt:"Find an article", seen:[]};
const pages = Array.from({length:10}, (_,i) => ({title:"Article " + i, url:"https://example.org/post/" + i}));
const read = async (url:string) => ({url, title:"Example", excerpt:"Customer deployment experience"});

test("supports FDE variants without suggesting these articles to unrelated profiles", () => {
  for (const goal of ["Forward-deployed AI","FDE",request.goal]) expect(fieldReading(goal).length).toBeGreaterThan(2);
  expect(fieldReading("Clinical research")).toEqual([]);
});

test("moves past six rejected articles and returns the editor's next choice", async () => {
  const edit = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{index:2,why:"A useful next step."}]);
  const result = await pickArticle(request,pages,edit,read);
  expect(result?.resource?.url).toBe(pages[8].url);
  expect(result?.reply).toBe(result?.resource?.why);
  expect(edit).toHaveBeenCalledTimes(2);
});

test("skips seen links, tracking aliases, job ads, redirects to seen pages and failed reads", async () => {
  const hits = [pages[0],{...pages[0],url:pages[0].url+"?utm_source=news"},{title:"Job",url:"https://jobs.example.org/fde"},...pages.slice(1,4)];
  const result = await pickArticle({...request,seen:[pages[0].url]}, hits, async () =>
    [0,1,2].map(index => ({index,why:"Useful interview lesson"})), async url =>
      url === pages[1].url ? undefined : read(url === pages[2].url ? pages[0].url : url));
  expect(result?.resource?.url).toBe(pages[3].url);
});

test("no card is made up when all candidates are rejected", async () => {
  expect(await pickArticle(request,pages,async()=>[],read)).toBeUndefined();
});
