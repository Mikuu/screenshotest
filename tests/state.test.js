import test from "node:test";
import assert from "node:assert/strict";

import {
  applyCounts,
  buildEntries,
  caseTotal,
  paginate,
  persistedPayload,
  restoreOpenState
} from "../src/state.js";

function makeCases() {
  return [
    {
      id: "1",
      title: "Alpha login",
      workItem: "Test Case",
      steps: [
        { no: "1", action: "Open page" },
        { no: "2", action: "Click login" }
      ]
    },
    {
      id: "2",
      title: "Beta logout",
      workItem: "Test Case",
      steps: [{ no: "1", action: "Open page" }]
    }
  ];
}

test("applyCounts restores counts by case and step", () => {
  const cases = makeCases();
  applyCounts(cases, { "1::2": 3 });
  assert.equal(cases[0].steps[1].count, 3);
  assert.equal(cases[0].steps[0].count, 0);
});

test("caseTotal sums all steps", () => {
  const cases = makeCases();
  applyCounts(cases, { "1::1": 2, "1::2": 3 });
  assert.equal(caseTotal(cases[0]), 5);
});

test("buildEntries matches title, id and step text", () => {
  const cases = makeCases();
  assert.equal(buildEntries(cases, "beta").length, 1);
  assert.equal(buildEntries(cases, "click login")[0].steps.length, 1);
  assert.equal(buildEntries(cases, "nothing").length, 0);
});

test("paginate clamps page and slices", () => {
  const many = Array.from({ length: 25 }, (_, index) => ({ id: String(index) }));
  const result = paginate(many, 9, 20);
  assert.equal(result.totalPages, 2);
  assert.equal(result.page, 2);
  assert.equal(result.items.length, 5);
});

test("paginate rejects unsupported page size", () => {
  const result = paginate([{ id: "1" }], 1, 999);
  assert.equal(result.pageSize, 20);
});

test("persistedPayload serializes counts and open cases", () => {
  const cases = makeCases();
  applyCounts(cases, { "1::2": 3 });
  const payload = persistedPayload({
    rootDir: "/r",
    sourceFile: "/r/a.xlsx",
    pageSize: 50,
    cases,
    open: { 1: true, 2: false }
  });
  assert.deepEqual(payload.counts, { "1::2": 3 });
  assert.deepEqual(payload.openCases, ["1"]);
  assert.equal(payload.pageSize, 50);
});

test("restoreOpenState opens first case when nothing saved", () => {
  const cases = makeCases();
  assert.deepEqual(restoreOpenState(cases, []), { "1": true });
  assert.deepEqual(restoreOpenState(cases, ["2"]), { "2": true });
  assert.deepEqual(restoreOpenState(cases, [], false), {});
});
