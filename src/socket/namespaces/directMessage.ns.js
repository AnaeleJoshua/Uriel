function getDirectMessageRoom(userA, userB) {
  return `dm:${[String(userA), String(userB)].sort().join(":")}`;
}

function registerDirectMessageNamespace(io, { socketAuth } = {}) {
  const dmNs = io.of("/dm");
  if (socketAuth) {
    dmNs.use(socketAuth);
  }

  dmNs.on("connection", (socket) => {
    const userId = socket.user?.userId;

    socket.on("join:dm", async ({ recipientId } = {}, ack) => {
      if (!recipientId) {
        if (typeof ack === "function") {
          ack({ ok: false, error: "recipientId required" });
        }
        return;
      }

      const room = getDirectMessageRoom(userId, recipientId);
      await socket.join(room);
      if (typeof ack === "function") ack({ ok: true, room });
    });

    socket.on("leave:dm", async ({ recipientId } = {}) => {
      if (!recipientId) return;
      await socket.leave(getDirectMessageRoom(userId, recipientId));
    });

    socket.on("message:send", ({ recipientId, content } = {}, ack) => {
      if (!recipientId || typeof content !== "string" || !content.trim()) {
        if (typeof ack === "function") {
          ack({ ok: false, error: "recipientId and content are required" });
        }
        return;
      }

      const room = getDirectMessageRoom(userId, recipientId);
      const payload = {
        senderId: userId,
        recipientId,
        content: content.trim(),
        sentAt: new Date().toISOString(),
      };
      dmNs.to(room).emit("message:new", payload);
      if (typeof ack === "function") ack({ ok: true, data: payload });
    });

    socket.on("typing:start", ({ recipientId } = {}) => {
      if (!recipientId) return;
      socket
        .to(getDirectMessageRoom(userId, recipientId))
        .emit("typing:start", { userId });
    });

    socket.on("typing:stop", ({ recipientId } = {}) => {
      if (!recipientId) return;
      socket
        .to(getDirectMessageRoom(userId, recipientId))
        .emit("typing:stop", { userId });
    });
  });

  return dmNs;
}

registerDirectMessageNamespace.getDirectMessageRoom = getDirectMessageRoom;

module.exports = registerDirectMessageNamespace;
