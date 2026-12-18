import { readFileSync, writeFileSync } from "node:fs";
export function forkScramjet(file) {
let s = readFileSync(file, "utf8");
const patches = [
["<title>Scramjet</title>", "<title>KandiKane</title>"],
["--deep: #080602;", "--deep: #140a1c;"],
["--shallow: #181412;", "--shallow: #22122f;"],
["--beach: #f1e8e1;", "--beach: #f8eefc;"],
["--shore: #b1a8a1;", "--shore: #b9a3c9;"],
["--accent: #ffa938;", "--accent: #ff3d8b;"],
["<li>Updating Scramjet</li>", "<li>Updating KandiKane</li>"],
["https://github.com/MercuryWorkshop/scramjet", "https://github.com/ScratchyGH/candify"],
["<i>Scramjet v<span id=\"version\"></span>", "<i>KandiKane engine v<span id=\"version\"></span>"],
["(\"$scramjet\",1,{upgrade(e){", "(\"$kandikane\",2,{upgrade(e){"],
["(\"$scramjet\",1)", "(\"$kandikane\",2,{upgrade:self.__kkUp})"]
];
for (const [a, b] of patches) {
if (!s.includes(a)) throw new Error("fork patch failed: " + a);
s = s.split(a).join(b);
}
if (s.includes("\"$scramjet\"")) throw new Error("fork patch failed: unpatched database name");
s = "if(self.Performance&&!Performance.prototype.__kk){for(const k of[\"mark\",\"measure\"]){const f=Performance.prototype[k];if(f)Performance.prototype[k]=function(n,o,...r){try{return f.call(this,n,o,...r)}catch(e){try{return f.call(this,n)}catch(x){}}}}Performance.prototype.__kk=1}\n" + "self.__kkUp=function(e){for(const n of[\"config\",\"cookies\",\"redirectTrackers\",\"referrerPolicies\",\"publicSuffixList\"])e.objectStoreNames.contains(n)||e.createObjectStore(n)};\n" + s;
s = s.replace(/\/\/# sourceMappingURL=.*$/m, "");
writeFileSync(file, s);
}
export function poolLibcurl(file) {
let s = readFileSync(file, "utf8");
const patches = [
["const _wisp_connections = {};", "const _wisp_connections = {};\nconst _kk_pick = base => { const n = Math.max(1, globalThis.KK_POOL || 1); let best = base + \"#0\", load = Infinity; for (let i = 0; i < n; i++) { const k = base + \"#\" + i, c = _wisp_connections[k]; if (!c) return k; const l = Object.keys(c.active_streams || {}).length; if (l < load) { load = l; best = k; } } return best; };"],
["this.real_url = url_split.join(\"/\") + \"/\";", "this.real_url = url_split.join(\"/\") + \"/\";\n      this.pool_key = _kk_pick(this.real_url);"],
["this.connections = options.connections;", "this.connections = options.connections;\n    globalThis.KK_POOL = options.pool || 1;"]
];
for (const [a, b] of patches) {
if (s.split(a).length !== 2) throw new Error("libcurl pool patch failed: " + a);
s = s.split(a).join(b);
}
const n = s.split("_wisp_connections[this.real_url]").length - 1;
if (n !== 4) throw new Error("libcurl pool patch failed: connection map uses " + n);
s = s.split("_wisp_connections[this.real_url]").join("_wisp_connections[this.pool_key]");
writeFileSync(file, s);
}
