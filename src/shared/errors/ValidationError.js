const AppError = require('./AppError');

class ValidationError extends AppError {
  constructor(message = 'Validation failed', details = []) {
    super(message, 422);
    this.details = details;
  }
}

module.exports = ValidationError;
