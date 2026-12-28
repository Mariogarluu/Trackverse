/**
 * Benchmark ligero de ranking para `search-universal`.
 * Uso:
 *   node scripts/search-ranking-benchmark.mjs
 */

const ENDPOINT =
  'https://bnllyhqvtpwmlisigauc.supabase.co/functions/v1/search-universal';
const ANON_KEY = process.env.SUPABASE_ANON_KEY || '';

const CASES = [
  { query: 'Breaking Bad', types: ['show'], expectInclude: 'Breaking Bad' },
  { query: 'South Park', types: ['show'], expectInclude: 'South Park' },
  { query: 'The Simpsons', types: ['show'], expectInclude: 'Simpson' },
  { query: 'Friends', types: ['show'], expectInclude: 'Friends' },
  { query: 'El caballero oscuro', types: ['movie'], expectInclude: 'caballero oscuro' },
  { query: 'Interstellar', types: ['movie'], expectInclude: 'Interstellar' },
  { query: 'Jurassic World Rebirth', types: ['movie'], expectInclude: 'Jurassic' },
  { query: 'Once Upon a Time in Hollywood', types: ['movie'], expectInclude: 'Hollywood' },
  { query: 'Dune', types: ['movie'], expectInclude: 'Dune' },
  { query: 'Attack on Titan', types: ['anime'], expectInclude: 'Attack on Titan' },
  { query: 'Elden Ring', types: ['game'], expectInclude: 'Elden Ring' },
  { query: 'Berserk', types: ['manga'], expectInclude: 'Berserk' }
];

const EXTRA_RE = /(making of|behind the scenes|featurette|cómo se hizo|como se hizo)/i;

async function main() {
  let passed = 0;
  for (const c of CASES) {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(ANON_KEY ? { Authorization: `Bearer ${ANON_KEY}`, apikey: ANON_KEY } : {})
      },
      body: JSON.stringify({ query: c.query, types: c.types })
    });

    if (!res.ok) {
      console.log(`[FAIL] "${c.query}" -> HTTP ${res.status}`);
      continue;
    }

    const data = await res.json();
    const top = Array.isArray(data) ? data[0] : null;
    const title = top?.title || '(vacío)';
    const okTitle = title.toLowerCase().includes(c.expectInclude.toLowerCase());
    const notExtra = !EXTRA_RE.test(title);

    if (okTitle && notExtra) {
      passed++;
      console.log(`[OK]   "${c.query}" -> #1 "${title}" (${top.type})`);
    } else {
      console.log(`[FAIL] "${c.query}" -> #1 "${title}" (esperaba "${c.expectInclude}")`);
    }
  }

  console.log(`\nResultado: ${passed}/${CASES.length} consultas OK`);
  if (passed < CASES.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
