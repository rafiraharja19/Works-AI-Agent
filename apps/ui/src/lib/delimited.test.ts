import { describe, expect, it } from "vitest";
import { detectDelimiter, MAX_COLS, MAX_ROWS, parseDelimited } from "@/lib/delimited";

describe("parseDelimited", () => {
  it("parses RFC 4180 quotes, escaped quotes, embedded newlines and CRLF", () => {
    const t = parseDelimited('a,b\r\n"x, ""y""","line1\nline2"\r\n3,4\r\n');
    expect(t.header).toEqual(["a", "b"]);
    expect(t.rows).toEqual([['x, "y"', "line1\nline2"], ["3", "4"]]);
    expect(t.totalRows).toBe(2);
  });
  it("detects tab, semicolon and pipe; .tsv is always tab", () => {
    expect(detectDelimiter("a\tb\n1\t2")).toBe("\t");
    expect(detectDelimiter("a;b;c\n1;2;3")).toBe(";");
    expect(detectDelimiter("a|b\n1|2")).toBe("|");
    expect(detectDelimiter("a,b\n1,2", "x.tsv")).toBe("\t");
    expect(detectDelimiter('"a,b,c"\n"d,e,f"')).toBe(",");
    // Baris pertama menentukan: koma desimal di data tidak boleh mengalahkan pemisah header.
    expect(detectDelimiter("a;b\n1,5;2,5")).toBe(";");
    expect(detectDelimiter("Title\n1;2;3")).toBe(";");
  });
  it("strips the BOM and keeps formulas as plain text", () => {
    const t = parseDelimited("﻿name,v\n=cmd(),1");
    expect(t.header[0]).toBe("name");
    expect(t.rows[0][0]).toBe("=cmd()");
  });
  it("caps rows and columns and reports totals", () => {
    const wide = Array.from({ length: 60 }, (_, i) => `c${i}`).join(",");
    const body = Array.from({ length: 250 }, (_, i) => `${i}`).join("\n");
    const t = parseDelimited(`${wide}\n${body}`);
    expect(t.rows).toHaveLength(MAX_ROWS);
    expect(t.header).toHaveLength(MAX_COLS);
    expect(t.totalRows).toBe(250);
    expect(t.totalCols).toBe(60);
  });
  it("handles empty input", () => {
    expect(parseDelimited("").totalRows).toBe(0);
  });
});
