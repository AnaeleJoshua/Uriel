/**
 * Wraps an async route handler to catch errors and pass them to Express error handler.
 * Eliminates try/catch boilerplate in every controller method.
 *
 * @param {Function} fn - Async function (req, res, next)
 * @returns {Function} Express middleware
 */
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

module.exports = asyncHandler;
