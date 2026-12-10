import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {readChangelog,releaseNotes} from './changelog.mjs';
import {parseLessons} from '../src/reading-model.mjs';

const root=new URL('../',import.meta.url);
const output=new URL('dist/',root);
const pkg=JSON.parse(await readFile(new URL('package.json',root),'utf8'));
const releases=await readChangelog();
releaseNotes(releases,pkg.version);
if(releases[0]?.version!==pkg.version) throw Error('Версия package.json не совпадает с последним релизом в CHANGELOG.md.');
const git=spawnSync('git',['rev-parse','--short=7','HEAD'],{cwd:root,encoding:'utf8'});
const revision=git.status===0?git.stdout.trim():'local';
const metadata={version:pkg.version,revision,builtAt:new Date().toISOString(),releases};
const base=(process.env.SITE_BASE??'').replace(/\/$/u,'');
if(base && !/^(?:\/[\w-]+)+$/u.test(base)) throw Error('SITE_BASE должен быть путём вида /jp-cards.');
await mkdir(output,{recursive:true});
await cp(new URL('src/',root),output,{recursive:true,filter:path=>!/[\\/]minna-audio[\\/](?:\.generation\.lock|[^\\/]+\.tmp)$/u.test(path)});
const kuromoji=new URL('node_modules/kuromoji/',root);
for(const [source,target] of [['build/kuromoji.js','kuromoji.js'],['dict/','dict/'],['LICENSE-2.0.txt','LICENSE-2.0.txt'],['NOTICE.md','NOTICE.md']]){
  const vendor=new URL('vendor/kuromoji/',output);
  await mkdir(vendor,{recursive:true});
  await cp(new URL(source,kuromoji),new URL(target,vendor),{recursive:true});
}
const html=await readFile(new URL('src/index.html',root),'utf8');
const page=html.replace('<html lang="ru">','<html lang="ru" data-base="'+base+'">')
  .replace(/\b(href|src)="\/(?!\/)/gu,'$1="'+base+'/');
const readingLessons=(await Promise.all(['basic','advanced'].map(async name=>parseLessons(await readFile(new URL('src/reading-data/'+name+'.txt',root),'utf8'))))).flat();
for (const route of ['','speak','listen','keyboard','minna','versions','ru/japanese/tegaki','kanji','reading','reading/own',...readingLessons.map(lesson=>'reading/'+lesson.id)]) {
  const directory=new URL(route?route+'/':'.',output);
  await mkdir(directory,{recursive:true});
  await writeFile(new URL('index.html',directory),page);
}
await writeFile(new URL('release-meta.mjs',output),'export const releaseMeta = '+JSON.stringify(metadata)+';\n');
await writeFile(new URL('.nojekyll',output),'');
console.log('v'+pkg.version+' · '+revision+' · '+metadata.builtAt);
