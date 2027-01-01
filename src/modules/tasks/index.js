const TaskRepository = require("./task.repository");
const TaskAssignmentRepository = require("./taskAssignment.repository");
const TaskService = require("./task.service");
const TaskController = require("./task.controller");
const createTaskRoutes = require("./task.routes");
const { registerTaskListeners } = require("./task.listeners");

function createTaskModule({
  models,
  sequelize,
  eventBus,
  cache,
  logger,
  isAuthenticated,
  projectRepository,
  userRepository,
  taskRepository,
  taskAssignmentRepository,
  queueManager,
  getQueueManager,
  io,
  getIo,
}) {
  const repository = taskRepository || new TaskRepository(models);
  const assignmentRepository =
    taskAssignmentRepository || new TaskAssignmentRepository(models);
  const service = new TaskService({
    taskRepository: repository,
    taskAssignmentRepository: assignmentRepository,
    projectRepository,
    userRepository,
    sequelize,
    eventBus,
  });
  const controller = new TaskController(service);
  const router = createTaskRoutes(controller, { isAuthenticated });

  return {
    router,
    service,
    controller,
    repository,
    assignmentRepository,
    registerListeners: () =>
      registerTaskListeners({
        eventBus,
        cache,
        logger,
        queueManager,
        getQueueManager,
        io,
        getIo,
      }),
  };
}

module.exports = createTaskModule;
