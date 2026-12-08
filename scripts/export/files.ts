import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm, statfs } from "node:fs/promises";
import { dirname } from "node:path";

export async function atomicWrite(file: string, data: string | Uint8Array) {
  await mkdir(dirname(file), { recursive: true });
  const part = file + "." + randomUUID() + ".tmp";
  try {
    const handle = await open(part, "wx");
    try {
      await handle.writeFile(data);
    } finally {
      await handle.close();
    }
    await rename(part, file);
  } finally {
    await rm(part, { force: true });
  }
}
export const writeJson = (file: string, data: unknown) =>
  atomicWrite(file, JSON.stringify(data, null, 2) + "\n");
export const exists = (error: unknown, code = "ENOENT") =>
  (error as NodeJS.ErrnoException)?.code === code;

export async function diskFree(path: string) {
  const { bavail, bsize } = await statfs(path);
  return bavail * bsize;
}

/** Hold one writer per output directory, including across resume invocations. */
export async function lockJob(file: string) {
  await mkdir(dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const handle = await open(file, "wx");
      try {
        await handle.writeFile(String(process.pid));
      } finally {
        await handle.close();
      }
      return () => rm(file, { force: true });
    } catch (error) {
      if (!exists(error, "EEXIST") || attempt) throw error;
      const recovery = file + ".recovery";
      const guard = await open(recovery, "wx");
      try {
        const content = await readFile(file, "utf8").catch((error) => {
          if (exists(error)) return;
          throw error;
        });
        if (content === undefined) continue;
        const pid = Number(content);
        if (!Number.isSafeInteger(pid) || pid < 1)
          throw new Error("Another process is initializing the output lock", {
            cause: error,
          });
        try {
          process.kill(pid, 0);
        } catch (probe) {
          if (exists(probe, "ESRCH")) {
            await rm(file, { force: true });
            continue;
          }
          throw probe;
        }
        throw new Error(`Output is locked by process ${pid}`, { cause: error });
      } finally {
        await guard.close();
        await rm(recovery, { force: true });
      }
    }
  }
  throw new Error("Could not acquire render lock");
}
