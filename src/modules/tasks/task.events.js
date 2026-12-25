const TASK_EVENTS = Object.freeze({
  CREATED: "task.created",
  UPDATED: "task.updated",
  STATUS_CHANGED: "task.status_changed",
  ASSIGNED: "task.assigned",
  UNASSIGNED: "task.unassigned",
  COMPLETED: "task.completed",
  DELETED: "task.deleted",
});

module.exports = TASK_EVENTS;
