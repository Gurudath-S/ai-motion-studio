import { crc32, deflateSync } from "node:zlib";

function chunk(type: string, data: Buffer) {
  const payload = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const result = Buffer.alloc(payload.length + 8);
  result.writeUInt32BE(data.length);
  payload.copy(result, 4);
  result.writeUInt32BE(crc32(payload), payload.length + 4);
  return result;
}

export function grayPng(
  width: number,
  height: number,
  value: number,
  alpha?: number,
) {
  const channels = alpha === undefined ? 3 : 4;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = channels === 3 ? 2 : 6;
  const stride = width * channels + 1,
    rows = Buffer.alloc(stride * height, value);
  for (let row = 0; row < height; row++) {
    rows[row * stride] = 0;
    if (alpha !== undefined)
      for (let x = 0; x < width; x++) rows[row * stride + x * 4 + 4] = alpha;
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export const environment = {
  browser: "test",
  renderer: "test",
  vendor: "test",
  webgl: "2",
  maxSamples: 4,
};
