// Registers the extensionless resolve hook; see extensionless-resolve.mjs.
import { register } from 'node:module';
register('./extensionless-resolve.mjs', import.meta.url);
