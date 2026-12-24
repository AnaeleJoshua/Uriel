/**
 * All event name constants used across modules.
 * Centralised here to prevent typos and enable discoverability.
 */
module.exports = Object.freeze({
  // Auth
  USER_REGISTERED: 'user.registered',
  USER_LOGIN: 'user.login',
  PASSWORD_RESET_REQUESTED: 'user.password_reset_requested',

  // Users
  USER_UPDATED: 'user.updated',
  USER_DEACTIVATED: 'user.deactivated',

  // Organisations
  ORG_CREATED: 'organisation.created',
  ORG_UPDATED: 'organisation.updated',

  // Memberships
  MEMBER_ADDED: 'membership.added',
  MEMBER_REMOVED: 'membership.removed',
  MEMBER_ROLE_CHANGED: 'membership.role_changed',

  // Projects
  PROJECT_CREATED: 'project.created',
  PROJECT_UPDATED: 'project.updated',
  PROJECT_ARCHIVED: 'project.archived',
  PROJECT_DELETED: 'project.deleted',

  // Tasks
  TASK_CREATED: 'task.created',
  TASK_UPDATED: 'task.updated',
  TASK_ASSIGNED: 'task.assigned',
  TASK_COMPLETED: 'task.completed',
  TASK_DELETED: 'task.deleted',

  // Chat (future)
  MESSAGE_SENT: 'message.sent',
  MESSAGE_EDITED: 'message.edited',
  MESSAGE_DELETED: 'message.deleted',

  // Notifications
  NOTIFICATION_CREATED: 'notification.created',
});
