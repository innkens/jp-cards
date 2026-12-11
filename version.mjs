import {releaseMeta} from './release-meta.mjs';

const seenKey='lastSeenVersion';
const escape=text=>String(text).replace(/[&<>"']/gu,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const date=value=>new Intl.DateTimeFormat('ru-RU',{dateStyle:'long',timeZone:'Europe/Moscow'}).format(new Date(value));
const groups=entry=>entry.groups.map(group=>'<section><h3>'+escape(group.title)+'</h3><ul>'+group.items.map(item=>'<li>'+escape(item)+'</li>').join('')+'</ul></section>').join('');

export function versionHistory(){
  return '<h1>История версий</h1>'+releaseMeta.releases.map(entry=>'<article class="panel section"><h2>v'+escape(entry.version)+'</h2><p class="muted"><time datetime="'+escape(entry.date)+'">'+escape(date(entry.date))+'</time></p>'+groups(entry)+'</article>').join('');
}
export function showVersion(footer){
  footer.insertAdjacentHTML('beforeend', '<div class="footer-sources"><span>Источники материалов</span><a data-source-dictionary href="https://ru.wiktionary.org/">Викисловарь</a><a href="https://github.com/hermitdave/FrequencyWords">FrequencyWords</a><a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a></div>');
  footer.querySelector('[data-build-label]').textContent='v'+releaseMeta.version+' · '+releaseMeta.revision+' · '+date(releaseMeta.builtAt);
}
export function showWhatsNew(openDialog){
  const current=releaseMeta.releases.find(entry=>entry.version===releaseMeta.version);
  if(!current)return;
  try {
    if(localStorage.getItem(seenKey)===releaseMeta.version)return;
    localStorage.setItem(seenKey,releaseMeta.version);
  } catch {return;}
  openDialog('Что нового в v'+releaseMeta.version,groups(current)
    +'<button type="button" class="primary" data-action="close">Понятно</button>',()=>{});
}
