// Makes the public edition from app/index.html: its own name and data folder, a first-run setup, and network
// scanning and administrator features off until switched on. Usage: node app/build-public.mjs <output folder>
import fs from "fs"; import path from "path"; import {fileURLToPath} from "url";
const NAME = "Rigkeeper", here = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(here), out = process.argv[2];
if (!out) { console.error("Usage: node app/build-public.mjs <output folder>"); process.exit(1); }
let s = fs.readFileSync(path.join(here, "index.html"), "utf8");
const swap = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(`Expected once, found ${n} times: ${a}`); s = s.replace(a, () => b); };
swap('const PUB = false, NAME = "pahate-overwatch", DIRN = "SystemTools";', `const PUB = true, NAME = "${NAME}", DIRN = "${NAME}";`);
swap(/<meta name="claude:search" content="[^"]*">/.exec(s)[0], `<meta name="claude:search" content="A desktop app for looking after a Windows PC and home network. You pick the sections, name and color on first start. It runs a full diagnostic with a fix for each problem, solves crashes and failed updates, shows what fills and grows on a drive, what keeps the PC busy, drive and battery health, security and backups. Optional network section: devices at home, Wi-Fi and an outage log. Results stay on the PC. White with a colored band, light and dark.">`);
swap('value="paulhale70/system-tools"', 'value=""');
swap("explains what it finds and tells you what to do about it. It runs programs on your computer, so it works as an installed desktop app.", "explains what it finds and tells you what to do about it. It runs PowerShell on your computer, so it works as an installed desktop app. It has no account or tracking, and results stay on your PC unless you share them. Some checks contact Microsoft, Cloudflare and Google servers. Free under the MIT license and provided without a warranty: back up your files before you run a repair.");
s = s.replaceAll("pahate-overwatch", NAME);
for (const w of ["paulhale70", "pahate", "homenet)"]) if (s.includes(w)) throw new Error("Still in the page: " + w);
const files = {"engine/system-diagnostics.txt": "diagnostics/system-diagnostics.ps1", "engine/analyze-dump.txt": "diagnostics/analyze-dump.ps1", "engine/diff-diagnostics.txt": "diagnostics/diff-diagnostics.ps1", "engine/trends-diagnostics.txt": "diagnostics/trends-diagnostics.ps1", "engine/sample-plugin.txt": "diagnostics/plugins/_sample.ps1.disabled", "engine/oui.txt": "app/data/oui.tsv"};
fs.mkdirSync(path.join(out, "engine"), {recursive: true});
fs.writeFileSync(path.join(out, "index.html"), s);
for (const [to, from] of Object.entries(files)) fs.copyFileSync(path.join(root, from), path.join(out, to));
console.log(`${NAME} written to ${out}`);
