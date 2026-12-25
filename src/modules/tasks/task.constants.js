const TASK_STATUS = Object.freeze({
  TODO: "todo",
  IN_PROGRESS: "in_progress",
  DONE: "done",
});

const TASK_STATUS_VALUES = Object.freeze(Object.values(TASK_STATUS));

module.exports = {
  TASK_STATUS,
  TASK_STATUS_VALUES,
};
