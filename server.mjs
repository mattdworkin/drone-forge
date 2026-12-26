import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import handler from "./api/design.mjs";
const port=Number(process.env.PORT||4173);
createServer(async(req,res)=>{
  if(!["127.0.0.1","localhost"].includes(req.headers.host?.split(":")[0])){res.writeHead(403);return res.end()}
  const path=req.url.split("?")[0].replace(/^\/(drone-forge\/)?/,"")||"index.html";
  if(path==="api/design") return handler(req,res);
  if(/^[a-z0-9][a-z0-9-]*(\.[a-z0-9-]+)*\.(html|css|js)$/.test(path)){
    try{
      const bytes=await readFile(new URL(path,import.meta.url));
      res.setHeader("Content-Type",({"js":"text/javascript","css":"text/css","html":"text/html"})[path.split(".").pop()]+"; charset=utf-8");
      return res.end(bytes);
    }catch{}
  }
  res.writeHead(404);res.end();
}).listen(port,"127.0.0.1",()=>console.log("http://127.0.0.1:"+port+"/drone-forge/"));
