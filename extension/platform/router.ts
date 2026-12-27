import { handlePointer, warmPointer } from "./pointer";
import { message, type Request } from "./messages";
let pending: Promise<void> | undefined;
async function open() {
  if (!(await chrome.offscreen.hasDocument())) {
    await chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: [chrome.offscreen.Reason.WORKERS],
      justification: "Local chess analysis",
    });
  }
}
async function forward(data: Request, from: chrome.runtime.MessageSender) {
  if (data.target === "pointer") return handlePointer(data, from);
  if (data.action === "tab") return { tabId: from.tab?.id ?? null };
  if (data.action === "keep") {
    await warmPointer(from.tab?.id, from.url);
    return { ok: true };
  }
  pending ??= open().finally(() => {
    pending = undefined;
  });
  await pending;
  const owner = JSON.stringify([from.tab?.id, from.documentId ?? from.url]);
  return chrome.runtime.sendMessage({ ...data, target: "engine", owner });
}
chrome.runtime.onMessage.addListener((data: Request, from, respond) => {
  if (data?.target !== "background" && data?.target !== "pointer") return;
  forward(data, from).then(respond, (e) => respond({ error: message(e) }));
  return true;
});
