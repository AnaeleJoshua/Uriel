const { EventEmitter } = require("events");
const logger = require("../../config/logger");

class EventBus extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(50);
  }

  emit(eventName, payload) {
    logger.debug({ eventName }, "Domain event emitted");
    return super.emit(eventName, payload);
  }
}

module.exports = new EventBus();
