/**
 * An error whose message is safe to show to API clients.
 * `fatal` tells the Map phase to stop at once: retrying other files cannot
 * help when, for example, the API key is wrong.
 */
export class AppError extends Error {
  constructor(status, code, message, { fatal = false, cause } = {}) {
    super(message, { cause });
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.fatal = fatal;
  }
}
