/**
 * Wraps an Express 4 async route/middleware handler so rejected promises
 * forward cleanly to Express's central error middleware.
 */
export function asyncHandler(fn) {
  return function wrappedRoute(req, res, next) {
    return Promise.resolve(fn(req, res, next)).catch(next);
  };
}
