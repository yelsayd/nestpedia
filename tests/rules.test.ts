import assert from "node:assert/strict";
import test from "node:test";
import { activeRules, decideArticle, normalizeSwitches, passingImages, validJudgment, type Judgment } from "../lib/rules.ts";
import { sectionImages, splitArticle } from "../lib/article.ts";
import { licenseFromMetadata } from "../lib/images.ts";

const judgment = (core: Judgment["core_context"]["verdict"], sections: Judgment["sections"]): Judgment => ({
  rules_version: 2,
  revision_id: 9,
  core_context: { verdict: core, reason: "core" },
  sections,
  images: [],
});

test("new starter switches stay off until a parent turns them on", () => {
  const switches = normalizeSwitches({ sexual: true });
  assert.equal(switches.genitalia, false);
  assert.equal(switches.lgbtq, false);
  const lines = activeRules({ switches: { ...switches, genitalia: true }, custom: "", version: 1 });
  assert.equal(lines.some((line) => line.startsWith("Genitalia and sexual anatomy:")), true);
  assert.equal(lines.some((line) => line.startsWith("LGBTQ-related content:")), false);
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

test("a judgment may repeat the core section without being rejected", () => {
  assert.equal(
    validJudgment(
      judgment("pass", [
        { id: "core", verdict: "pass", reason: "core" },
        { id: "section-1", verdict: "pass", reason: "" },
        { id: "section-2", verdict: "pass", reason: "" },
      ]),
      9,
      2,
      ["core", "section-1", "section-2"],
    ),
    true,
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

test("an infobox becomes a summary with classification rows", () => {
  const html = `<div class="mw-parser-output">
    <section data-mw-section-id="0">
      <table class="infobox biota">
        <tr><th>Otter</th></tr>
        <tr><td><img resource="./File:Otter.jpg" src="//thumb.wikimedia.org/wikipedia/commons/thumb/o/otter.jpg/250px-otter.jpg" data-file-type="bitmap" width="200" height="120" /></td></tr>
        <tr><td>Asian small-clawed otter</td></tr>
        <tr><th>Scientific classification</th></tr>
        <tr><td>Kingdom:</td><td><a href="./Animal">Animalia</a></td></tr>
        <tr><td>Order:</td><td>Carnivora</td></tr>
      </table>
      <p>Lead text.</p>
    </section>
  </div>`;
  const core = splitArticle(html, "Otter")[0];
  assert.equal(core?.summary?.title, "Otter");
  assert.equal(core?.summary?.caption, "Asian small-clawed otter");
  assert.equal(core?.summary?.image?.id, "image-summary");
  assert.deepEqual(
    core?.summary?.rows.map((row) => row.label),
    ["Kingdom", "Order"],
  );
  assert.match(core?.text ?? "", /Kingdom: Animalia/);
});

test("Lua error markup is left out of the article text", () => {
  const html = `<div class="mw-parser-output">
    <section data-mw-section-id="0">
      <p><strong class="error"><span class="scribunto-error">Lua error in Module:Sidebar at line 324: frame:extensionTag: invalid type table for arg 'src'.</span></strong>Alpha is the first letter of the Greek alphabet.</p>
    </section>
  </div>`;
  const core = splitArticle(html, "Alpha")[0];
  assert.equal(core?.text.includes("Lua error"), false);
  assert.match(core?.text ?? "", /Alpha is the first letter of the Greek alphabet/);
});

test("infobox style blocks do not leak into summary rows", () => {
  const html = `<div class="mw-parser-output">
    <section data-mw-section-id="0">
      <table class="infobox biota">
        <tr><th>Watermelon</th></tr>
        <tr><th>Scientific classification</th></tr>
        <tr><td>Kingdom:</td><td>Plantae</td></tr>
        <tr><td>Clade:</td><td>Tracheophytes</td></tr>
        <tr><td>Clade:</td><td>Angiosperms</td></tr>
        <tr><th colspan="2">Synonyms</th></tr>
        <tr><td colspan="2">
          <div>List</div>
          <ul><li>
            <style>.mw-parser-output .plainlist ol,.mw-parser-output .plainlist ul{line-height:inherit;list-style:none;margin:0;padding:0}</style>
            <div class="plainlist"><ul>
              <li>Citrullus vulgaris</li>
              <li>Momordica lanata</li>
            </ul></div>
          </li></ul>
        </td></tr>
      </table>
      <p>Lead text.</p>
    </section>
  </div>`;
  const core = splitArticle(html, "Watermelon")[0];
  const labels = core?.summary?.rows.map((row) => row.label) ?? [];
  assert.deepEqual(labels.slice(0, 3), ["Kingdom", "Clade", "Clade"]);
  const summary = (core?.summary?.rows ?? []).map((row) => `${row.label} ${row.parts.map((part) => part.text).join("")}`).join("\n");
  assert.equal(summary.includes(".mw-parser-output"), false);
  assert.equal(summary.includes("plainlist"), false);
  assert.match(summary, /Citrullus vulgaris/);
  assert.match(summary, /Momordica lanata/);
});

test("images need a caption or alt text", () => {
  const html = `<div class="mw-parser-output">
    <section data-mw-section-id="0">
      <figure typeof="mw:File/Thumb">
        <a href="./File:Otter.jpg"><img resource="./File:Otter.jpg" src="//thumb.wikimedia.org/wikipedia/commons/thumb/o/otter.jpg/250px-otter.jpg" data-file-type="bitmap" width="250" height="160" /></a>
        <figcaption>An otter on a rock</figcaption>
      </figure>
      <figure typeof="mw:File/Thumb">
        <a href="./File:Blank.jpg"><img resource="./File:Blank.jpg" src="//thumb.wikimedia.org/wikipedia/commons/thumb/b/blank.jpg/250px-blank.jpg" data-file-type="bitmap" /></a>
      </figure>
      <p>Lead text.</p>
    </section>
  </div>`;
  const images = sectionImages(splitArticle(html, "Otter"));
  assert.equal(images.length, 1);
  assert.equal(images[0]?.caption, "An otter on a rock");
  assert.equal(images[0]?.alt, "");
});

test("a failing image stays hidden without blocking the article", () => {
  const decision = decideArticle(
    ["core", "section-1", "section-2", "section-3"],
    judgment("pass", [
      { id: "section-1", verdict: "pass", reason: "" },
      { id: "section-2", verdict: "pass", reason: "" },
      { id: "section-3", verdict: "pass", reason: "" },
    ]),
  );
  assert.equal(decision.blocked, false);
  assert.deepEqual(
    passingImages(["image-core-0", "image-core-1"], {
      ...judgment("pass", []),
      images: [
        { id: "image-core-0", verdict: "pass", reason: "" },
        { id: "image-core-1", verdict: "fail", reason: "caption" },
      ],
    }),
    ["image-core-0"],
  );
});

test("an image is left out when the license cannot be shown", () => {
  assert.equal(
    licenseFromMetadata("File:Otter.jpg", "simple", "https://thumb.wikimedia.org/wikipedia/commons/thumb/o/otter.jpg", "image/jpeg", {}),
    null,
  );
  assert.equal(
    licenseFromMetadata("File:Poster.jpg", "en", "https://upload.wikimedia.org/wikipedia/en/p/poster.jpg", "image/jpeg", {
      LicenseShortName: { value: "Fair use" },
    }),
    null,
  );
  const shown = licenseFromMetadata(
    "File:Otter.jpg",
    "simple",
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/o/otter.jpg",
    "image/jpeg",
    {
      LicenseShortName: { value: "CC BY-SA 4.0" },
      LicenseUrl: { value: "https://creativecommons.org/licenses/by-sa/4.0" },
      Artist: { value: "Patrick Gijsbers" },
      AttributionRequired: { value: "true" },
    },
  );
  assert.equal(shown?.license, "CC BY-SA 4.0");
  assert.equal(shown?.credit, "Patrick Gijsbers");
});
