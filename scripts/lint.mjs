import {readdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';

const entries=await Promise.all(['src','scripts','server'].map(async dir=>(await readdir(dir,{recursive:true})).filter(name=>name.endsWith('.mjs')).map(name=>dir+'/'+name)));
for (const file of [...entries.flat(),'core.test.mjs','speech.test.mjs','minna.test.mjs','ink.test.mjs']) {
  const result=spawnSync(process.execPath,['--check',file],{stdio:'inherit'});
  if(result.status!==0) process.exit(result.status??1);
}
