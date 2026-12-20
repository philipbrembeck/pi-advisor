#!/usr/bin/env node
import { appendFileSync } from "node:fs";
import { createServer } from "node:http";

const logPath = process.env.PI_SMOKE_MOCK_LOG;

const sse = (res, body) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
  });
  res.write(`data: ${JSON.stringify(body)}\n\n`);
  res.write("data: [DONE]\n\n");
  res.end();
};

const chatChunk = (delta, finish = null) => ({
  id: "chatcmpl-smoke",
  object: "chat.completion.chunk",
  created: 1,
  model: "smoke",
  choices: [{ index: 0, delta, finish_reason: finish }],
});

const toolCallStream = (res, fn, args) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
  });
  res.write(
    `data: ${JSON.stringify({
      id: "chatcmpl-smoke",
      object: "chat.completion.chunk",
      created: 1,
      model: "smoke",
      choices: [
        {
          index: 0,
          delta: {
            tool_calls: [
              {
                index: 0,
                id: "call_smoke_1",
                type: "function",
                function: { name: fn, arguments: args },
              },
            ],
          },
          finish_reason: null,
        },
      ],
    })}\n\n`
  );
  res.write(`data: ${JSON.stringify(chatChunk({}, "tool_calls"))}\n\n`);
  res.write("data: [DONE]\n\n");
  res.end();
};

const server = createServer((req, res) => {
  if (req.method !== "POST" || !req.url.includes("/chat/completions")) {
    res.writeHead(404).end();

    return;
  }

  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    let body = {};

    try {
      body = JSON.parse(raw);
    } catch {
      body = {};
    }

    const model = body.model ?? "";

    const record = {
      model,
      tools: (body.tools ?? []).map((t) => t.function?.name).filter(Boolean),
    };

    if (logPath) {
      appendFileSync(logPath, `${JSON.stringify(record)}\n`);
    }

    if (model.includes("gate-advisor")) {
      return sse(
        res,
        chatChunk(
          {
            role: "assistant",
            content:
              "Decision: revise\n\nThe repeated tool action is not making progress.",
          },
          "stop"
        )
      );
    }

    if (model.includes("advisor")) {
      const text = JSON.stringify({
        adviceId: "smoke-advice-1",
        decision: "proceed",
        reasons: ["smoke test approves"],
        analysis: "deterministic mock advisor response",
        followUp: null,
      });

      return sse(res, chatChunk({ role: "assistant", content: text }, "stop"));
    }

    if (model.includes("gate-executor")) {
      const bashCount = (body.messages ?? []).filter(
        (m) => m.role === "tool"
      ).length;

      if (bashCount < 3) {
        return toolCallStream(
          res,
          "bash",
          JSON.stringify({ command: "echo repeat-test" })
        );
      }

      return sse(
        res,
        chatChunk({ role: "assistant", content: "Gate executor done." }, "stop")
      );
    }

    if (
      body.tools?.some?.((t) => t.function?.name === "ask_advisor") &&
      !body.messages?.some((m) => m.role === "tool")
    ) {
      return toolCallStream(
        res,
        "ask_advisor",
        JSON.stringify({ question: "Smoke test: is the plan sound?" })
      );
    }

    return sse(
      res,
      chatChunk({ role: "assistant", content: "Smoke executor done." }, "stop")
    );
  });
});

const port = Number(process.argv[2] ?? 0);

server.listen(port, "127.0.0.1", () => {
  process.stdout.write(JSON.stringify({ port: server.address().port }));
});
