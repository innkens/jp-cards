import {createHash} from 'node:crypto';
import {readFile,rename,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {GoogleAuth} from 'google-auth-library';
import {parseLessons,passage} from '../src/reading-model.mjs';
import {synthesisRequest} from './minna-audio.mjs';

const root=new URL('../src/reading-data/',import.meta.url);
const path=name=>fileURLToPath(new URL(name,root));

export function unpackWave(bytes){
  if(bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WAVE')throw Error('Ожидался WAV.');
  let sampleRate,pcm;
  for(let pos=12;pos+8<=bytes.length;){
    const size=bytes.readUInt32LE(pos+4),start=pos+8;
    if(start+size>bytes.length)throw Error('Повреждён WAV.');
    const chunk=bytes.toString('ascii',pos,pos+4);
    if(chunk==='fmt '&&size>=16){
      if(bytes.readUInt16LE(start)!==1||bytes.readUInt16LE(start+2)!==1||bytes.readUInt16LE(start+14)!==16)
        throw Error('Ожидался монофонический PCM 16 bit.');
      sampleRate=bytes.readUInt32LE(start+4);
    }
    if(chunk==='data')pcm=bytes.subarray(start,start+size);
    pos=start+size+(size%2);
  }
  if(!sampleRate||!pcm?.length||pcm.length%2)throw Error('Нет данных PCM.');
  return {sampleRate,pcm};
}

export function assembleWave(chunks,pause=.18){
  const clips=chunks.map(unpackWave);
  const rate=clips[0]?.sampleRate;
  if(!rate||clips.some(clip=>clip.sampleRate!==rate))throw Error('Разная частота дискретизации.');
  const silence=Buffer.alloc(Math.round(pause*rate)*2);
  const parts=[],cues=[];
  let length=0;
  clips.forEach(({pcm},i)=>{
    const start=length/(2*rate);
    parts.push(pcm);length+=pcm.length;
    cues.push([start,length/(2*rate)]);
    if(i<clips.length-1){parts.push(silence);length+=silence.length;}
  });
  const header=Buffer.alloc(44);
  header.write('RIFF',0);header.writeUInt32LE(length+36,4);header.write('WAVEfmt ',8);
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);
  header.writeUInt32LE(rate,24);header.writeUInt32LE(rate*2,28);header.writeUInt16LE(2,32);
  header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(length,40);
  return {audio:Buffer.concat([header,...parts]),cues};
}
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
async function run(){
  const {values}=parseArgs({options:{id:{type:'string'},list:{type:'boolean'},force:{type:'boolean'}}});
  const lessons=(await Promise.all(['basic','advanced'].map(async name=>parseLessons(await readFile(path(name+'.txt'),'utf8'))))).flat();
  const selected=values.id?lessons.filter(lesson=>lesson.id===values.id):lessons;
  if(!selected.length)throw Error('Урок не найден.');
  const manifest=JSON.parse(await readFile(path('audio.json'),'utf8'));
  if(values.list){for(const lesson of selected)console.log(lesson.id,manifest[lesson.id]?.file??'ожидает WAV');return;}
  const voice=process.env.GOOGLE_TTS_VOICE||'ja-JP-Chirp3-HD-Aoede';
  const auth=await new GoogleAuth({scopes:['https://www.googleapis.com/auth/cloud-platform']}).getClient();
  for(const lesson of selected){
    const texts=passage(lesson.body).items.map(item=>item.text);
    const text=texts.join('\n'),existing=manifest[lesson.id];
    if(!values.force&&existing?.text===text&&existing.voice===voice&&await readFile(path(existing.file)).catch(()=>null))continue;
    const chunks=[];
    for(const sentence of texts){
      const data=synthesisRequest({id:lesson.id,text:sentence},voice);
      data.audioConfig={audioEncoding:'LINEAR16',sampleRateHertz:24000};
      const result=await auth.request({url:'https://texttospeech.googleapis.com/v1/text:synthesize',method:'POST',data,timeout:30000});
      chunks.push(Buffer.from(result.data.audioContent??'','base64'));
    }
    const {audio,cues}=assembleWave(chunks);
    const file=lesson.id+'.'+digest(audio).slice(0,12)+'.wav';
    await writeFile(path(file),audio);
    manifest[lesson.id]={file,text,voice,cues};
    const temp=path('audio.json.'+process.pid+'.tmp');
    await writeFile(temp,JSON.stringify(manifest,null,2)+'\n');await rename(temp,path('audio.json'));
    console.log(file);
  }
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])await run().catch(error=>{console.error(error.message);process.exitCode=1;});
