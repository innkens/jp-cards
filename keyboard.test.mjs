import assert from 'node:assert/strict';
import test from 'node:test';
import {kanaMarkEdit} from './src/kana-marks.mjs';
import {mountJapaneseKeyboard} from './src/keyboard.mjs';

test('dakuten and handakuten form NFC hiragana and katakana',()=>{
  for(const [base,kind,expected] of [
    ['か','dakuten','が'],['し','dakuten','じ'],['は','dakuten','ば'],['は','handakuten','ぱ'],
    ['カ','dakuten','ガ'],['ハ','handakuten','パ'],['ウ','dakuten','ヴ']
  ]) assert.deepEqual(kanaMarkEdit(base,1,1,kind),{text:expected,start:0,end:1});
});

test('applies to only the selected kana or the kana immediately before the caret',()=>{
  assert.deepEqual(kanaMarkEdit('🍵はな',2,3,'handakuten'),{text:'ぱ',start:2,end:3});
  assert.deepEqual(kanaMarkEdit('🍵はな',3,3,'handakuten'),{text:'ぱ',start:2,end:3});
  assert.deepEqual(kanaMarkEdit('はな',0,1,'dakuten'),{text:'ば',start:0,end:1});
});

test('switches between existing marks without adding another code point',()=>{
  assert.deepEqual(kanaMarkEdit('ば',1,1,'handakuten'),{text:'ぱ',start:0,end:1});
  assert.deepEqual(kanaMarkEdit('パ',1,1,'dakuten'),{text:'バ',start:0,end:1});
  assert.deepEqual(kanaMarkEdit('は\u3099',2,2,'handakuten'),{text:'ぱ',start:0,end:2});
  assert.deepEqual(kanaMarkEdit('は\u3099',1,1,'handakuten'),{text:'ぱ',start:0,end:2});
  assert.deepEqual(kanaMarkEdit('ぱ',1,1,'handakuten'),{text:'ぱ',start:0,end:1});
});

test('rejects unrelated characters, standalone marks, and extended selections',()=>{
  for(const [text,start,end,kind] of [
    ['',0,0,'dakuten'],['か',0,0,'dakuten'],['か',1,1,'handakuten'],
    ['あ',1,1,'dakuten'],['かな',0,2,'dakuten'],['aか',0,2,'dakuten'],
    ['か\n',2,2,'dakuten'],['か\n',0,2,'dakuten'],['日',1,1,'dakuten'],
    ['ｶ',1,1,'dakuten'],['は',1,1,'unexpected']
  ]) assert.equal(kanaMarkEdit(text,start,end,kind),null);
});

test('shared keyboard renders labeled controls and edits through the textarea input event',async()=>{
  class MockTextarea extends EventTarget {
    value='かな'; selectionStart=0; selectionEnd=1; maxLength=2;
    setRangeText(value,start,end){
      this.value=this.value.slice(0,start)+value+this.value.slice(end);
      this.selectionStart=this.selectionEnd=start+value.length;
    }
  }
  const listeners=new Map(),field=new MockTextarea(),edits=[],alerts=[];
  const host={querySelectorAll:()=>[],addEventListener:(name,callback)=>listeners.set(name,callback)};
  mountJapaneseKeyboard(host,field,{onEdit:value=>edits.push(value),notify:message=>alerts.push(message)});
  assert.match(host.innerHTML,/data-kana-mark="dakuten".*Озвончить.*か → が/u);
  assert.match(host.innerHTML,/data-kana-mark="handakuten".*は → ぱ/u);
  assert.ok(host.innerHTML.indexOf('jp-keyboard-marks')<host.innerHTML.indexOf('jp-keyboard-frame'));
  const tap=kind=>listeners.get('click')({target:{closest:()=>({dataset:{kanaMark:kind}})}});
  await tap('dakuten');
  assert.deepEqual(edits,['がな']);
  assert.equal(field.selectionEnd,1);
  await tap('dakuten');
  await tap('handakuten');
  assert.deepEqual(edits,['がな']);
  assert.equal(alerts.length,1);
});
