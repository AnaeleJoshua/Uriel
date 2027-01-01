const defaultLogger = require("../../config/logger");
const { ORG_MANAGEMENT } = require("../../shared/constants/roles");

function registerProjectNamespace(
  io,
  {
    socketAuth,
    projectMemberRepository,
    projectRepository,
    membershipRepository,
    logger = defaultLogger,
  } = {},
) {
  const projectNs = io.of("/project");
  if (socketAuth) {
    projectNs.use(socketAuth);
  }

  projectNs.on("connection", (socket) => {
    const userId = socket.user?.userId;
    const joinedProjects = new Set();

    socket.on("join:project", async ({ projectId } = {}, ack) => {
      if (!projectId) {
        if (typeof ack === "function") {
          ack({ ok: false, error: "projectId required" });
        }
        return;
      }

      if (projectMemberRepository) {
        try {
          const member = await projectMemberRepository.findOne({
            projectId,
            userId,
            isActive: true,
          });
          if (!member) {
            let allowedViaOrgAdmin = false;
            if (projectRepository && membershipRepository) {
              const project = await projectRepository.findById(projectId, {
                attributes: ["projectId", "organisationId"],
              });
              if (project?.organisationId) {
                const orgMembership = await membershipRepository.findMembership(
                  userId,
                  project.organisationId,
                );
                allowedViaOrgAdmin =
                  Boolean(orgMembership) &&
                  ORG_MANAGEMENT.includes(orgMembership.role);
              }
            }
            if (!allowedViaOrgAdmin) {
              if (typeof ack === "function") {
                ack({ ok: false, error: "Not a member of this project" });
              }
              return;
            }
          }
        } catch (err) {
          logger.error(
            { projectId, userId, err: { name: err.name, message: err.message } },
            "[/project] Membership check failed",
          );
          if (typeof ack === "function") {
            ack({ ok: false, error: "Internal error" });
          }
          return;
        }
      }

      await socket.join(`project:${projectId}`);
      joinedProjects.add(projectId);
      if (typeof ack === "function") ack({ ok: true });
    });

    socket.on("leave:project", async ({ projectId } = {}) => {
      if (!projectId) return;
      await socket.leave(`project:${projectId}`);
      await socket.leave(`project:${projectId}:chat`);
      joinedProjects.delete(projectId);
    });

    socket.on("join:project:chat", async ({ projectId } = {}) => {
      if (!projectId || !joinedProjects.has(projectId)) return;
      await socket.join(`project:${projectId}:chat`);
    });

    socket.on("typing:start", ({ projectId } = {}) => {
      if (!projectId || !joinedProjects.has(projectId)) return;
      socket
        .to(`project:${projectId}:chat`)
        .emit("typing:start", { userId, projectId });
    });

    socket.on("typing:stop", ({ projectId } = {}) => {
      if (!projectId || !joinedProjects.has(projectId)) return;
      socket
        .to(`project:${projectId}:chat`)
        .emit("typing:stop", { userId, projectId });
    });

    socket.on("disconnect", () => {
      joinedProjects.clear();
    });
  });

  return projectNs;
}

module.exports = registerProjectNamespace;
