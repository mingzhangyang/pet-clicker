/**
 * Name of the single global PetClicker Durable Object instance. It lives in its
 * own module so both the request router and the community data layer can reach
 * the object without importing each other.
 */
export const GLOBAL_OBJECT_NAME = 'global-v1';
