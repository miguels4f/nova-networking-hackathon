import { describe, expect, it } from "vitest";
import { csvRecords, jsonRecords, parseCsv } from "../src/sources/table";

describe("parseCsv", () => {
  it("reads plain rows and a final row without newline", () => {
    expect(parseCsv("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("strips a BOM and reads CRLF", () => {
    expect(parseCsv("\uFEFFa,b\r\n1,2\r\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("keeps commas, newlines and doubled quotes inside quoted fields", () => {
    const rows = parseCsv('id,note\n1,"a, b"\n2,"line1\nline2"\n3,"say ""hi"""\n');
    expect(rows[1]).toEqual(["1", "a, b"]);
    expect(rows[2]).toEqual(["2", "line1\nline2"]);
    expect(rows[3]).toEqual(["3", 'say "hi"']);
  });
  it("keeps empty fields and skips blank lines", () => {
    expect(parseCsv("a,b,c\n1,,3\n\n,,\n")).toEqual([["a", "b", "c"], ["1", "", "3"], ["", "", ""]]);
  });
  it("treats a quote in the middle of a field as text", () => {
    expect(parseCsv('a\n5" pipe')).toEqual([["a"], ['5" pipe']]);
  });
});

describe("csvRecords and jsonRecords", () => {
  it("keys rows by the header and pads short rows", () => {
    expect(csvRecords("id,name\n1\n2,Ana")).toEqual([{ id: "1", name: "" }, { id: "2", name: "Ana" }]);
  });
  it("a header-only file has no records", () => {
    expect(csvRecords("id,name\n")).toEqual([]);
    expect(csvRecords("")).toEqual([]);
  });
  it("detects the semicolon of Spanish Excel", () => {
    expect(csvRecords("id;nombre\n1;Ana")).toEqual([{ id: "1", nombre: "Ana" }]);
  });
  it("a JSON export must be an array", () => {
    expect(jsonRecords('[{"id":1}]')).toEqual([{ id: 1 }]);
    expect(() => jsonRecords('{"id":1}')).toThrow(/array/);
  });
  it("invalid JSON gives a clear error that echoes none of the content", () => {
    const bad = '[{"nombre": Ana Garcia, "email": ana@example.com}]';
    expect(() => jsonRecords(bad, "alumni.json")).toThrow("Export alumni.json is not valid JSON");
    expect(() => jsonRecords(bad)).not.toThrow(/Garcia|ana@/);
  });
});
