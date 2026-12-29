// node tools/stamp.mjs [--check] : run before publishing. Writes the version and the list of game files into index.html,
// which checks them with the server at start-up so that a browser never mixes old and new files.
import fs from 'fs'; import path from 'path'; import { createHash } from 'crypto'; import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8'), sha = (t, n) => createHash('sha256').update(t).digest('hex').slice(0, n);
const walk = (d) => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d + '/' + e.name) : /\.js$/.test(e.name) ? [d + '/' + e.name] : [])).sort();
const files = [...walk('src'), ...walk('lib')], old = read('index.html'), css = sha(read('css/ui.css'), 8); let t = old.replace(/css\/ui\.css(\?v=\w+)?"/, `css/ui.css?v=${css}"`).replace(/FILES = `[^`]*`/, () => 'FILES = `' + files.join(' ') + '`');
const v = sha(t.replace(/const V = '\w+'/, '') + files.map(read).join('\n'), 8); t = t.replace(/const V = '\w+'/, `const V = '${v}'`);
if (process.argv.includes('--check')) { console.log(t === old ? `stamp ok ${v}` : 'index.html needs node tools/stamp.mjs'); process.exit(t === old ? 0 : 1); } fs.writeFileSync(path.join(root, 'index.html'), t); console.log(`version ${v}, ${files.length} files`);
