const octet = () => String(Math.floor(Math.random() * 256));

/**
 * A random client address for `x-forwarded-for`. Better Auth allows 3 sign-ups an hour per IP; a /24
 * pool collided after a few runs in an hour (429 "Too many attempts"), 10.0.0.0/8 doesn't.
 */
export const freshClientIp = () => `10.${octet()}.${octet()}.${octet()}`;
