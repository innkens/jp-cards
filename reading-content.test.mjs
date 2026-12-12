import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {levels,topics,hasJapanese,parseLessons,passage} from './src/reading-model.mjs';

const read=name=>readFileSync(new URL('./src/reading-data/'+name,import.meta.url),'utf8');
const lessons=['basic.txt','advanced.txt'].flatMap(file=>parseLessons(read(file)));
const byId=new Map(lessons.map(lesson=>[lesson.id,lesson]));

test('authored reading passages have a unique ID and support every quiz answer',()=>{
  assert.equal(lessons.length,byId.size);
  for(const level of levels)assert.ok(lessons.some(lesson=>lesson.level===level),level);
  for(const {id,level,topic,title,body,questions} of lessons){
    assert.match(id,/^[a-z-]+$/u);
    assert.ok(levels.includes(level)&&Object.hasOwn(topics,topic)&&hasJapanese(title),id);
    const {items}=passage(body);
    assert.ok(items.length>0&&items.every(item=>hasJapanese(item.text)),id);
    assert.equal(questions.length,5,id);
    for(const {prompt,answers,answer,evidence} of questions){
      const label=id+': '+prompt;
      assert.ok(prompt.endsWith('。')||prompt.endsWith('？'),label);
      assert.equal(answers.length,4,label);
      assert.equal(new Set(answers).size,4,label);
      assert.ok(evidence?.includes(answers[answer]),label);
    }
  }
});

test('bundled reading audio matches the current passage and sentence cues',()=>{
  const manifest=JSON.parse(read('audio.json'));
  for(const [id,{file,text,cues}] of Object.entries(manifest)){
    assert.ok(byId.has(id),id);
    const {items}=passage(byId.get(id).body);
    assert.match(file,new RegExp('^'+id+'\\.[a-f0-9]{12}\\.wav$','u'));
    assert.equal(text,items.map(item=>item.text).join('\n'),id);
    assert.equal(cues.length,items.length,id);
  }
});
