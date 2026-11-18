// Installs the TypeScript/JSX hook for `node --test`. See hook.mjs.
import { register } from "node:module";
register("./hook.mjs", import.meta.url);
