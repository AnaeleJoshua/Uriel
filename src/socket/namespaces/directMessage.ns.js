const defaultLogger = require("../../config/logger");

const DEFAULT_MAX_MESSAGE_LENGTH = 2000;
const DEFAULT_RATE_LIMIT_MAX = 20;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 10_000;

function getDirectMessageRoom(userA, userB) {
  return `dm:${[String(userA), String(userB)].sort().join(":")}`;
}

function createSlidingWindowLimiter(maxEvents, windowMs) {
  const buckets = new Map();
  return function allow(key) {
    const now = Date.now();
    const history = (buckets.get(key) || []).filter(
      (ts) => now - ts < windowMs,
    );
    if (history.length >= maxEvents) {
      buckets.set(key, history);
      return false;
    }
    history.push(now);
    buckets.set(key, history);
    return true;
  };
}

function registerDirectMessageNamespace(
  io,
  {
    socketAuth,
    userRepository,
    membershipRepository,
    logger = defaultLogger,
    maxMessageLength = DEFAULT_MAX_MESSAGE_LENGTH,
    rateLimitMax = DEFAULT_RATE_LIMIT_MAX,
    rateLimitWindowMs = DEFAULT_RATE_LIMIT_WINDOW_MS,
  } = {},
) {
  const dmNs = io.of("/dm");
  if (socketAuth) {
    dmNs.use(socketAuth);
  }

  async function canMessage(senderId, recipientId) {
    if (!senderId || !recipientId || String(senderId) === String(recipientId)) {
      return { ok: false, error: "Invalid recipientId" };
    }

    if (userRepository) {
      const recipient = await userRepository.findOne(
        { userId: recipientId },
        { attributes: ["userId"] },
      );
      if (!recipient) {
        return { ok: false, error: "Recipient not found" };
      }
    }

    if (membershipRepository && typeof membershipRepository.shareOrganisation === "function") {
      const sharesOrg = await membershipRepository.shareOrganisation(
        senderId,
        recipientId,
      );
      if (!sharesOrg) {
        return {
          ok: false,
          error: "Direct messages require a shared organisation",
        };
      }
    }

    return { ok: true };
  }

  dmNs.on("connection", (socket) => {
    const userId = socket.user?.userId;
    const allowMessage = createSlidingWindowLimiter(
      rateLimitMax,
      rateLimitWindowMs,
    );
    const allowTyping = createSlidingWindowLimiter(
      rateLimitMax * 2,
      rateLimitWindowMs,
    );
    const joinedRooms = new Set();

    socket.on("join:dm", async ({ recipientId } = {}, ack) => {
      if (!recipientId) {
        if (typeof ack === "function") {
          ack({ ok: false, error: "recipientId required" });
        }
        return;
      }

      try {
        const access = await canMessage(userId, recipientId);
        if (!access.ok) {
          if (typeof ack === "function") ack(access);
          return;
        }
      } catch (err) {
        logger.error(
          { userId, recipientId, err: { name: err.name, message: err.message } },
          "[/dm] Authorization check failed",
        );
        if (typeof ack === "function") ack({ ok: false, error: "Internal error" });
        return;
      }

      const room = getDirectMessageRoom(userId, recipientId);
      await socket.join(room);
      joinedRooms.add(room);
      if (typeof ack === "function") ack({ ok: true, room });
    });

    socket.on("leave:dm", async ({ recipientId } = {}) => {
      if (!recipientId) return;
      const room = getDirectMessageRoom(userId, recipientId);
      await socket.leave(room);
      joinedRooms.delete(room);
    });

    socket.on("message:send", async ({ recipientId, content } = {}, ack) => {
      if (!recipientId || typeof content !== "string" || !content.trim()) {
        if (typeof ack === "function") {
          ack({ ok: false, error: "recipientId and content are required" });
        }
        return;
      }

      const trimmed = content.trim();
      if (trimmed.length > maxMessageLength) {
        if (typeof ack === "function") {
          ack({
            ok: false,
            error: `Message exceeds maximum length of ${maxMessageLength} characters`,
          });
        }
        return;
      }

      if (!allowMessage(socket.id || userId)) {
        if (typeof ack === "function") {
          ack({ ok: false, error: "Rate limit exceeded; slow down" });
        }
        return;
      }

      const room = getDirectMessageRoom(userId, recipientId);
      if (!joinedRooms.has(room)) {
        try {
          const access = await canMessage(userId, recipientId);
          if (!access.ok) {
            if (typeof ack === "function") ack(access);
            return;
          }
        } catch (err) {
          logger.error(
            { userId, recipientId, err: { name: err.name, message: err.message } },
            "[/dm] Authorization check failed",
          );
          if (typeof ack === "function") {
            ack({ ok: false, error: "Internal error" });
          }
          return;
        }
      }

      const payload = {
        senderId: userId,
        recipientId,
        content: trimmed,
        sentAt: new Date().toISOString(),
      };
      dmNs.to(room).emit("message:new", payload);
      if (typeof ack === "function") ack({ ok: true, data: payload });
    });

    socket.on("typing:start", ({ recipientId } = {}) => {
      if (!recipientId || !allowTyping(socket.id || userId)) return;
      const room = getDirectMessageRoom(userId, recipientId);
      if (!joinedRooms.has(room)) return;
      socket.to(room).emit("typing:start", { userId });
    });

    socket.on("typing:stop", ({ recipientId } = {}) => {
      if (!recipientId || !allowTyping(socket.id || userId)) return;
      const room = getDirectMessageRoom(userId, recipientId);
      if (!joinedRooms.has(room)) return;
      socket.to(room).emit("typing:stop", { userId });
    });

    socket.on("disconnect", () => {
      joinedRooms.clear();
    });
  });

  return dmNs;
}

registerDirectMessageNamespace.getDirectMessageRoom = getDirectMessageRoom;

module.exports = registerDirectMessageNamespace;
