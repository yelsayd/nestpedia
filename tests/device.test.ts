import assert from "node:assert/strict";
import test from "node:test";
import { handleApi } from "../device/handle-api.ts";
import { createMockNative, installMockNative } from "../device/mock-native.ts";
import { installDeviceRuntime } from "../device/install.ts";

const articleHtml = `<div class="mw-parser-output"><section data-mw-section-id="0"><p>A quiet lead about rivers.</p></section></div>`;

function wikiMock(url: string) {
  if (url.includes("/search/title")) {
    return {
      status: 200,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pages: [{ title: "River", key: "River" }] }),
    };
  }
  if (url.includes("/with_html")) {
    return {
      status: 200,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "River",
        key: "River",
        id: 11,
        latest: { id: 11 },
        license: { url: "https://creativecommons.org/licenses/by-sa/4.0/" },
        html: articleHtml,
      }),
    };
  }
  if (url.includes("morelike:")) {
    return { status: 200, headers: { "content-type": "application/json" }, body: JSON.stringify({ query: { pages: [] } }) };
  }
  return { status: 404, headers: { "content-type": "application/json" }, body: "{}" };
}

async function api(path: string, init?: RequestInit) {
  return handleApi(new Request(`https://nestpedia.local${path}`, init));
}

test("device store starts empty and keeps the key out of sql", async () => {
  const native = createMockNative({
    wiki: async (input) => wikiMock(input.url),
  });
  installMockNative(native);
  installDeviceRuntime();

  const setup = await api("/api/parent/setup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin: "2468" }),
  });
  assert.equal(setup.status, 200);

  const fakeKey = "device-test-key-not-real-0001";
  const saved = await api("/api/parent/key", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key: fakeKey }),
  });
  assert.equal(saved.status, 200);
  const savedBody = (await saved.json()) as { hint?: string };
  assert.equal(savedBody.hint, "0001");
  assert.equal(native.dump().includes(fakeKey), false);

  const rules = await api("/api/parent/rules", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ switches: { sexual: true }, custom: "" }),
  });
  assert.equal(rules.status, 200);

  await api("/api/parent/lock", { method: "POST" });
  const locked = await api("/api/parent/rules");
  assert.equal(locked.status, 401);

  const search = await api("/api/search?q=river");
  const searchBody = (await search.json()) as { titles: Array<{ title: string }> };
  assert.equal(searchBody.titles[0]?.title, "River");

  const opened = await api("/api/open", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "River" }),
  });
  const openedBody = (await opened.json()) as { status: string; title?: string };
  assert.equal(openedBody.status, "ready");
  assert.equal(openedBody.title, "River");
});

test("reinstall drops the leftover key and does not unlock parent settings", async () => {
  const native = createMockNative();
  installMockNative(native);
  await api("/api/parent/setup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin: "1357" }),
  });
  const fakeKey = "device-test-key-not-real-0002";
  await api("/api/parent/key", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key: fakeKey }),
  });
  native.leftoverKey(fakeKey);
  native.simulateReinstall();

  const status = (await (await api("/api/parent/status")).json()) as {
    pinSet: boolean;
    unlocked: boolean;
    geminiConfigured: boolean;
  };
  assert.equal(status.pinSet, false);
  assert.equal(status.unlocked, false);
  assert.equal(status.geminiConfigured, false);
  assert.equal(native.dump().includes(fakeKey), false);

  const locked = await api("/api/parent/rules");
  assert.equal(locked.status, 401);

  const setup = await api("/api/parent/setup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin: "9999" }),
  });
  assert.equal(setup.status, 200);
  const after = (await (await api("/api/parent/rules")).json()) as {
    geminiConfigured: boolean;
    geminiHint?: string;
  };
  assert.equal(after.geminiConfigured, false);
  assert.equal(after.geminiHint, "");
  assert.equal(native.dump().includes(fakeKey), false);

  const reset = await api("/api/parent/reset", { method: "POST" });
  assert.equal(reset.status, 404);
});
