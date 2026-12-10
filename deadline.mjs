export async function withDeadline(ms,parent,work){
  const timeout=new AbortController();
  const signal=parent?AbortSignal.any([parent,timeout.signal]):timeout.signal;
  signal.throwIfAborted();
  let rejectAbort=()=>{};
  const interrupted=new Promise((_,reject)=>{
    rejectAbort=()=>reject(signal.reason);
    signal.addEventListener('abort',rejectAbort,{once:true});
  });
  const timer=setTimeout(()=>timeout.abort(new DOMException('Время ожидания истекло','TimeoutError')),ms);
  try{return await Promise.race([Promise.resolve().then(()=>work(signal)),interrupted]);}
  finally{clearTimeout(timer);signal.removeEventListener('abort',rejectAbort);}
}
