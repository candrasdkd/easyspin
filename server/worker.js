const assets = {};
const defaults=['Kopi susu','Matcha','Cokelat','Es teh','Jus jeruk','Americano','Taro','Lemon tea','Boba','Susu stroberi'];
const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
class AppError extends Error { constructor(message,status=400){super(message);this.status=status;} }
function validateItems(input){
  if(!Array.isArray(input)||input.length>100||input.some(x=>typeof x!=='string'||Array.from(x.trim()).length>80))throw new AppError('Daftar maksimal 100 item, masing-masing maksimal 80 karakter.');
  const seen=new Set();return input.map(x=>x.trim()).filter(x=>{const key=x.toLocaleLowerCase('id');if(!x||seen.has(key))return false;seen.add(key);return true;});
}
function randomInt(max){const b=new Uint32Array(1);const limit=Math.floor(4294967296/max)*max;do{crypto.getRandomValues(b);}while(b[0]>=limit);return b[0]%max;}
async function state(db,user){
  await db.prepare('INSERT INTO wheel_state (user_id, items, count, revision) VALUES (?, ?, 1, 0) ON CONFLICT(user_id) DO NOTHING').bind(user,JSON.stringify(defaults)).run();
  const row=await db.prepare('SELECT * FROM wheel_state WHERE user_id = ?').bind(user).first();
  const history=await db.prepare('SELECT id, results, created_at FROM wheel_history WHERE user_id = ? ORDER BY created_at DESC, id DESC').bind(user).all();
  return {items:JSON.parse(row.items),count:row.count,revision:row.revision,pending:row.pending?JSON.parse(row.pending):null,history:history.results.map(r=>({id:r.id,results:JSON.parse(r.results),createdAt:r.created_at}))};
}
function requireRevision(current,input){if(!Number.isInteger(input.revision)||input.revision!==current.revision)throw new AppError('Daftar berubah di halaman lain. Muat ulang untuk melanjutkan.',409);}
function requireIdle(current){if(current.pending)throw new AppError('Tutup hasil putaran sebelumnya terlebih dahulu.',409);}
async function saveState(db,user,current,items,count,pending){
  const changed=await db.prepare('UPDATE wheel_state SET items = ?, count = ?, pending = ?, revision = revision + 1 WHERE user_id = ? AND revision = ?').bind(JSON.stringify(items),count,pending?JSON.stringify(pending):null,user,current.revision).run();
  if(changed.meta.changes!==1)throw new AppError('Daftar berubah di halaman lain. Muat ulang untuk melanjutkan.',409);
}
async function api(request,env,path){
  const user=request.headers.get('oai-authenticated-user-id')||env.LOCAL_PREVIEW_USER;
  if(!user)return response({error:'Masuk ke akunmu untuk membuka roda dan riwayat.'},401);
  if(!env.DB)throw new Error('Database unavailable');
  if(request.method==='GET'&&path==='/api/state')return response(await state(env.DB,user));
  if(request.method!=='POST')return response({error:'Metode tidak didukung.'},405);
  const origin=request.headers.get('Origin');if(origin&&origin!==new URL(request.url).origin)return response({error:'Permintaan tidak diizinkan.'},403);
  let body;try{const text=await request.text();if(text.length>24000)throw new Error();body=JSON.parse(text);if(!body||typeof body!=='object'||Array.isArray(body))throw new Error();}catch{throw new AppError('Permintaan tidak valid.');}
  const current=await state(env.DB,user);
  if(path==='/api/configure'){
    requireIdle(current);requireRevision(current,body);
    const items=body.items===undefined?current.items:validateItems(body.items);
    const count=body.count===undefined?current.count:body.count;
    if(!Number.isInteger(count)||count<1||count>10)throw new AppError('Jumlah hasil harus 1–10.');
    await saveState(env.DB,user,current,items,count,null);
  }else if(path==='/api/spin'){
    if(typeof body.requestId!=='string'||!/^[a-zA-Z0-9-]{16,80}$/.test(body.requestId))throw new AppError('Identitas putaran tidak valid.');
    if(current.pending?.id===body.requestId)return response(current);
    const completed=await env.DB.prepare('SELECT id FROM wheel_history WHERE id = ? AND user_id = ?').bind(body.requestId,user).first();
    if(completed)throw new AppError('Putaran ini sudah masuk riwayat. Muat ulang untuk melanjutkan.',409);
    requireIdle(current);requireRevision(current,body);
    if(current.items.length<current.count)throw new AppError(`Butuh minimal ${current.count} item untuk memutar.`);
    const pool=current.items.map((name,index)=>({name,index}));
    for(let i=0;i<current.count;i++){const j=i+randomInt(pool.length-i);[pool[i],pool[j]]=[pool[j],pool[i]];}
    const pending={id:body.requestId,results:pool.slice(0,current.count),createdAt:new Date().toISOString()};
    await saveState(env.DB,user,current,current.items,current.count,pending);
  }else if(path==='/api/close'){
    if(typeof body.roundId!=='string')throw new AppError('Identitas hasil tidak valid.');
    const archived=await env.DB.prepare('SELECT id FROM wheel_history WHERE id = ? AND user_id = ?').bind(body.roundId,user).first();
    if(archived)return response(current);
    if(current.pending?.id!==body.roundId)throw new AppError('Hasil putaran tidak ditemukan. Muat ulang halaman.',409);
    const round=current.pending;
    const selected=new Set(round.results.map(r=>r.name));
    const remaining=current.items.filter(name=>!selected.has(name));
    const batch=await env.DB.batch([
      env.DB.prepare('INSERT INTO wheel_history (id, user_id, results, created_at) SELECT ?, ?, ?, ? FROM wheel_state WHERE user_id = ? AND revision = ?').bind(round.id,user,JSON.stringify(round.results.map(r=>r.name)),round.createdAt,user,current.revision),
      env.DB.prepare('UPDATE wheel_state SET items = ?, count = ?, pending = NULL, revision = revision + 1 WHERE user_id = ? AND revision = ?').bind(JSON.stringify(remaining),Math.max(1,Math.min(current.count,remaining.length)),user,current.revision)
    ]);
    if(batch[1].meta.changes!==1)throw new AppError('Hasil sudah berubah. Muat ulang halaman.',409);
  }else{return response({error:'Halaman tidak ditemukan.'},404);}
  return response(await state(env.DB,user));
}
export default {
  async fetch(request,env){
    const path=new URL(request.url).pathname;
    if(path.startsWith('/api/')){try{return await api(request,env,path);}catch(error){if(!(error instanceof AppError))console.error('Wheel storage failure:',error);return response({error:error instanceof AppError?error.message:'Belum bisa menyimpan perubahan. Coba lagi; item dan hasilmu tetap aman.'},error.status||503);}}
    const asset=assets[path];if(!asset)return new Response('Not found',{status:404});
    return new Response(asset.body,{headers:{'Content-Type':asset.type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'}});
  }
};
