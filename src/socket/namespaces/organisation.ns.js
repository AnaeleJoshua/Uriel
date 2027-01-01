const defaultLogger = require("../../config/logger");

function registerOrganisationNamespace(
  io,
  { socketAuth, presence, membershipRepository, logger = defaultLogger } = {},
) {
  const orgNs = io.of("/org");
  if (socketAuth) {
    orgNs.use(socketAuth);
  }

  orgNs.on("connection", (socket) => {
    const userId = socket.user?.userId;
    const joinedOrgs = new Set();

    socket.on("join:org", async ({ orgId } = {}, ack) => {
      if (!orgId) {
        if (typeof ack === "function") ack({ ok: false, error: "orgId required" });
        return;
      }

      if (membershipRepository) {
        try {
          const membership = await membershipRepository.findMembership(
            userId,
            orgId,
          );
          if (!membership) {
            if (typeof ack === "function") {
              ack({ ok: false, error: "Not a member of this organisation" });
            }
            return;
          }
        } catch (err) {
          logger.error(
            { orgId, userId, err: { name: err.name, message: err.message } },
            "[/org] Membership check failed",
          );
          if (typeof ack === "function") ack({ ok: false, error: "Internal error" });
          return;
        }
      }

      await socket.join(`org:${orgId}`);
      joinedOrgs.add(orgId);
      const result = presence
        ? await presence.setOnline(userId, socket.id)
        : { wentOnline: true };
      if (!result || result.wentOnline !== false) {
        socket.to(`org:${orgId}`).emit("presence:online", { userId, orgId });
      }
      if (typeof ack === "function") ack({ ok: true });
    });

    socket.on("leave:org", async ({ orgId } = {}) => {
      if (!orgId) return;
      await socket.leave(`org:${orgId}`);
      await socket.leave(`org:${orgId}:chat`);
      joinedOrgs.delete(orgId);
      const stillOnline = presence ? await presence.isOnline(userId) : false;
      if (!stillOnline) {
        socket.to(`org:${orgId}`).emit("presence:offline", { userId, orgId });
      }
    });

    socket.on("join:org:chat", async ({ orgId } = {}) => {
      if (!orgId || !joinedOrgs.has(orgId)) return;
      await socket.join(`org:${orgId}:chat`);
    });

    socket.on("typing:start", ({ orgId } = {}) => {
      if (!orgId || !joinedOrgs.has(orgId)) return;
      socket.to(`org:${orgId}:chat`).emit("typing:start", { userId, orgId });
    });

    socket.on("typing:stop", ({ orgId } = {}) => {
      if (!orgId || !joinedOrgs.has(orgId)) return;
      socket.to(`org:${orgId}:chat`).emit("typing:stop", { userId, orgId });
    });

    socket.on("heartbeat", async () => {
      if (presence) await presence.heartbeat(userId, socket.id);
    });

    socket.on("disconnect", async () => {
      const result = presence
        ? await presence.setOffline(userId, socket.id)
        : { wentOffline: true };
      if (!result || result.wentOffline !== false) {
        for (const orgId of joinedOrgs) {
          socket.to(`org:${orgId}`).emit("presence:offline", { userId, orgId });
        }
      }
      joinedOrgs.clear();
    });
  });

  return orgNs;
}

module.exports = registerOrganisationNamespace;
