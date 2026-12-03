(() => {
  const localCommandHandler = window.sendChatMessage;
  const actionRequest =
    /^\s*(?:add|create)\s+(?:a\s+)?(?:task|todo)\b|^\s*(?:add\s+)?(?:subtask|to-do)\b|\b(?:remind me|set (?:an? )?alarm|alarm for|medicine|medication|vitamin|tablet|pill|whatsapp|e-?mail)\b|\b(?:break)\b.*\b(?:start|end|finish)\b|\b(?:at|by)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b|\b\d{1,2}:\d{2}\b/i;
  let pending = false;

  function escapeHtml(text) {
    return text.replace(/[&<>]/g, (character) => {
      const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
      return entities[character];
    });
  }

  function setSendDisabled(disabled) {
    const button = document.querySelector(".send-btn");
    if (button) button.disabled = disabled;
    document.getElementById("chatInput").disabled = disabled;
  }

  async function sendAiMessage(message) {
    const history = state.messages
      .filter((entry) => entry.sender === "user" || entry.sender === "bot")
      .slice(-16)
      .map((entry) => ({
        role: entry.sender === "user" ? "user" : "assistant",
        content: entry.text,
      }));

    const pendingReply = { sender: "bot", text: "Thinking…", time: formatNow() };
    state.messages.push(pendingReply);
    saveState();
    renderApp();
    setSendDisabled(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || `The chat request failed (HTTP ${response.status}).`);
      }
      if (typeof result.reply !== "string" || !result.reply.trim()) {
        throw new Error("The AI returned an empty reply. Please try again.");
      }
      pendingReply.text = escapeHtml(result.reply.trim());
    } catch (error) {
      pendingReply.text = escapeHtml(`I couldn't get a reply: ${error.message}`);
    } finally {
      pendingReply.time = formatNow();
      saveState();
      renderApp();
      setSendDisabled(false);
      document.getElementById("chatInput").focus();
      pending = false;
    }
  }

  window.sendChatMessage = function () {
    const input = document.getElementById("chatInput");
    const message = input.value.trim();
    if (!message || pending) return;

    if (actionRequest.test(message)) {
      if (typeof localCommandHandler !== "function") {
        throw new Error("The reminder and task handler is unavailable.");
      }
      return localCommandHandler();
    }

    pending = true;
    state.messages.push({ sender: "user", text: message, time: formatNow() });
    input.value = "";
    return sendAiMessage(message);
  };
})();
