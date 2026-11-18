import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { clientFor, clearQuirks, knownQuirks } from "../lib/ai";

/**
 * A stand-in for a model that refuses two parameters at once.
 *
 * Newer OpenAI models do exactly this: they want `max_completion_tokens`
 * instead of `max_tokens`, and they reject any `temperature` other than the
 * default. The API reports only the first problem it finds, so a client that
 * learns one parameter per reply has to be asked more than once.
 *
 * Returns the port, the request bodies it received, and a close().
 */
async function fussyModel(): Promise<{ port: number; seen: any[]; close: () => Promise<void> }> {
  const seen: any[] = [];
  const server: Server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw || "{}");
      seen.push(body);
      const reject = (message: string) => {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message, type: "invalid_request_error" } }));
      };

      if (body.max_tokens !== undefined)
        return reject("Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.");
      if (body.temperature !== undefined && body.temperature !== 1)
        return reject(`Unsupported value: 'temperature' does not support ${body.temperature} with this model. Only the default (1) value is supported.`);

      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        choices: [{ message: { role: "assistant", content: "a study plan" }, finish_reason: "stop" }],
        usage: { total_tokens: 7 },
      }));
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const port = (server.address() as any).port;
  return { port, seen, close: () => new Promise<void>((ok) => server.close(() => ok())) };
}

const provider = (port: number) => ({
  apiKey: "test-key",
  baseUrl: `http://127.0.0.1:${port}/v1`,
  model: "fussy-model-1",
});

test("a model that refuses both max_tokens and temperature still answers", async () => {
  clearQuirks();
  const api = await fussyModel();
  try {
    const client = clientFor(provider(api.port) as any);

    const res = await client.chat.completions.create({
      model: "fussy-model-1",
      max_tokens: 900,
      temperature: 0.7,
      messages: [{ role: "user", content: "plan my week" }],
    } as any);

    assert.equal((res as any).choices[0].message.content, "a study plan");
  } finally {
    await api.close();
  }
});

test("both refused parameters are remembered, so the next call is right first time", async () => {
  clearQuirks();
  const api = await fussyModel();
  try {
    const client = clientFor(provider(api.port) as any);
    const params = {
      model: "fussy-model-1",
      max_tokens: 900,
      temperature: 0.7,
      messages: [{ role: "user", content: "plan my week" }],
    };

    await client.chat.completions.create({ ...params } as any);
    const learning = api.seen.length;

    await client.chat.completions.create({ ...params } as any);

    assert.deepEqual(
      knownQuirks(`http://127.0.0.1:${api.port}/v1`, "fussy-model-1").sort(),
      ["noTemperature", "renameMaxTokens"],
    );
    assert.equal(api.seen.length - learning, 1, "the second call should not need a retry");
  } finally {
    await api.close();
  }
});
