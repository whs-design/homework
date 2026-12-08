// node scripts/measure-cover-study.mjs [directory of bookN.jpg source images]
// Without a directory, fetch the cover originals listed in the catalog.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { colors } from '../server/formats.mjs';
import { catalog } from '../public/cover-study-catalog.js';

function redPixel(r, g, b) {
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  if (max < 51 || delta / max < 0.3) return false;
  const sector = max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  const hue = (60 * sector + 360) % 360;
  return hue >= 345 || hue < 20;
}

const plateFolder=resolve(process.env.SCHOLARSPACE_DATA_DIR||'data','cover-study-plates');
await mkdir(plateFolder,{recursive:true,mode:0o700});
const plates = {};
for (const book of catalog) {
  let bytes;
  if (process.argv[2]) bytes = await readFile(join(process.argv[2], 'book' + book.no + '.jpg'));
  else {
    const response = await fetch(book.url, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(book.url + ' HTTP ' + response.status);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  const { data, info } = await sharp(bytes).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let red = 0, bright = 0, dark = 0;
  const families = new Map();
  for (let i = 0; i < data.length; i += info.channels) {
    const [r,g,b] = data.subarray(i,i+3);
    if (redPixel(r,g,b)) red++;
    const max = Math.max(r,g,b), delta = max - Math.min(r,g,b);
    const v = max / 255;
    if (v >= 0.8) bright++;
    if (v <= 0.35) dark++;
    let family;
    if (v <= 0.18) family = '黑';
    else if (delta/max < 0.18) family = v >= 0.85 ? '白及近白' : '灰';
    else {
      const sector = max === r ? (g-b)/delta : max === g ? (b-r)/delta+2 : (r-g)/delta+4;
      const h = (60*sector+360)%360;
      family = h < 20 || h >= 345 ? '红' : h < 48 ? '橙及棕' : h < 70 ? '黄' :
        h < 165 ? '绿' : h < 200 ? '青' : h < 260 ? '蓝' : h < 305 ? '紫' : '品红';
    }
    families.set(family, (families.get(family) || 0) + 1);
  }
  const { palette } = await colors(bytes);
  plates[book.id] = {
    width: info.width, height: info.height, red, bright, dark, pixels: info.width * info.height,
    families: [...families].sort((a,b) => b[1]-a[1]).slice(0,2),
    palette: palette.slice(0, 3), sha256: createHash('sha256').update(bytes).digest('hex'),
  };
  await writeFile(join(plateFolder,book.id+'.jpg'),bytes,{mode:0o600});
  console.log(book.title, red + '/' + plates[book.id].pixels);
}
await writeFile(new URL('../public/cover-study-plates.js', import.meta.url),
  '// Pixel measurements for the cited exhibition covers. Original images are stored separately.\nexport const plates = ' + JSON.stringify(plates, null, 2) + ';\n');
