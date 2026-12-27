/** 静态预览从源码副本导出。不改原路由；所有用户输入只在本地处理。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const src=fileURLToPath(new URL('../../',import.meta.url));
const root=process.cwd();
const base=process.argv[2]??'/avian-atlas-2026';
if (base&&!/^\/[a-zA-Z0-9_.-]+$/.test(base)) throw Error('Use /repository-name or an empty string');
const dir=path.join(root,'.pages-build');
if (!fs.existsSync(path.join(root,'node_modules/next/dist/bin/next'))) throw Error('Run pnpm install first.');
if(fs.existsSync(dir))throw Error('Please move the previous .pages-build directory before exporting.');
fs.mkdirSync(dir);
const write=(p,s)=>fs.writeFileSync(path.join(dir,p),s);
const read=p=>fs.readFileSync(path.join(dir,p),'utf8').replace(/\r\n/g,'\n');
const edit=(p,fn)=>{const s=read(p),next=fn(s);if(s===next)throw Error('Review static transform: '+p);write(p,next)};
const sub=(s,start,end,txt)=>{const i=s.indexOf(start),j=s.indexOf(end,i+start.length);if(i<0||j<0)throw Error('Review '+start);return s.slice(0,i)+txt+s.slice(j)};
for (const item of ['public','messages','app','components','lib','stores','next.config.ts','tsconfig.json','package.json']){
 fs.cpSync(path.join(src,item),path.join(dir,item),{recursive:true,filter:p=>p!==path.join(src,'app/api')})
}
fs.copyFileSync(path.join(src,'data/rag/passages.json'),path.join(dir,'public/data/passages.json'));
write('lib/ai/pagesAnswer.ts',fs.readFileSync(new URL('browser-answer.txt',import.meta.url),'utf8'));
edit('next.config.ts',s=>s.replace(/  (?:cacheComponents|partialPrefetching): true,\n/g,'')
 .replace('  devIndicators: false,','  output: "export", trailingSlash: true, images: { unoptimized: true }, devIndicators: false, basePath: '+JSON.stringify(base)+',')
 .replace('  turbopack: {','  turbopack: { root: require("node:path").resolve(process.cwd(), ".."),'));
edit('lib/data/loader.ts',s=>s.replace(/import \{ cacheLife \}.+\n/g,'').replace(/  'use cache';\n  cacheLife\('hours'\);\n/g,''));
edit('lib/rag/store.ts',s=>{
 s=s.substring(s.indexOf('import { buildBm25')).replace("join(process.cwd(), 'data', 'rag')","'/data/'");
 return sub(s,'  const meta = JSON.parse','  const bySpecies =',[
 "  const resp=await fetch(dir+PASSAGES_FILE);",
 "  if(!resp.ok) throw Error('Index not found');",
 "  const meta=await resp.json() as RagMeta;",
 "  const {passages,...rest}=meta;",
 "  const vectors=null;",''
 ].join('\n'));
});
edit('lib/rag/retrieve.ts',s=>s.replace("import { embed } from './embed';","async function embed(_text:string[],_task:string):Promise<Float32Array[]>{ throw Error('Only keyword search is available in this preview.'); }").replace("process.env.RAG_VECTOR !== 'off'",'false'));
edit('components/chat/ChatPanel.tsx',s=>sub(s,"      const res = await fetch('/api/chat', {","      if (res.status === 429)",[
 "      const { browserAnswer } = await import('@/lib/ai/pagesAnswer');",
 "      const res = await browserAnswer({locale, focus, mode:'local',messages:[...history, {role:'user',content:question.slice(0,2000)}]}, species, ctrl.signal);",''
 ].join('\n')));
edit('stores/settingsStore.ts',s=>s.replace('localOnly: false','localOnly: true').replace("name: 'avian-atlas-model'","name: 'avian-atlas-static-local'"));
edit('components/listen/SoundIdentifier.tsx',s=>sub(s,'  const explainResults = async () => {','  const top = results[0];',[
 '  const explainResults = async () => {',
 '    const pick=results[0];',
 "    const name=pick?displayCommonName(pick,locale):'';",
 "    setExplain({local:true,text:zh?('请先复听标记的鸣叫片段，比较节奏、音高和重复方式。'+(name?'当前首位为'+name+'，还应核对所在地区与栖息地。':'')+'静态版不调用生成模型。'):'Replay the marked segment and compare rhythm, pitch and repetition. Check habitat before accepting '+name+'. The static preview does not use an external model.'});",
 '  };',''
 ].join('\n')));
edit('components/identify/Identifier.tsx',s=>{
 s=sub(s,'async function identifyOnServer','export function Identifier',"async function identifyOnServer(_image: Blob,_signal:AbortSignal):Promise<IdentifyResponse>{throw Error('not configured')}\n\n");
 s=sub(s,'  const [server,setServer]','  useEffect(()=>{\n    if(!photo)',"  const available=false;\n");
 s=sub(s,'          <p>{!available && server','          <div className="flex flex-wrap gap-4">', '          <p>{zh?"静态版只做本地预览，照片不会发送。使用完整作品并配置视觉模型后才能识别。":"Photos stay in this browser. Identification requires a configured full installation."}</p>\n');
 return s.replace('检查设置','查看版本说明').replace('Check settings','About this preview').replace('点击「开始识别」后，照片将去掉定位信息并压缩，发送至已配置的识图服务。','静态演示不会发起识图请求。').replace('Only when confirmed will a compressed photo without EXIF data be sent to your configured vision service.','No images are transmitted in this static preview.');
});
edit('app/[locale]/settings/page.tsx',s=>sub(s,'      <SettingsForm locale={locale} />','    </div>',[
 '      <div className="paper-card p-6 space-y-4">',
 '        <h2 className="hand text-3xl">{locale==="zh"?"这是一份静态预览":"Static preview"}</h2>',
 '        <p>{locale==="zh"?"图鉴、地图、听音和月份对比可直接操作。问答在本机查表和检索关键词，照片仅在浏览器内预览。生成式问答、视觉识别、向量检索和 MCP 请使用完整版本。":"Explore maps, birdsong, and record comparisons. Queries use local keyword search. Images are only previewed. The live model, vector search and MCP require a full installation."}</p>',
 '        <a className="field-link" href="'+base+'/intro/">{locale==="zh"?"阅读作品介绍":"About the project"} →</a>',
 '      </div>',''
 ].join('\n')));
for (const lang of ['zh','en']){
 const f='messages/'+lang+'.json',m=JSON.parse(read(f)),zh=lang==='zh';
 m.nav.settings=m.settings.title=zh?'版本说明':'Preview info';m.chat.openSettings=m.nav.settings;
 m.settings.lead=zh?'羽迹 AvianAtlas · 这是鹦鹉吗？队':'AvianAtlas · Team 这是鹦鹉吗？';
 m.listen.explain=zh?'怎样核对候选？':'How to check candidates';
 m.identify.lead=zh?'静态预览不会上传照片。图鉴中收录 {count} 种鸟，可另用听音识别。':'Local photo preview only. Explore {count} birds or try birdsong recognition.';
 m.chat.modelSite=m.chat.modelLocal;write(f,JSON.stringify(m,null,2));
}
edit('components/atlas/FieldMapBits.tsx',s=>s.replace("location.pathname.endsWith('/atlas')","location.pathname.replace(/\\/$/,'').endsWith('/atlas')").replace("location.pathname.startsWith('/en/')","location.pathname.startsWith('"+base+"/en/')").replace('const next = id ? mapPath(locale, id, currentMonth, view)',"const next = id ? '"+base+"' + mapPath(locale, id, currentMonth, view).replace('/atlas?', '/atlas/?')").replace('location.origin + mapPath',"location.origin + '"+base+"' + mapPath"));
edit('components/layout/MonthFlight.tsx',s=>s.replace('target: link.pathname,',"target: link.pathname.slice("+base.length+").replace(/\\/$/,''),"));
edit('components/layout/SiteNav.tsx',s=>s.replace('className="nav-fly">{ITEMS.map(link)}','className="nav-fly">{ITEMS.map(link)}<a className="nav-link" href="'+base+'/intro/">{zh?"作品介绍":"Project brief"}</a>'));
function patch(folder){
 for(const f of fs.readdirSync(path.join(dir,folder),{withFileTypes:true})){
  const name=folder+'/'+f.name;
  if(f.isDirectory()){patch(name);continue}
  if(!/\.(ts|tsx|css|json)$/.test(name))continue;
  const s=read(name);let next=s.replace(/(["'\x60(=])\/(?=(?:home|data|audio|ink|exhibit|maps|models|birdnet|samples|illustrations)\/|models['"]|placeholder\.svg)/g,(_,p)=>p+base+'/');
  if(name.endsWith('.tsx'))next=next.replace(/usePathname\(\)/g,"usePathname().replace(/\\/$/, '')");
  if(s!==next)write(name,next)
 }
}
for(const folder of ['components','app','lib/data','lib/rag','lib/ai','stores','messages','public/data'])patch(folder);
write('public/.nojekyll','');
const build=spawnSync(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'build'],{cwd:dir,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'inherit'});
if(build.status!==0) process.exit(build.status??1);
// Next 16 在 Windows 导出了嵌套的 segment 文件，而客户端使用以点分隔的文件名。
// 保留原文件，并为静态服务器生成同内容的文件名别名。
const outDir=path.join(dir,'out');
let aliases=0;
for(const entry of fs.readdirSync(outDir,{recursive:true,withFileTypes:true})){
 if(!entry.isFile()||!entry.name.endsWith('.txt')) continue;
 const srcFile=path.join(entry.parentPath,entry.name);
 const parts=path.relative(outDir,srcFile).split(path.sep);
 const first=parts.findIndex(n=>n.startsWith('__next.'));if(first<0||first===parts.length-1)continue;
 const alias=path.join(outDir,...parts.slice(0,first),parts.slice(first).join('.'));
 if(!fs.existsSync(alias)){fs.copyFileSync(srcFile,alias);aliases++}
}
console.log('Static segment aliases:',aliases);
write('out/.nojekyll','');
write('out/index.html','<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>羽迹 AvianAtlas · 全球鸟类分布图鉴</title><meta http-equiv="refresh" content="0; url=./zh/"><body><a href="./zh/">打开羽迹</a> · <a href="./intro/">作品介绍</a></body></html>');
if(fs.existsSync(path.join(src,'showcase')))fs.cpSync(path.join(src,'showcase'),path.join(dir,'out/intro'),{recursive:true});
console.log('Export ready: .pages-build/out');
