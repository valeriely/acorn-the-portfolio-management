// Lets `node --test` load app modules that import siblings without an
// extension ("./validate"), the way Next resolves them: tries ".ts", then
// "/index.ts". Only relative imports; packages resolve as usual.
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (error?.code !== "ERR_MODULE_NOT_FOUND" || !specifier.startsWith(".")) throw error;
      for (const suffix of [".ts", "/index.ts"]) {
        try {
          return next(specifier + suffix, context);
        } catch {
          /* try the next one */
        }
      }
      throw error;
    }
  },
});
