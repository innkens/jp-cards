import test from 'node:test';
import assert from 'node:assert/strict';
import {kanaToRu,tokenize,clean,missingRuby,migrate,merge,makeCard,makeDeck,review,day,csv,validateCard} from './dist/core.mjs';
import {demo} from './dist/demo.mjs';

test('ruby, bold, contextual readings and malformed markup',()=>{
  assert.deepEqual(tokenize('**{食|た}べる**'),[{base:'食',reading:'た',bold:true},{base:'べる',bold:true}]);
  assert.equal(clean('{日|ひ}と{日|にち}、{食|}',true),'日(ひ)と日(にち)、食');
  assert.equal(missingRuby('{食|}べる'),true);
  assert.equal(missingRuby('{日本語|にほんご}と2026'),false);
  assert.equal(clean('{食|た'), '食');
});
test('practical kana transcription',()=>{
  assert.deepEqual(['たべる','とうきょう','がっこう','こんにちは','わたし は がっこう へ いく'].map(kanaToRu),['табэру','токё','гакко','коннитива','ватаси ва гакко э ику']);
});
test('demo cards satisfy the editor schema',()=>assert.equal(demo.map(validateCard).length,10));
test('the old demo deck is removed only when its built-in cards are untouched',()=>{
  const deck=makeDeck('Демо-колода N5','N5');
  const cards=demo.map(row=>makeCard(row,deck.id));
  const spare=makeDeck('Моя колода','N5');
  assert.deepEqual(migrate({decks:[deck,spare],cards}).decks.map(deck=>deck.id),[spare.id]);
  const reviewed={...cards[0],...review(cards[0],2)};
  const restored=migrate({decks:[deck],cards:[reviewed,...cards.slice(1)]});
  assert.equal(restored.decks[0].title,'Японский N5');
  assert.equal(restored.cards[0].dueAt,reviewed.dueAt);
  assert.equal(migrate({decks:[deck],cards:[cards[0]]}).cards.length,1);
});
test('migration, merge and scheduling retain card identity and progress',()=>{
  const now=new Date(2026,11,9,15).getTime();
  const d=makeDeck('Демо','N5');
  const c=makeCard(demo[0],d.id);
  const good=review(c,2,now);
  assert.equal(good.dueAt,day(now,3));
  assert.deepEqual(review({...c,...good},0,now),{ease:2.3,interval:0,reps:0,lapses:1,dueAt:now+600000,lastGrade:0});
  const legacy=migrate({version:2,decks:[{...d,name:d.title,title:undefined,cards:[{...c,progress:good,...good}]}]});
  assert.equal(legacy.cards[0].reps,1);
  assert.equal(merge(legacy,legacy).cards.length,1);
  assert.throws(()=>migrate({version:99,decks:[]}));
  assert.match(csv(legacy.cards,true),/^\uFEFFword;reading/);
  assert.match(csv(legacy.cards,true),/食\(た\)べる/);
});

test('a full JSON backup restores a reviewed card into an empty library',()=>{
  const deck=makeDeck('Тест переноса','N5');
  const card=makeCard(demo[0],deck.id);
  const days=['2026-12-09'];
  const reviewed={...card,...review(card,2,Date.UTC(2026,11,9)),bestSpeechScore:0.75,speechAttempts:2};
  const reviews=[{id:'review-1',cardId:card.id,at:Date.UTC(2026,11,9),grade:2}];
  const source={version:3,decks:[deck],cards:[reviewed],days,reviews,theme:'dark'};
  const json=JSON.stringify(source);
  const empty=migrate({version:3,decks:[],cards:[]});
  const restored=migrate(JSON.parse(json));
  assert.deepEqual(restored,source);
  assert.deepEqual(merge(empty,restored).cards,[reviewed]);
  const unreviewed=migrate({...source,cards:[card],reviews:[]});
  const merged=merge(unreviewed,restored);
  assert.equal(merged.cards[0].dueAt,reviewed.dueAt);
  assert.deepEqual(merge(merged,restored).reviews,reviews);
  assert.equal(JSON.stringify(source),json);
});
