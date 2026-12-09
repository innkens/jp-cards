import {readFile} from 'node:fs/promises';

export async function readChangelog() {
  const text=await readFile(new URL('../CHANGELOG.md',import.meta.url),'utf8');
  const releases=[];
  let release, group;
  for (const line of text.split(/\r?\n/u)) {
    const heading=/^## \[(\d+\.\d+\.\d+)\] — (\d{4}-\d{2}-\d{2})$/u.exec(line);
    if (heading) {
      release={version:heading[1],date:heading[2],groups:[]};
      releases.push(release);
      group=null;
    } else if (line.startsWith('## ')) {
      release=null;
      group=null;
    } else if (release && line.startsWith('### ')) {
      group={title:line.slice(4),items:[]};
      release.groups.push(group);
    } else if (group && line.startsWith('- ')) group.items.push(line.slice(2));
  }
  return releases;
}

export function releaseNotes(releases,version) {
  const release=releases.find(item=>item.version===version);
  if(!release || !release.groups.some(group=>group.items.length)) throw Error('В CHANGELOG.md нет записи для v'+version);
  return release.groups.map(group=>'### '+group.title+'\n\n'+group.items.map(item=>'- '+item).join('\n')).join('\n\n');
}
