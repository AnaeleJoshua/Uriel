const eventBus = require("../eventBus");
const userEvents = require("./events");

eventBus.on(userEvents.USER_CREATED, (USER) => {
  console.log("USER created event received", USER.Id);
});

eventBus.on(userEvents.USER_UPDATED, (USER) => {
  console.log("USER account updated event received", USER.Id);
});

eventBus.on(userEvents.USER_ARCHIVED, (USER) => {
  console.log("USER archived event received", USER.Id);
});

eventBus.on(userEvents.AVATAR_UPLOADED, (USER) => {
  console.log("USER unarchived event received", USER.Id);
});

eventBus.on(userEvents.USER_DELETED, (USER) => {
  console.log("USER deleted event received", USER.Id);
});
