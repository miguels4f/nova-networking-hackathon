import { expect, test } from "vitest";
import { addEntry, callKey, journalFor } from "../src/journal";
import { emptyIntake, type IntroRequest, type SeekerFile } from "../src/interview";

test("journal entries stay with a completed call and retrying does not duplicate them", () => {
  const r: IntroRequest = {at:"2026-01-01",mentorId:"a",firstName:"A",destination:"",question:"",subject:"",email:"",status:"met"};
  const other = {...r,mentorId:"b"};
  const f: SeekerFile = {id:"test",profile:emptyIntake(),sessions:[],requests:[r,other]};
  const body = {callId:callKey(f,r),id:"entry-001",title:"",note:"My own words\nSecond line"};
  const entry = addEntry(f,body);
  addEntry(f,body);
  expect(journalFor(f,r)?.entries).toEqual([entry]);
  expect(journalFor(f,other)?.entries).toEqual([]);
  expect(f.posts).toBeUndefined();
  expect(() => addEntry({...f,id:"someone-else"},body)).toThrow();
  expect(() => addEntry(f,{...body,note:"   "})).toThrow();
  expect(() => addEntry({...f,requests:[{...r,status:"scheduled"}]},body)).toThrow();
});
