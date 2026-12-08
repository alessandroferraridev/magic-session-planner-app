#!/usr/bin/env node
/**
 * Format art build script (docs: design.md, "Card art sourcing").
 *
 * Reads the curated artwork per catalogue format from curation.json, asks
 * Scryfall once for each printing (card id, artist, set, `art_crop`),
 * downloads the crop, resizes it to the tile size as WebP into
 * assets/format-art/, keeps the credits in credits.json and writes
 * src/features/hosting/format-art.generated.ts.
 * The app bundles the images and never contacts Scryfall or Wizards.
 *
 * It also measures the tile scrim: the worst-case contrast of the tile text
 * over the lightest pixel of the text area of every artwork.
 *
 * Usage: npm run format-art            (all formats)
 *        npm run format-art -- modern  (only the named formats)
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = join(root, 'assets', 'format-art');
const generated = join(root, 'src', 'features', 'hosting', 'format-art.generated.ts');
const WIDTH = 600;
const HEIGHT = 440;
// Scryfall asks for a descriptive User-Agent, an Accept header and 50-100 ms between requests.
const HEADERS = {
  'User-Agent': 'MagicSessionPlanner-FormatArt/1.0 (build script; bundled tile art)',
  Accept: 'application/json;q=0.9,*/*;q=0.8',
};

/** Scrim alpha by vertical position (0 top, 1 bottom); keep in sync with FormatArtTile. */
export const SCRIM_STOPS = [
  [0, 0],
  [0.3, 0.5],
  [0.5, 0.88],
  [1, 0.94],
];
const SCRIM_RGB = [11, 10, 26];
const TEXT = { text: '#F4F2FF', onHeroMuted: '#CFC6F2' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function alphaAt(y) {
  for (let i = 1; i < SCRIM_STOPS.length; i++) {
    const [y0, a0] = SCRIM_STOPS[i - 1];
    const [y1, a1] = SCRIM_STOPS[i];
    if (y <= y1) return a0 + ((a1 - a0) * (y - y0)) / (y1 - y0);
  }
  return SCRIM_STOPS.at(-1)[1];
}

const channel = (c) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const contrast = (a, b) => {
  const [hi, lo] = [a, b].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Lightest blended pixel in the text area (lower half) and the resulting contrasts. */
async function measureScrim(webp) {
  const { data, info } = await sharp(webp).raw().toBuffer({ resolveWithObject: true });
  let worst = 0;
  for (let y = Math.floor(info.height / 2); y < info.height; y++) {
    const a = alphaAt(y / (info.height - 1));
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * info.channels;
      const px = [0, 1, 2].map((c) => data[i + c] * (1 - a) + SCRIM_RGB[c] * a);
      worst = Math.max(worst, luminance(px));
    }
  }
  return Object.fromEntries(
    Object.entries(TEXT).map(([k, hex]) => [k, contrast(luminance(hexRgb(hex)), worst)]),
  );
}

async function fetchCard({ card, set }) {
  const url = new URL('https://api.scryfall.com/cards/named');
  url.searchParams.set('exact', card);
  if (set) url.searchParams.set('set', set);
  let res = await fetch(url, { headers: HEADERS });
  // Too many requests: back off once, as Scryfall asks.
  if (res.status === 429) {
    await sleep(2000);
    res = await fetch(url, { headers: HEADERS });
  }
  if (!res.ok) throw new Error(`${card} (${set}): Scryfall ${res.status}`);
  const json = await res.json();
  const face = json.image_uris ? json : json.card_faces?.[0];
  if (!face?.image_uris?.art_crop) throw new Error(`${card}: no art_crop`);
  return {
    scryfallId: json.id,
    card: json.name,
    set: json.set.toUpperCase(),
    setName: json.set_name,
    artist: face.artist ?? json.artist,
    artCrop: face.image_uris.art_crop,
  };
}

async function main() {
  const curation = JSON.parse(
    await readFile(join(dirname(fileURLToPath(import.meta.url)), 'curation.json'), 'utf8'),
  );
  delete curation._comment;
  const only = process.argv.slice(2);
  await mkdir(outDir, { recursive: true });

  const creditsFile = join(dirname(fileURLToPath(import.meta.url)), 'credits.json');
  const existing = JSON.parse(await readFile(creditsFile, 'utf8').catch(() => '{}'));
  const entries = {};
  const failures = [];
  let worst = { text: Infinity, onHeroMuted: Infinity };
  for (const [code, pick] of Object.entries(curation)) {
    if (only.length && !only.includes(code)) {
      if (existing[code]) entries[code] = existing[code];
      continue;
    }
    let meta;
    try {
      meta = await fetchCard(pick);
    } catch (err) {
      failures.push(`${code}: ${err.message}`);
      if (existing[code]) entries[code] = existing[code];
      continue;
    } finally {
      await sleep(250);
    }
    const img = await fetch(meta.artCrop, { headers: { 'User-Agent': HEADERS['User-Agent'] } });
    if (!img.ok) throw new Error(`${code}: image ${img.status}`);
    const webp = await sharp(Buffer.from(await img.arrayBuffer()))
      .resize(WIDTH, HEIGHT, { fit: 'cover', position: 'attention' })
      .webp({ quality: 70 })
      .toBuffer();
    await writeFile(join(outDir, `${code}.webp`), webp);
    const scrim = await measureScrim(webp);
    worst = {
      text: Math.min(worst.text, scrim.text),
      onHeroMuted: Math.min(worst.onHeroMuted, scrim.onHeroMuted),
    };
    const { artCrop: _drop, ...rest } = meta;
    entries[code] = rest;
    console.log(
      `${code.padEnd(24)} ${meta.card} (${meta.set}) · ${meta.artist} · ${(webp.length / 1024).toFixed(0)} KB · scrim ${scrim.text.toFixed(1)}:1 / ${scrim.onHeroMuted.toFixed(1)}:1`,
    );
    await sleep(250);
  }

  await writeFile(creditsFile, JSON.stringify(entries, null, 2) + '\n');
  const lines = Object.entries(entries).map(
    ([code, e]) =>
      `  '${code}': { image: require('../../../assets/format-art/${code}.webp'), ${JSON.stringify(e)
        .slice(1, -1)
        .replace(/"([a-zA-Z]+)":/g, '$1: ')} },`,
  );
  const source = `// Generated by scripts/format-art/build.mjs from scripts/format-art/curation.json. Do not edit.
// Artwork © Wizards of the Coast, credited to the artist; shown under the Fan Content Policy.
import type { ImageSourcePropType } from 'react-native';

export interface FormatArt {
  image: ImageSourcePropType;
  scryfallId: string;
  card: string;
  set: string;
  setName: string;
  artist: string;
}

export const FORMAT_ART: Record<string, FormatArt> = {
${lines.join('\n')}
};
`;
  const config = (await prettier.resolveConfig(generated)) ?? {};
  await writeFile(generated, await prettier.format(source, { ...config, filepath: generated }));
  if (failures.length) {
    console.error(`\nFailed (fix curation.json or retry later):\n${failures.join('\n')}`);
    process.exitCode = 1;
  }
  if (Number.isFinite(worst.text)) {
    console.log(
      `\nWorst scrim contrast: name ${worst.text.toFixed(2)}:1, hint/credit ${worst.onHeroMuted.toFixed(2)}:1`,
    );
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
