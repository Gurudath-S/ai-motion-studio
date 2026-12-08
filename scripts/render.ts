import { getRenderOptions } from "./export/config.ts";
import { runRender } from "./export/renderJob.ts";

await runRender(getRenderOptions(process.argv.slice(2)));
