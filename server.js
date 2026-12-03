const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const root = __dirname;
const envPath = path.join(root, ".env");
if (fs.existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

const port = Number(process.env.PORT || 3000);
const model = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
const maxRequestBytes = 12 * 1024;
const maxHistoryMessages = 16;
const maxMessageLength = 2000;

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

function sendJson(response, status, data) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(data));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    let tooLarge = false;

    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      if (tooLarge) return;
      body += chunk;
      if (Buffer.byteLength(body, "utf8") > maxRequestBytes) {
        tooLarge = true;
        reject(Object.assign(new Error("Request body is too large."), { status: 413 }));
      }
    });
    request.on("end", () => {
      if (tooLarge) return;
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(Object.assign(new Error("Request body must be valid JSON."), { status: 400 }));
      }
    });
    request.on("error", reject);
  });
}

function validateMessages(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > maxHistoryMessages) {
    return null;
  }

  const messages = [];
  for (const message of value) {
    if (
      !message ||
      !["user", "assistant"].includes(message.role) ||
      typeof message.content !== "string" ||
      message.content.trim().length === 0 ||
      message.content.length > maxMessageLength
    ) {
      return null;
    }
    messages.push({ role: message.role, content: message.content.trim() });
  }
  if (messages[messages.length - 1].role !== "user") return null;
  return messages;
}

async function handleChat(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return sendJson(response, 405, { error: "Use POST to send a chat message." });
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return sendJson(response, 503, {
      error: "Groq is not configured. Set GROQ_API_KEY in your environment and restart the app.",
    });
  }

  let body;
  try {
    body = await readJson(request);
  } catch (error) {
    return sendJson(response, error.status || 400, { error: error.message });
  }

  const messages = validateMessages(body.messages);
  if (!messages) {
    return sendJson(response, 400, {
      error: "Send up to 16 non-empty user and assistant messages, ending with a user message.",
    });
  }

  try {
    const upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "system",
            content:
              "You are DearMe, a warm, thoughtful personal companion. Keep replies concise, " +
              "kind, practical, and non-judgmental. Do not claim to have set a reminder, sent a " +
              "message, or changed app data; the user can do those in the app. For medical " +
              "questions, offer general information only and encourage professional care for " +
              "serious concerns.",
          },
          ...messages,
        ],
        temperature: 0.7,
        max_tokens: 500,
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!upstream.ok) {
      if (upstream.status === 401 || upstream.status === 403) {
        return sendJson(response, 502, {
          error: "Groq rejected the API key. Check that GROQ_API_KEY is valid and active.",
        });
      }
      if (upstream.status === 429) {
        return sendJson(response, 429, {
          error: "Groq is rate-limiting requests. Please wait a moment and try again.",
        });
      }
      console.error(`Groq request failed with HTTP ${upstream.status}.`);
      return sendJson(response, 502, { error: "Groq could not complete the request. Try again." });
    }

    const result = await upstream.json();
    const reply = result.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) {
      console.error("Groq returned an empty or unexpected response.");
      return sendJson(response, 502, { error: "Groq returned an empty response. Please try again." });
    }

    return sendJson(response, 200, { reply: reply.trim() });
  } catch (error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      return sendJson(response, 504, { error: "Groq took too long to respond. Please try again." });
    }
    console.error("Could not reach Groq:", error.message);
    return sendJson(response, 502, { error: "Could not reach Groq. Check your connection and try again." });
  }
}

const server = http.createServer(async (request, response) => {
  const pathname = new URL(request.url, "http://localhost").pathname;
  if (pathname === "/api/chat") {
    return handleChat(request, response);
  }

  const requestedFile = pathname === "/" ? "index.html" : pathname.slice(1);
  if (!["index.html", "chat.js"].includes(requestedFile)) {
    return sendJson(response, 404, { error: "Not found." });
  }

  const filePath = path.join(root, requestedFile);
  fs.readFile(filePath, (error, contents) => {
    if (error) {
      console.error(`Could not read ${requestedFile}:`, error.message);
      response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      return response.end("The application could not be loaded.");
    }
    response.writeHead(200, {
      "Content-Type": contentTypes[path.extname(filePath)],
      "X-Content-Type-Options": "nosniff",
    });
    response.end(contents);
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`DearMe is running at http://127.0.0.1:${port}`);
});
