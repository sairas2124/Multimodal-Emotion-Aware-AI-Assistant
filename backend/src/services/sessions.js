import { v4 as uuidv4 } from "uuid";
import { config } from "../config.js";

const sessions = new Map();

export function getOrCreateSession(sessionId) {
  const id = sessionId || uuidv4();

  if (!sessions.has(id)) {
    sessions.set(id, { id, messages: [], updatedAt: Date.now() });
  }

  const session = sessions.get(id);
  session.updatedAt = Date.now();
  return session;
}

export function getSession(sessionId) {
  return sessions.get(sessionId) ?? null;
}

export function appendMessages(sessionId, entries) {
  const session = getOrCreateSession(sessionId);

  for (const entry of entries) {
    session.messages.push({
      role: entry.role,
      content: entry.content,
      timestamp: Date.now(),
      meta: entry.meta ?? null,
    });
  }

  if (session.messages.length > config.sessionMaxMessages) {
    session.messages = session.messages.slice(-config.sessionMaxMessages);
  }

  session.updatedAt = Date.now();
  return session;
}

export function getRecentHistory(sessionId, limit = 12) {
  const session = getSession(sessionId);
  if (!session) return [];
  return session.messages.slice(-limit);
}

export function formatHistoryForLlm(messages) {
  return messages.map((message) => ({
    role: message.role,
    content: message.content,
  }));
}
