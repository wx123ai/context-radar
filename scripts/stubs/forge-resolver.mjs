// ESM re-export shim for the CJS-only @forge/resolver package.
// Plain Node ESM gives `import Resolver from '@forge/resolver'` the whole
// module.exports object, not the class; Forge's bundler unwraps `.default`.
// This shim exists only so scripts/test-resolver.mjs can import the real
// resolver file under Node. It is not used by the Forge runtime.
import pkg from '../../node_modules/@forge/resolver/out/index.js';

export default pkg.default;
export const makeResolver = pkg.makeResolver;
