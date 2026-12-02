// A timeout or client cancellation does not prove that a mutation rolled back.
// Retain its payload/idempotency key until the server confirms the outcome.
export const isDefinitiveRequestError = error =>
  Number.isInteger(error?.status) && error.status >= 400 && error.status < 500 &&
  error.status !== 408 && error.status !== 499;
