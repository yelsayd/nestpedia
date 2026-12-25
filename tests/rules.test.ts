import assert from "node:assert/strict";
import test from "node:test";
import { decideArticle, validJudgment, type Judgment } from "../lib/rules.ts";
import { splitArticle } from "../lib/article.ts";

const judgment = (core: Judgment["core_context"]["verdict"], sections: Judgment["sections"]): Judgment => ({
  rules_version: 2,
  revision_id: 9,
  core_context: { verdict: core, reason: "core" },
  sections,
});

test("core failure blocks the article", () => {
  const decision = decideArticle(
    ["core", "section-1", "section-2"],
    judgment("fail", [
      { id: "section-1", verdict: "pass", reason: "" },
      { id: "section-2", verdict: "pass", reason: "" },
    ]),
  );
  assert.equal(decision.blocked, true);
});

test("a tie does not show the article", () => {
  const decision = decideArticle(
    ["core", "section-1", "section-2"],
    judgment("pass", [
      { id: "section-1", verdict: "pass", reason: "" },
      { id: "section-2", verdict: "fail", reason: "" },
    ]),
  );
  assert.equal(decision.blocked, true);
});

test("a strict majority hides only the failing section", () => {
  const decision = decideArticle(
    ["core", "section-1", "section-2", "section-3"],
    judgment("pass", [
      { id: "section-1", verdict: "pass", reason: "" },
      { id: "section-2", verdict: "unsure", reason: "" },
      { id: "section-3", verdict: "pass", reason: "" },
    ]),
  );
  assert.equal(decision.blocked, false);
  assert.deepEqual(decision.shown, ["core", "section-1", "section-3"]);
});

test("a judgment missing a section is rejected", () => {
  assert.equal(
    validJudgment(
      judgment("pass", [{ id: "section-1", verdict: "pass", reason: "" }]),
      9,
      2,
      ["core", "section-1", "section-2"],
    ),
    false,
  );
});

test("article split keeps the lead and drops references", () => {
  const html = `<div class="mw-parser-output">
    <section data-mw-section-id="0"><p>Lead text about <a href="./Jupiter">a planet</a>.</p></section>
    <section data-mw-section-id="1"><h2>Orbit</h2><p>It circles the Sun.</p></section>
    <section data-mw-section-id="2"><h2>References</h2><p>A citation.</p></section>
  </div>`;
  const sections = splitArticle(html, "Jupiter");
  assert.deepEqual(
    sections.map((section) => section.id),
    ["core", "section-1"],
  );
  assert.match(sections[0].text, /Lead text/);
  assert.equal(sections[0].blocks[0]?.type, "p");
});
