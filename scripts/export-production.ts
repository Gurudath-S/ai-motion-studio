import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { presetRoot } from "./export/config.ts";
import { outputName } from "./export/video.ts";

const { values } = parseArgs({
  options: {
    resume: { type: "boolean" },
    gpu: { type: "string" },
    output: { type: "string" },
    video: { type: "string" },
  },
});
const npm = process.env.npm_execpath;
if (!npm) throw new Error("Use npm run export:production");
async function step(command: string, args: string[]) {
  const child = spawn(command, args, { stdio: "inherit", windowsHide: true });
  const [code] = await once(child, "exit");
  if (code !== 0)
    throw new Error("Production pipeline step failed: " + args.join(" "));
}
function script(file: string, args: string[] = []) {
  return step(process.execPath, [
    "--experimental-strip-types",
    "scripts/" + file + ".ts",
    ...args,
  ]);
}
const graphics = values.gpu ? ["--gpu", values.gpu] : [];
const output = [
  ...(values.output ? ["--output", values.output] : []),
  ...(values.video ? ["--video", values.video] : []),
];
await step(process.execPath, [npm, "run", "build"]);
await script("preflight", [...graphics, ...output]);
if (!values.resume)
  await script("render", ["--benchmark", ...graphics, ...output]);
await script("render", [
  ...graphics,
  ...output,
  ...(values.resume ? ["--resume"] : []),
]);
if (
  !values.resume ||
  !existsSync(
    join(
      values.output ?? presetRoot("production", values.video),
      outputName("master", values.video),
    ),
  )
)
  await script("encode", output);
await script("verify-video", ["--delivery", ...output]);
