/** PBKDF2-SHA256 iterations. Files with fewer are refused. */
export const MIN_ITERATIONS = 600_000;

/** Minimum passphrase length enforced by the encrypt tools. */
export const MIN_PASSPHRASE_LENGTH = 8;

/** Lock the report this long after the app leaves the foreground. */
export const BACKGROUND_LOCK_MS = 3 * 60 * 1000;
