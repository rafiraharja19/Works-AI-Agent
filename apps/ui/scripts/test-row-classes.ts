import assert from "node:assert/strict";
import { test } from "node:test";
import {
  sidebarRowBase,
  sidebarRowDanger,
  sidebarRowIcon,
  sidebarRowQuiet,
} from "../src/components/ui/row-classes.ts";

const rowClasses = [sidebarRowBase, sidebarRowQuiet, sidebarRowDanger, sidebarRowIcon];

test("sidebar row classes retain the shared footer contract", () => {
  for (const value of rowClasses) assert.notEqual(value.trim(), "");
  for (const required of [
    "text-body",
    "rounded-lg",
    "transition-colors",
  ]) {
    assert.match(sidebarRowBase, new RegExp(`\\b${required}\\b`));
  }
  assert.match(sidebarRowBase, /min-h-\[34px\]/);
  assert.match(sidebarRowQuiet, /hover:bg-secondary/);
  assert.match(sidebarRowDanger, /hover:bg-status-danger-bg/);
  assert.match(sidebarRowDanger, /disabled:opacity-50/);
  for (const value of rowClasses) assert.doesNotMatch(value, /text-footnote|size-3\.5/);
});
