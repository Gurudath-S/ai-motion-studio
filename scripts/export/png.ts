import { crc32, inflateSync } from "node:zlib";
import { createHash } from "node:crypto";

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const tag = "motion-render\0";

function chunk(type: string, data: Buffer) {
  const payload = Buffer.concat([Buffer.from(type), data]);
  const result = Buffer.alloc(payload.length + 8);
  result.writeUInt32BE(data.length);
  payload.copy(result, 4);
  result.writeUInt32BE(crc32(payload), payload.length + 4);
  return result;
}

export function sealPng(png: Buffer, fingerprint: string, index: number) {
  // The private metadata does not change the canvas pixels.
  return Buffer.concat([
    png.subarray(0, -12),
    chunk("tEXt", Buffer.from(tag + fingerprint + ":" + index)),
    png.subarray(-12),
  ]);
}

export function validatePng(
  png: Buffer,
  width: number,
  height: number,
  stamp?: string,
) {
  if (png.length < 45 || !png.subarray(0, 8).equals(signature))
    throw new Error("Invalid PNG signature");
  const compressed: Buffer[] = [];
  let offset = 8,
    ended = false,
    tagged = false;
  let channels = 3;
  while (offset + 12 <= png.length) {
    const length = png.readUInt32BE(offset),
      end = offset + 8 + length;
    if (end + 4 > png.length) throw new Error("Truncated PNG chunk");
    const type = png.toString("ascii", offset + 4, offset + 8);
    if (crc32(png.subarray(offset + 4, end)) !== png.readUInt32BE(end))
      throw new Error("PNG CRC mismatch");
    const data = png.subarray(offset + 8, end);
    if (
      offset === 8 &&
      (type !== "IHDR" ||
        length !== 13 ||
        data.readUInt32BE(0) !== width ||
        data.readUInt32BE(4) !== height ||
        data[8] !== 8 ||
        (data[9] !== 2 && data[9] !== 6) ||
        data[10] !== 0 ||
        data[11] !== 0 ||
        data[12] !== 0)
    )
      throw new Error(`Expected opaque 8-bit RGB PNG at ${width} × ${height}`);
    if (type === "IHDR" && data[9] === 6) channels = 4;
    if (type === "IDAT") compressed.push(data);
    if (
      type === "tEXt" &&
      stamp !== undefined &&
      data.toString("utf8") === tag + stamp
    )
      tagged = true;
    offset = end + 4;
    if (type === "IEND") {
      ended = length === 0;
      break;
    }
  }
  if (
    !ended ||
    offset !== png.length ||
    !compressed.length ||
    (stamp !== undefined && !tagged)
  )
    throw new Error("PNG is incomplete or belongs to another frame or render");
  const stride = width * channels + 1;
  const samples = inflateSync(Buffer.concat(compressed), {
    maxOutputLength: stride * height,
  });
  if (samples.length !== stride * height)
    throw new Error("PNG has invalid scanline data");
  for (let row = 0; row < height; row++) {
    const offset = row * stride,
      filter = samples[offset]!;
    if (filter > 4) throw new Error("PNG has an invalid row filter");
    if (channels !== 4) continue;
    // Check opacity without decoding the RGB channels. All previously decoded alpha values must be 255.
    const up = row === 0 ? 0 : 255;
    const first = 255 - [0, 0, up, up >> 1, up][filter]!;
    const rest = 255 - [0, 255, up, (255 + up) >> 1, 255][filter]!;
    if (samples[offset + 4] !== first)
      throw new Error("PNG contains transparent pixels");
    for (let x = 1; x < width; x++)
      if (samples[offset + 4 + x * 4] !== rest)
        throw new Error("PNG contains transparent pixels");
  }
  return {
    bytes: png.length,
    sha256: createHash("sha256").update(png).digest("hex"),
  };
}
