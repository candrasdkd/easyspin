import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import worker from '../server/worker.js';
import { LocalD1 } from './sqlite-d1.mjs';
const db=new LocalD1('work/preview.sqlite');
const files={'/':['index.html','text/html'],'/app.js':['app.js','application/javascript'],'/style.css':['style.css','text/css']};
const fontPath=/^\/fonts\/[a-z0-9-]+\.woff2$/;
const localHost=/^(localhost|127\.0\.0\.1)(:\d+)?$/;
const server=createServer(async(req,res)=>{
  try{
    const host=localHost.test(req.headers.host||'')?req.headers.host:'127.0.0.1:4173';
    const url=new URL(req.url,`http://${host}`);
    if(files[url.pathname]){const [file,type]=files[url.pathname];res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-cache'});res.end(await readFile(`public/${file}`));return;}
    if(fontPath.test(url.pathname)){const font=await readFile(`public${url.pathname}`).catch(()=>null);res.writeHead(font?200:404,{'Content-Type':font?'font/woff2':'text/plain'});res.end(font||'Not found');return;}
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const request=new Request(url,{method:req.method,headers:req.headers,...req.method==='GET'||req.method==='HEAD'?{}:{body:Buffer.concat(chunks)}});
    const { default: worker } = await import(`../server/worker.js?t=${Date.now()}`);
    const result=await worker.fetch(request,{DB:db,LOCAL_PREVIEW_USER:'local-preview'});
    res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
  }catch(error){console.error(error);res.writeHead(500);res.end('Preview unavailable');}
});
server.listen(4173,'127.0.0.1',()=>console.log('Local: http://127.0.0.1:4173'));
process.on('SIGINT',()=>server.close(()=>{db.close();process.exit(0);}));
