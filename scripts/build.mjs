import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync('dist/index.html','utf8');
for(const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))new vm.Script(match[1]);
const worker=readFileSync('worker/index.js','utf8').replace(/^import .* from '\.\/experiences.js';\r?\n/,()=>readFileSync('worker/experiences.js','utf8')+'\n').replace("'__EMBEDDED_HTML__'",()=>JSON.stringify(html));
mkdirSync('dist/server',{recursive:true});
writeFileSync('dist/server/index.js',worker);
console.log('Built Worker with embedded UI; JavaScript syntax validated.');
