import {readFile} from 'node:fs/promises';
import {readChangelog,releaseNotes} from './changelog.mjs';

const tag=process.argv[2]??'';
const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
if(tag!=='v'+pkg.version)throw Error('Тег '+tag+' не совпадает с package.json.');
process.stdout.write(releaseNotes(await readChangelog(),pkg.version)+'\n');
