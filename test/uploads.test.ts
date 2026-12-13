import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { Blitframe } from "../src/blitframe.ts";

function upload(t: TestContext, finalStatus: string) {
  const api = "https://api.example.test/v1";
  const storage = "https://storage.example.test/file";
  let step = 0;
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    step++;
    if (step === 1) {
      assert.equal(url, api + "/uploads");
      assert.equal(options.method, "POST");
      return Response.json({ id: "u1", url: storage });
    }
    if (step === 2) {
      assert.equal(url, storage);
      assert.equal(options.method, "PUT");
      return new Response();
    }
    assert.equal(new Headers(options.headers).get("Prefer"), "wait=30");
    if (step === 3) {
      assert.equal(url, api + "/uploads/u1/complete");
      assert.equal(options.method, "POST");
      return Response.json({ status: "processing" });
    }
    assert.equal(url, api + "/uploads/u1");
    assert.equal(options.method, "GET");
    assert.equal(options.body, undefined);
    assert.ok(step <= 12, "stop after nine follow-up waits");
    const status = step === 4 ? "processing" : finalStatus;
    return Response.json({ status, error: status === "failed" ? { message: "Invalid file" } : null });
  });
  return new Blitframe("example", api).upload("photo.png", new Uint8Array([1]));
}

test("waits for a slow upload without sending the file or completing it twice", async (t) => {
  assert.equal(await upload(t, "ready"), "u1");
});

test("reports a file rejected after processing", async (t) => {
  await assert.rejects(upload(t, "failed"), { status: 422, code: "upload_refused", message: /Invalid file/ });
});

test("stops waiting for a stuck upload without calling it a refusal", async (t) => {
  await assert.rejects(upload(t, "processing"), { status: 504, code: "upload_timeout" });
});
