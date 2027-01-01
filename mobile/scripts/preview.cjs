const {createServer} = require('node:http');
const {readFile,accessSync} = require('node:fs');
const path = require('node:path');
const dist = path.resolve(__dirname,'../dist');
const index = path.join(dist,'index.html');
accessSync(index);
const types = {'.js':'application/javascript','.html':'text/html','.css':'text/css','.jpeg':'image/jpeg',
  '.png':'image/png','.ttf':'font/ttf','.ico':'image/x-icon','.woff2':'font/woff2','.json':'application/json'};
createServer((req,res)=>{
  let file;
  try { file=path.resolve(dist,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname)); }
  catch { res.writeHead(400).end();return; }
  if (!path.extname(file)) file=index;
  if (!file.startsWith(dist+path.sep)) {res.writeHead(403).end();return;}
  readFile(file,(error,bytes)=>{
    if(error){res.writeHead(404).end();return;}
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
    res.end(bytes);
  });
}).listen(8081,'127.0.0.1',()=>console.log('ProConnect+ Sales · http://localhost:8081'));
