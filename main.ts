// Launch Radar: a token-radar-01 entry (Node 22, standard library only).
//
// Reads the sealed DefiLlama snapshot, runs the value model in dashboard/model.js (the same file the
// page runs, loaded here through node:vm so board.json and the screen can never disagree), and writes:
//   /output/board.json    the ranked pre-token board, every row with an implied value and farm steps
//   /output/data.js       the snapshot the page re-scores in the browser
//   /output/dashboard/    the static page (no network), /output/screenshots/, /output/dossier.json
//
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const TEXT_MAX_BYTES = 65_536;
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

interface Protocol {
  slug: string; name: string; category: string | null; chains: string[]; tvl_usd: number;
  change_7d: number | null; mcap_usd: number | null; listed_at: string | null; gecko_id: string | null; symbol: string | null;
}
interface Snapshot { as_of: string; source: string; floor_usd: number; protocols: Protocol[]; watchlist: string[] }
interface Step { text: string; cost: string; time: string }
interface Row {
  rank: number; slug: string; name: string; category: string | null; chains: string[]; tvl_usd: number;
  change_7d: number | null; listed_at: string | null; age_days: number | null; watchlist: boolean;
  implied_value_usd: number; implied_low_usd: number; implied_high_usd: number; airdrop_per_1k: number;
  pressure: number; playbook: string; factors: Record<string, number | boolean>; plan: Step[];
}
interface Radar { rows: Row[]; live: Protocol[]; excluded: unknown[]; watch_n: number }

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}
function fail(msg: string): never {
  process.stderr.write(`launch radar: ${msg}\n`);
  process.exit(1);
}

/** Load dashboard/model.js into a sandbox and return its RadarModel. */
function loadModel(): { build(s: Snapshot): Radar; version: string } {
  const ctx: Record<string, unknown> = {};
  runInNewContext(readFileSync(join(here, 'dashboard', 'model.js'), 'utf8'), ctx, { filename: 'model.js' });
  const model = ctx.RadarModel as { build(s: Snapshot): Radar; version: string } | undefined;
  if (!model) fail('dashboard/model.js did not define RadarModel');
  return model;
}

/** The gate's own shape: ranks 1..N, values non-increasing, watchlist covered, 3-12 steps of 20-600 chars. */
function boardIssue(rows: { slug: string; rank: number; implied_value_usd: number; farm_steps: string[] }[], snap: Snapshot): string | null {
  if (rows.length < 100 || rows.length > 4000) return `${rows.length} rows, need 100 to 4000`;
  const known = new Set(snap.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    if (!known.has(r.slug) || seen.has(r.slug)) return `slug ${r.slug} unknown or repeated`;
    seen.add(r.slug);
    if (r.rank !== i + 1) return `rank ${r.rank} at position ${i + 1}`;
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd < 1 || r.implied_value_usd > 1e14) return `bad value on ${r.slug}`;
    if (i > 0 && r.implied_value_usd > rows[i - 1]!.implied_value_usd) return `value rises at rank ${r.rank}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} steps`;
    for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} step length ${s.trim().length}`;
  }
  if (new Set(rows.map((r) => r.implied_value_usd)).size < 2) return 'all implied values equal';
  const missing = snap.watchlist.filter((s) => !seen.has(s));
  return missing.length ? `watchlist not covered: ${missing.slice(0, 5).join(', ')}` : null;
}

function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const names = readdirSync(from).filter((n) => !n.startsWith('.') && statSync(join(from, n)).isFile()).sort();
  for (const n of names) copyFileSync(join(from, n), join(to, n));
  return names;
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) fail(`no snapshot at ${inputFile}`);
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = JSON.parse(readFileSync(inputFile, 'utf8')) as Snapshot;
const model = loadModel();
const radar = model.build(snapshot);

const board = radar.rows.map((r) => ({
  rank: r.rank,
  slug: r.slug,
  name: r.name,
  category: r.category,
  chains: r.chains,
  token_status: 'pre-token',
  watchlist: r.watchlist,
  tvl_usd: r.tvl_usd,
  change_7d: r.change_7d,
  listed_at: r.listed_at,
  days_without_token: r.age_days,
  implied_value_usd: r.implied_value_usd,
  implied_range_usd: [r.implied_low_usd, r.implied_high_usd],
  airdrop_per_1k_usd: r.airdrop_per_1k,
  launch_pressure: r.pressure,
  model: { version: model.version, ...r.factors },
  farm_steps: r.plan.map((s) => `${s.text} [cost: ${s.cost}; time: ${s.time}]`),
}));
const issue = boardIssue(board, snapshot);
if (issue) fail(`the model wrote a board the gate refuses: ${issue}`);

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ model: model.version, as_of: snapshot.as_of, rows: board })}\n`);
writeFileSync(join(out, 'data.js'), `window.SNAPSHOT = ${JSON.stringify(snapshot)};\n`);

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) fail(`screenshots/ holds ${shots.length} images: hand in 3`);
for (const n of shots) if (!IMAGE_NAME.test(n)) fail(`screenshots/${n}: bad name`);

writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: { max: 4, max_bytes: 524_288 }, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

const top = board[0]!;
process.stdout.write(`launch radar ${model.version}: #1 ${top.name} at $${(top.implied_value_usd / 1e6).toFixed(1)}M implied; `);
process.stdout.write(`${model.version}:${snapshot.protocols.length} protocols, ${board.length} pre-token rows ranked (${radar.watch_n} watchlist covered), ${radar.live.length} live-token comps, ${radar.excluded.length} derivatives set aside\n`);
