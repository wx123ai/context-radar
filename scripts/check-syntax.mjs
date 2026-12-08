// Offline syntax check for the app sources (no Forge login needed).
// Parses the resolver (ESM) and the frontend (ESM + JSX) with @babel/parser.
// Run: npm run check
import { parse } from '@babel/parser';
import fs from 'node:fs';

const files = ['src/resolvers/index.js', 'src/frontend/index.jsx'];
let fail = 0;
for (const f of files) {
  try {
    parse(fs.readFileSync(f, 'utf8'), { sourceType: 'module', plugins: ['jsx'] });
    console.log(`OK ${f}`);
  } catch (e) {
    console.log(`FAIL ${f}: ${e.message}`);
    fail++;
  }
}
process.exit(fail === 0 ? 0 : 1);
