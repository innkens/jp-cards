import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeMinnaPlayer} from './dist/minna-player.mjs';
import {prepareAudio,selectedRecords,synthesisRequest} from './scripts/minna-audio.mjs';

const records=JSON.parse(await readFile(new URL('./src/minna-audio/records.json',import.meta.url),'utf8'));
const media=JSON.parse(await readFile(new URL('./src/minna-media.json',import.meta.url),'utf8'));

test('every Minna collection selects a publisher MP3 by lesson and track',()=>{
  const paths=Object.values(media.audio).flatMap(lessons=>lessons.flatMap(([,files])=>files));
  assert.equal(Object.keys(media.audio).length,7);
  assert.equal(paths.length,502);
  assert.ok(paths.every(file=>file.startsWith('/np/')&&file.endsWith('.mp3')));
});

test('Chirp speaks Japanese with Yomigana and receives complete sentences',()=>{
  for(const [i,reading] of ['ひ','にちようび','みっか'].entries()){
    const request=synthesisRequest(records[i]);
    assert.equal(request.voice.languageCode,'ja-JP');
    assert.equal(request.audioConfig.audioEncoding,'MP3');
    assert.deepEqual(request.input.customPronunciations.pronunciations,[{
      phrase:records[i].text,pronunciation:reading,phoneticEncoding:'PHONETIC_ENCODING_JAPANESE_YOMIGANA'
    }]);
  }
  assert.equal(synthesisRequest(records[3]).input.text,'今日は日曜日です。');
  const other={...records[0],id:'day-nichi',reading:'にち'};
  assert.equal(selectedRecords([...records,other],{lesson:'elementary-1/4'}).length,5);
  assert.equal(selectedRecords(records,{id:'day-hi'})[0].id,'day-hi');
  assert.throws(()=>selectedRecords([...records,{...records[0],id:'same-reading'}]));
});

test('generation skips current files and keeps good audio on errors or replacement',async()=>{
  const root=await mkdtemp(join(tmpdir(),'minna-test-'));
  const mp3=Buffer.from([0xff,0xfb,0x90,0x64,0x01]);
  const alternate=Buffer.from([0xff,0xfb,0x90,0x64,0x02]);
  try{
    const index=join(root,'assets.json');
    await writeFile(index,'{}');
    const config={root,records:[records[0]]};
    const first=await prepareAudio({...config,synthesize:async()=>mp3});
    assert.deepEqual(first.written,['day-hi']);
    const saved=JSON.parse(await readFile(index,'utf8'));
    const fail=async()=>{throw Error('Service unavailable');};
    assert.deepEqual((await prepareAudio({...config,synthesize:fail})).skipped,['day-hi']);
    assert.equal((await prepareAudio({...config,synthesize:fail,force:true})).failed.length,1);
    assert.deepEqual(JSON.parse(await readFile(index,'utf8')),saved);
    assert.deepEqual(await readFile(join(root,saved['day-hi'].file)),mp3);
    const replacement=join(root,'replacement.mp3');
    await writeFile(replacement,alternate);
    assert.deepEqual((await prepareAudio({...config,replacement,synthesize:fail})).written,['day-hi']);
    const manual=JSON.parse(await readFile(index,'utf8'))['day-hi'];
    assert.equal(manual.manual,true);
    assert.deepEqual(await readFile(join(root,manual.file)),alternate);
    assert.deepEqual((await prepareAudio({...config,synthesize:fail})).skipped,['day-hi']);
    assert.deepEqual((await prepareAudio({...config,synthesize:async()=>mp3,force:true})).written,['day-hi']);
  }finally{await rm(root,{recursive:true,force:true});}
});

test('one Minna player restarts clips, stops on navigation and recovers from playback errors',async()=>{
  class Audio extends EventTarget {
    paused=true;ended=false;error=null;calls=[];
    pause(){this.paused=true;this.calls.push('pause');}
    load(){this.calls.push('load');}
    remove(){this.calls.push('remove');}
    removeAttribute(){this.src='';}
    setAttribute(){}
    async play(){
      this.calls.push(this.src);
      if(this.src==='bad')throw Error();
      this.paused=false;this.dispatchEvent(new Event('playing'));
    }
  }
  const audio=new Audio(), player=makeMinnaPlayer(audio);
  const item=url=>({url,button:{setAttribute(_name,value){this.pressed=value;}},status:{},slot:{append(node){assert.equal(node,audio);}}});
  const one=item('first'),two=item('second'),bad=item('bad');
  player.play(one);assert.equal(one.status.textContent,'Воспроизводится');
  player.play(two);assert.equal(one.status.textContent,'');assert.equal(two.button.pressed,'true');
  player.play(two);assert.deepEqual(audio.calls.filter(call=>call==='second'),['second','second']);
  player.play(bad);await Promise.resolve();
  assert.match(bad.status.textContent,/повторить/u);
  player.stopWithin({contains:entry=>entry===bad.button});assert.equal(audio.src,'');
  const missing=item('');player.play(missing);assert.equal(missing.status.textContent,'Озвучка пока недоступна');
});
