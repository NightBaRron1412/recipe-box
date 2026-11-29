import { test } from "node:test";
import assert from "node:assert/strict";
import { replaceRecipeBatch, type ShoppingEntry } from "../lib/ingredients";
import { recipeSource } from "../lib/recipe-format";

let n = 0;
const id = () => `e${++n}`;
const entry = (recipeId: string, text: string, checked: boolean): ShoppingEntry =>
  ({ id: id(), recipeId, title: recipeId.toUpperCase(), text, checked, addedAt: 0 });

test("changing a recipe quantity replaces its batch and preserves other recipes", () => {
  const list = [entry("a", "1 cup rice", true), entry("b", "1 onion", true)];
  const { list: next } = replaceRecipeBatch(list, "a", "A", ["2 cups rice", "2 cups rice"], id);
  assert.equal(next.length, 2);
  assert.equal(next[0].recipeId, "b");
  assert.equal(next[0].checked, true);
  assert.equal(next[1].text, "2 cups rice");
  assert.equal(next[1].checked, false);
  assert.equal(list.length, 2);
});

test("re-adding unchanged ingredients retains completed shopping checks", () => {
  const list = [entry("a", "1 cup rice", true)];
  assert.equal(replaceRecipeBatch(list, "a", "A", ["1 cup rice"], id).list[0].checked, true);
});

test("free-text shopping items are appended, never replaced", () => {
  const list = [entry("a", "1 cup rice", false)];
  const { list: next } = replaceRecipeBatch([...list, { ...entry("x", "bread", false), recipeId: null }], null, null, ["milk"], id);
  assert.deepEqual(next.map((e) => e.text), ["1 cup rice", "bread", "milk"]);
});

test("upload sentinels and unsafe/non-web URLs never become recipe source links", () => {
  for (const value of ["photo-upload", "video-upload", "javascript:alert(1)", "/photo-upload", ""]) assert.equal(recipeSource(value), null);
  assert.equal(recipeSource("https://example.com/recipe"), "https://example.com/recipe");
});
