// node tools/models.mjs [--check] : writes the fingerprint of every car model file into src/cars/models.js, so a browser fetches a changed model again. Run it before tools/stamp.mjs.
import fs from 'fs'; import path from 'path'; import { createHash } from 'crypto'; import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), at = path.join(root, 'src/cars/models.js'), old = fs.readFileSync(at, 'utf8');
const t = old.replace(/^( {2}(\w+): \{ v: ')\w+'/gm, (_, a, id) => a + createHash('sha256').update(fs.readFileSync(path.join(root, 'assets/cars', id + '.bin'))).digest('hex').slice(0, 8) + "'");
if (process.argv.includes('--check')) { console.log(t === old ? 'car models ok' : 'src/cars/models.js needs node tools/models.mjs'); process.exit(t === old ? 0 : 1); } fs.writeFileSync(at, t); console.log(t.match(/\w+: \{ v: '\w+'/g).join('\n'));
