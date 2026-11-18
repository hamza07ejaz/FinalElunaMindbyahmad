/**
 * Lets `node --test` run the app's TypeScript and JSX directly.
 *
 * Node can strip types on its own but cannot compile JSX, and the app's imports
 * are written the way Next.js resolves them (no extension, and CSS imported
 * from components). This hook fills those three gaps and nothing else, so a
 * test runs against exactly the source that ships — no build step, no second
 * copy of the code to drift out of date.
 */
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, resolve as resolvePath } from "node:path";
import ts from "typescript";

const CODE = /\.(ts|tsx|mts|cts)$/;
const STYLE = /\.(css|scss|sass)$/;

/** Next.js lets an import leave the extension off; Node does not. */
function withExtension(path) {
  if (existsSync(path) && statSync(path).isFile()) return path;
  for (const ext of [".ts", ".tsx", ".mts", ".js", ".mjs", ".jsx"]) {
    if (existsSync(path + ext)) return path + ext;
  }
  for (const ext of [".ts", ".tsx", ".js"]) {
    const index = resolvePath(path, "index" + ext);
    if (existsSync(index)) return index;
  }
  return null;
}

export async function resolve(specifier, context, next) {
  // A stylesheet has no meaning outside the browser; hand back a stub URL that
  // load() below turns into an empty module.
  if (STYLE.test(specifier)) return { url: "node:style-stub", shortCircuit: true, format: "module" };

  if (specifier.startsWith(".") || specifier.startsWith("/")) {
    const base = context.parentURL ? dirname(fileURLToPath(context.parentURL)) : process.cwd();
    const found = withExtension(resolvePath(base, specifier));
    if (found) return { url: pathToFileURL(found).href, shortCircuit: true, format: "module" };
  }
  return next(specifier, context);
}

export async function load(url, context, next) {
  if (url === "node:style-stub") return { format: "module", source: "export default {};", shortCircuit: true };

  if (CODE.test(url)) {
    const path = fileURLToPath(url);
    const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
      fileName: path,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.ReactJSX,
        // Keeps `import type` and erased imports from becoming runtime requires.
        verbatimModuleSyntax: false,
        esModuleInterop: true,
      },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  }
  return next(url, context);
}
