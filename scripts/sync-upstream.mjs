// Optional helper: checks upstream HngTuan/transchans for updated style-guide / strings / models list
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PUB = new URL('../public', import.meta.url).pathname;
const SAFE_FILES = ['strings.js', 'style-guide.js', 'vb-models.js'];
const BASE = 'https://raw.githubusercontent.com/HngTuan/transchans/main/';

for (const file of SAFE_FILES) {
  try {
    const res = await fetch(BASE + file);
    if (!res.ok) { console.warn(`[sync] Skip ${file}: HTTP ${res.status}`); continue; }
    const txt = await res.text();
    if (txt.length > 100) {
      writeFileSync(join(PUB, file), txt);
      console.log(`[sync] Updated ${file} (${txt.length} bytes)`);
    }
  } catch (e) {
    console.warn(`[sync] Failed ${file}:`, e.message);
  }
}
