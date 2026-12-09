import {createHash,randomUUID} from 'node:crypto';
import {readFile,rename,unlink,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

const directory=fileURLToPath(new URL('../src/minna-audio/',import.meta.url));
const defaultVoice='ja-JP-Chirp3-HD-Aoede';
const hash=value=>createHash('sha256').update(value).digest('hex');
const json=async path=>JSON.parse(await readFile(path,'utf8'));
const readOptional=async path=>readFile(path).catch(error=>{if(error.code!=='ENOENT')throw error;});
const isMp3=bytes=>bytes?.length>=4&&(
  bytes.subarray(0,3).toString('ascii')==='ID3'||(bytes[0]===0xff&&(bytes[1]&0xe0)===0xe0)
);

export function synthesisRequest(record,voice=defaultVoice){
  if(!/^ja-JP-Chirp3-HD-[A-Za-z]+$/u.test(voice))throw Error('Выберите голос ja-JP-Chirp3-HD.');
  if(!record.text?.trim()||Buffer.byteLength(record.text)>5000)throw Error('Текст записи должен содержать от 1 до 5000 байт.');
  const replacements=record.pronunciations??(record.reading?[{phrase:record.text,reading:record.reading}]:[]);
  const used=new Set();
  const pronunciations=replacements.map(({phrase,reading})=>{
    if(!phrase||!record.text.includes(phrase)||used.has(phrase)||!/^\^?[\p{Script=Hiragana}\p{Script=Katakana}ー]+(?:![\p{Script=Hiragana}\p{Script=Katakana}ー]*)?$/u.test(reading)){
      throw Error('Проверьте фразу и чтение Yomigana для '+record.id+'.');
    }
    used.add(phrase);
    return {phrase,phoneticEncoding:'PHONETIC_ENCODING_JAPANESE_YOMIGANA',pronunciation:reading};
  });
  return {input:{text:record.text,...(pronunciations.length?{customPronunciations:{pronunciations}}:{})},
    voice:{languageCode:'ja-JP',name:voice},audioConfig:{audioEncoding:'MP3'}};
}

export function selectedRecords(records,{id,lesson}={}){
  const ids=new Set(),phrases=new Set();
  for(const record of records){
    if(!/^[a-z0-9-]+$/u.test(record.id)||ids.has(record.id))throw Error('Идентификатор записи должен быть уникальным: '+record.id);
    if(!Array.isArray(record.lessons)||!record.lessons.length)throw Error('Укажите уроки для '+record.id+'.');
    ids.add(record.id);
    const key=JSON.stringify(synthesisRequest(record).input);
    if(phrases.has(key))throw Error('Укажите один общий идентификатор для одинакового текста и чтения: '+record.id+'.');
    phrases.add(key);
  }
  return records.filter(record=>(!id||record.id===id)&&(!lesson||record.lessons.includes(lesson)));
}

async function atomicWrite(path,contents){
  const temporary=path+'.'+randomUUID()+'.tmp';
  try{await writeFile(temporary,contents,{flag:'wx'});await rename(temporary,path);}
  finally{await unlink(temporary).catch(error=>{if(error.code!=='ENOENT')throw error;});}
}

export async function prepareAudio(options){
  const lock=join(options.root??directory,'.generation.lock');
  try{await writeFile(lock,String(process.pid),{flag:'wx'});}
  catch(error){if(error.code==='EEXIST')throw Error('Уже запущена другая генерация Minna.');throw error;}
  try{return await generate(options);}finally{await unlink(lock);}
}

async function generate({root=directory,records,voice=defaultVoice,force=false,replacement,synthesize}){
  const indexPath=join(root,'assets.json');
  const assets=await json(indexPath);
  const report={written:[],skipped:[],failed:[]};
  for(const record of records){
    try{
      const payload=synthesisRequest(record,voice);
      const inputHash=hash(JSON.stringify(payload.input));
      const fingerprint=hash(JSON.stringify(payload));
      const previous=assets[record.id];
      const validFile=typeof previous?.file==='string'&&/^[a-z0-9-]+\.[a-f0-9]{16}\.mp3$/u.test(previous.file)
        &&isMp3(await readOptional(join(root,previous.file)));
      if(!replacement&&!force&&validFile&&(previous.fingerprint===fingerprint||(previous.manual&&previous.inputHash===inputHash))){
        report.skipped.push(record.id);continue;
      }
      const bytes=replacement?await readFile(replacement):await synthesize(payload);
      if(!isMp3(bytes))throw Error('Файл не похож на MP3.');
      const file=record.id+'.'+hash(bytes).slice(0,16)+'.mp3';
      if(!isMp3(await readOptional(join(root,file))))await atomicWrite(join(root,file),bytes);
      const next={file,inputHash,...(replacement?{manual:true}:{fingerprint,voice})};
      await atomicWrite(indexPath,JSON.stringify({...assets,[record.id]:next},null,2)+'\n');
      assets[record.id]=next;
      report.written.push(record.id);
    }catch(error){report.failed.push([record.id,error.message]);}
  }
  return report;
}

async function run(){
  const {values}=parseArgs({options:{all:{type:'boolean'},lesson:{type:'string'},id:{type:'string'},force:{type:'boolean'},
    replace:{type:'string'},voice:{type:'string'},list:{type:'boolean'},help:{type:'boolean'}}});
  if(values.help){console.log('npm run minna:audio -- [--all | --lesson elementary-1/4 | --id day-hi] [--voice ja-JP-Chirp3-HD-Aoede] [--force | --replace file.mp3] [--list]');return;}
  if([values.all,values.lesson,values.id].filter(Boolean).length>1||values.replace&&(!values.id||values.force||values.list)){
    throw Error('Укажите один способ выбора. --replace требует --id и путь к MP3.');
  }
  const records=selectedRecords(await json(join(directory,'records.json')),values);
  if(!records.length)throw Error('Записей для выбранного урока или идентификатора нет.');
  if(values.list){
    const assets=await json(join(directory,'assets.json'));
    for(const record of records)console.log(record.id,record.lessons.join(','),record.text,assets[record.id]?.file??'ожидает MP3');
    return;
  }
  let auth;
  const synthesize=async payload=>{
    auth??=(async()=>{
      const {GoogleAuth}=await import('google-auth-library');
      return new GoogleAuth({scopes:['https://www.googleapis.com/auth/cloud-platform']}).getClient();
    })();
    const client=await auth;
    const project=process.env.GOOGLE_CLOUD_QUOTA_PROJECT;
    try{
      const {data}=await client.request({url:'https://texttospeech.googleapis.com/v1/text:synthesize',method:'POST',
        data:payload,timeout:30000,...(project?{headers:{'x-goog-user-project':project}}:{})});
      return Buffer.from(data.audioContent??'','base64');
    }catch(error){throw Error('Google Cloud Text-to-Speech: '+(error.response?.data?.error?.message??error.code??'запрос не выполнен'));}
  };
  const result=await prepareAudio({records,voice:values.voice??process.env.MINNA_TTS_VOICE??defaultVoice,
    force:values.force,replacement:values.replace,synthesize});
  for(const id of result.written)console.log('Сохранено:',id);
  for(const id of result.skipped)console.log('Уже актуально:',id);
  for(const [id,message] of result.failed)console.error(id+': '+message);
  if(result.failed.length)process.exitCode=1;
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])await run().catch(error=>{
  console.error(error.message);process.exitCode=1;
});
