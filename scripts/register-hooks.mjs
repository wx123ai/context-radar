// Registered via `node --import` before the test file loads.
import { register } from 'node:module';

register('./test-hooks.mjs', import.meta.url);
