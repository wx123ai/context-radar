// Node module-customization hooks for the offline test harness:
// redirect '@forge/resolver' to the ESM shim in ./stubs/forge-resolver.mjs.
import { fileURLToPath } from 'node:url';

export async function resolve(specifier, context, nextResolve) {
  if (specifier === '@forge/resolver') {
    return {
      url: new URL('./stubs/forge-resolver.mjs', import.meta.url).href,
      shortCircuit: true,
    };
  }
  return nextResolve(specifier, context);
}
