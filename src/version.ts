import pkg from '../package.json';

/**
 * Game Drop Application Version
 * 
 * Automatically reads from package.json ("version").
 */
export const APP_VERSION = `v${pkg.version}`;
