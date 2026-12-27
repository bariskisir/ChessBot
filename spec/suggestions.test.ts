import assert from "node:assert/strict";
import { test } from "node:test";
import { readSuggestions, remember } from "../extension/play/suggestions";

test("Only a new search shifts the latest suggestion into the two earlier slots", () => {
  let recent = remember([], "one", "e4");
  recent = remember(recent, "two", "Nf3");
  recent = remember(recent, "three", "Bc4");
  recent = remember(recent, "four", "O-O");
  const waiting = readSuggestions(recent, false);
  assert.equal(waiting.current, "O-O");
  assert.deepEqual(
    waiting.history.map((m) => m.san),
    ["Nf3", "Bc4"],
  );
  const searching = readSuggestions(recent, true);
  assert.equal(searching.current, undefined);
  assert.deepEqual(
    searching.history.map((m) => m.san),
    ["Bc4", "O-O"],
  );
  const complete = readSuggestions(remember(recent, "five", "Re1"), false);
  assert.equal(complete.current, "Re1");
  assert.deepEqual(complete.history, searching.history);
});

test("Replacing a suggestion for the same position does not grow the history", () => {
  const recent = remember(remember([], "same", "d4"), "same", "e4");
  assert.deepEqual(readSuggestions(recent, false), { current: "e4", history: [] });
});
