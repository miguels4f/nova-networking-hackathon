import { expect, test } from "vitest";
import { addPost, communityFeed, joinCommunity } from "../src/journey";
import { emptyIntake } from "../src/interview";

const member = (id:string) => ({id,profile:emptyIntake(),sessions:[]});
test("only members of the same community see posts and only first names are exposed",()=>{
  const paquita=joinCommunity(member("demo-paquita"),"Clinical Research","Paquita Ruiz");
  const hugo=joinCommunity(member("demo-hugo"),"clinical research","Hugo Ramos");
  const other=joinCommunity(member("demo-other"),"Engineering","Ana");
  const feed=communityFeed([addPost(paquita,"progress","I rewrote my CV"),hugo,addPost(other,"tip","Other circle")],"Clinical Research",hugo.id);
  expect(feed.members).toBe(2);
  expect(feed.posts).toHaveLength(1);
  expect(feed.posts[0]).toMatchObject({author:"Paquita",mine:false,text:"I rewrote my CV"});
  expect(JSON.stringify(feed)).not.toContain("Ruiz");
});
test("requires membership and rejects empty or oversized posts",()=>{
  const p=member("demo-paquita");
  expect(()=>addPost(p,"tip","test")).toThrow();
  for(const text of [" ","a".repeat(601)]) expect(()=>addPost(joinCommunity(p,"Clinical Research","Paquita"),"tip",text)).toThrow();
});
