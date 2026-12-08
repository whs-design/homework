import { createServer } from 'node:http';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { resolve, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import JSZip from 'jszip';
import sharp from 'sharp';
import {openStore, fields, kinds, types, coverage, now, sha, uid, ruleVersion} from './db.mjs';
import {csv, parseCsv, readSheet, xlsx, mapBooks, bookColumns, imageInfo, colors, literatureText, word, packageZip} from './formats.mjs';
import {configuration, searchResources, searchBookImages, completion, roles} from './providers.mjs';
import {downloadBookImage, normalizedISBN, previewableImage} from './domestic-images.mjs';
import {comparisonDimension, comparisonDimensions, comparisonObservationStatuses} from '../public/comparison-dimensions.js';
import {layers,subjects,groupFields,codingMatrix,chartRows,bookAttribute,mechanisms} from '../public/atlas-data.js';
import {caseTags,caseDimensions,compareCases,comparisonCSV} from '../public/cross-case-data.js';
import {catalog as exhibitionCovers} from '../public/cover-study-catalog.js';
import {collectionParts,collectionStates,physicalFields,physicalStates,profileFields,sequenceRoles,sequenceCategories,studyAreas} from '../public/book-study.js';

const root=fileURLToPath(new URL('..',import.meta.url));
const store=openStore();
const config=configuration(store.dir);
const port=Number(process.env.PORT||4173);
const running=new Map();
const imageLookups=new Map();
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.jpg':'image/jpeg','.png':'image/png','.gif':'image/gif','.webp':'image/webp','.avif':'image/avif','.heic':'image/heic','.tiff':'image/tiff','.svg':'image/svg+xml','.pdf':'application/pdf','.txt':'text/plain; charset=utf-8','.bib':'text/plain; charset=utf-8','.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
const requireThat=(condition,message,status=400)=>{if(!condition) throw Object.assign(new Error(message),{status});};
const send=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
const download=(res,bytes,filename,type)=>{res.writeHead(200,{'Content-Type':type,'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(filename),'Cache-Control':'no-store'});res.end(bytes);};
function stream(res,path,type,attachment){
  const stat=statSync(path);
  res.writeHead(200,{'Content-Type':type,'Content-Length':stat.size,'Cache-Control':type?.startsWith('text/')?'no-store':'private, max-age=300',...(attachment?{'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(attachment)}:{})});
  createReadStream(path).pipe(res);
}
async function bytes(req,max=2_000_000){
  requireThat(Number(req.headers['content-length']||0)<=max,'文件超过大小限制',413);
  const chunks=[];let received=0;
  for await(const chunk of req){
    received+=chunk.length;
    requireThat(received<=max,'文件超过大小限制',413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function body(req){
  requireThat(req.headers['content-type']?.startsWith('application/json'),'请求必须为 JSON',415);
  const payload=JSON.parse((await bytes(req)).toString('utf8'));
  requireThat(payload&&typeof payload==='object'&&!Array.isArray(payload),'请求格式错误');
  return payload;
}
const strip=({id,kind,project,created,updated,...data})=>data;
const clean=(kind,source)=>Object.fromEntries((fields[kind]||[]).filter(key=>source[key]!==undefined).map(key=>{
  const v=source[key];
  return [key,typeof v==='string'?v.trim():v];
}));
const httpUrl=value=>{try{return ['https:','http:'].includes(new URL(value).protocol);}catch{return false;}};
const needs=(p,id,kind)=>{const row=store.find(p,id,kind);requireThat(row,'找不到相关记录',404);return row;};
const evidenceKinds=new Set(['asset','analysis','coding','comparison','literature','finding','measurement','resource']);
function evidence(p,ids,self){
  requireThat(Array.isArray(ids)&&ids.length<=100,'证据引用格式错误');
  for(const id of ids) requireThat(id!==self&&evidenceKinds.has(needs(p,id).kind),'证据类型不支持');
  return [...new Set(ids)];
}
function brief(record){
  if(record.kind==='literature'){
    const {text,...summary}=record;
    return {...summary,hasText:!!text?.some(x=>x.text.trim())};
  }
  if(record.kind==='comparisonRun'){
    const {rows,plates,...summary}=record;
    return summary;
  }
  if(record.kind==='job'){
    const {context,...summary}=record;
    return summary;
  }
  return record;
}
function metrics(p){
  const all=store.list(p), books=all.filter(x=>x.kind==='book'), assets=all.filter(x=>x.kind==='asset');
  const manuals=all.filter(x=>x.kind==='manual'), codings=all.filter(x=>x.kind==='coding');
  const reviews=all.filter(x=>x.kind==='review');
  const validReviews=c=>reviews.filter(r=>r.coding===c.id&&r.codingVersion===c.version);
  const effective=c=>validReviews(c).length>0&&validReviews(c).every(r=>r.status==='已通过'&&r.value===validReviews(c)[0].value)&&manuals.some(m=>m.id===c.manual&&m.version===c.manualVersion);
  const approved=codings.filter(effective).map(c=>({...c,approvedValue:validReviews(c)[0].value}));
  const complete=books.map(b=>({id:b.id,title:b.title,code:b.code,coverage:coverage.filter(type=>assets.some(a=>a.book===b.id&&a.category===type)).length}));
  return {all,books,assets,approved,complete,codings,reviews,summary:{
    books:books.length,pilot:books.filter(b=>b.pilotEnabled).length,
    assets:assets.length,coveredBooks:new Set(assets.map(a=>a.book)).size,
    completeness:books.length?Math.round(100*complete.reduce((sum,b)=>sum+b.coverage,0)/(books.length*coverage.length)):0,
    analyses:all.filter(x=>x.kind==='analysis').length,reviewed:approved.length,
    findings:all.filter(x=>x.kind==='finding'&&x.status==='已确认').length,chapters:all.filter(x=>x.kind==='chapter').length,
    finalized:all.filter(x=>x.kind==='chapter'&&x.status==='定稿').length,
    pilotReviewed:new Set(approved.filter(c=>c.phase==='预编码').map(c=>c.book)).size
  }};
}
function valueValid(manual,value){
  requireThat(typeof value==='string'&&value.trim(),'请填写编码值');
  if(value==='不适用') return;
  if(manual.valueType==='数值') requireThat(Number.isFinite(Number(value)),'数值变量须填写数字');
  if(['单选','多选'].includes(manual.valueType)){
    const options=(manual.options||'').split(/[,，\n]/).map(s=>s.trim()).filter(Boolean);
    const selected=manual.valueType==='单选'?[value]:value.split(/[,，\n]/).map(s=>s.trim());
    requireThat(selected.every(item=>options.includes(item)),'编码值不在手册选项内');
  }
}

function validateComparison(p,data){
  requireThat(Array.isArray(data.books)&&new Set(data.books).size>=2&&data.books.length<=25,'请选择 2–25 本图书');
  data.books=[...new Set(data.books)];
  for(const id of data.books) needs(p,id,'book');
  data.assets ??= [];
  requireThat(Array.isArray(data.assets)&&data.assets.every(id=>data.books.includes(needs(p,id,'asset').book)),'对照图片须来自所选图书');
  data.assets=[...new Set(data.assets)];
  if(data.observations===undefined) return;
  requireThat(Array.isArray(data.observations)&&data.observations.length<=data.books.length*comparisonDimensions.length,'比较观察记录格式错误');
  const recorded=new Set();
  data.observations=data.observations.map(row=>{
    requireThat(row&&comparisonDimension(row.dimension)&&data.books.includes(row.book),'比较维度或图书样本无效');
    const {dimension,book,observation='',interpretation='',evidence:refs=[]}=row;
    const key=dimension+':'+book;
    requireThat(!recorded.has(key),'同一本书的同一维度只能有一条观察记录');
    recorded.add(key);
    requireThat(typeof observation==='string'&&typeof interpretation==='string'&&observation.length<=6000&&interpretation.length<=6000,'观察和阐释须为不超过 6000 字符的文字');
    const status=row.status??(observation.trim()?'已观察':'证据不足');
    requireThat(comparisonObservationStatuses.includes(status),'比较观察状态无效');
    requireThat(Array.isArray(refs)&&refs.length<=50&&refs.every(id=>needs(p,id,'asset').book===book),'观察证据须来自对应的图书');
    return {dimension,book,status,observation:observation.trim(),interpretation:interpretation.trim(),evidence:[...new Set(refs)]};
  });
}

function mergeBookStudy(project,book,input,previous={}){
  const isObject=value=>value&&typeof value==='object'&&!Array.isArray(value);
  const readText=(value='')=>{
    requireThat(typeof value==='string'&&value.length<=3000,'研究字段须为不超过 3000 字符的文字');
    return value.trim();
  };
  const fieldRows=(value,key,allowed)=>{
    requireThat(Array.isArray(value)&&value.length<=allowed.length&&value.every(row=>isObject(row)&&allowed.includes(row[key])),'研究记录项目无效');
    requireThat(new Set(value.map(row=>row[key])).size===value.length,'研究记录项目重复');
    return value;
  };
  const asset=id=>{
    const row=needs(project,id,'asset');
    requireThat(row.book===book,'请选择该版本的原图');
    return row;
  };
  requireThat(isObject(input)&&Object.keys(input).every(key=>studyAreas.includes(key)),'整体设计档案格式无效');
  const data={...previous};
  if('profile' in input){
    requireThat(isObject(input.profile),'出版定位格式无效');
    data.profile=Object.fromEntries(profileFields.map(([key])=>[key,readText(input.profile[key])]));
  }
  if('checklist' in input){
    data.checklist=fieldRows(input.checklist,'part',collectionParts.map(([label])=>label)).map(({part,status='',note})=>{
      requireThat(!status||collectionStates.includes(status),'采集状态无效');
      return {part,status,note:readText(note)};
    });
  }
  if('sequence' in input){
    const rows=input.sequence;
    requireThat(Array.isArray(rows)&&rows.length<=8&&rows.every(row=>isObject(row)&&row.asset),'正文序列至多 8 张，每个位置须选一张原图');
    requireThat(new Set(rows.map(row=>row.asset)).size===rows.length,'正文序列中的原图不可重复');
    data.sequence=rows.map(row=>{
      const original=asset(row.asset);
      requireThat(sequenceCategories.includes(original.category)||previous?.sequence?.some(entry=>entry.asset===original.id),'请选择章首页、跨页或内页');
      requireThat(!row.role||sequenceRoles.includes(row.role),'页面用途无效');
      return Object.fromEntries(['asset','role','chapter','alignment','reason'].map(key=>[key,readText(row[key])]));
    });
  }
  if('physical' in input){
    data.physical=fieldRows(input.physical,'key',physicalFields.map(([key])=>key)).map(({key,value,status,source,evidence:refs=[]})=>{
      requireThat(physicalStates.includes(status),'装帧核验状态无效');
      requireThat(Array.isArray(refs)&&refs.length<=50,'装帧证据格式无效');
      for(const id of refs)asset(id);
      const origin=readText(source);
      if(['实物确认','文献确认','确认无此项'].includes(status)){
        requireThat(origin,'请填写实物核验方式或文献出处');
      }
      return {key,value:readText(value),status,source:origin,evidence:[...new Set(refs)]};
    });
  }
  return data;
}

function createRecord(p,kind,input,id){
  requireThat(fields[kind]&&!['project','asset','literature'].includes(kind),'记录类型不可直接创建');
  const previous=id?needs(p,id,kind):null;
  const data={...(previous?strip(previous):{}),...clean(kind,input)};
  if(['book','resource','finding','comparison','comparisonPlan','chapter','output','atlasNode'].includes(kind)) requireThat(typeof data.title==='string'&&data.title,'请填写标题');
  if(['book','finding'].includes(kind)&&data.caseTags!==undefined){
    requireThat(Array.isArray(data.caseTags)&&data.caseTags.every(tag=>caseTags.includes(tag)),'案例标签无效');
    data.caseTags=[...new Set(data.caseTags)];
  }
  if(kind==='book'){
    const existing=store.list(p,'book');
    data.isbn=String(data.isbn||'').replace(/[^0-9xX]/g,'').toUpperCase();
    const editionKey=b=>String(b.edition||'').normalize('NFKC').replace(/\s/g,'').toLowerCase();
    requireThat(!existing.some(b=>b.id!==id&&((data.code&&b.code===data.code)||
      (data.isbn&&b.isbn===data.isbn&&(!editionKey(data)||!editionKey(b)||editionKey(data)===editionKey(b))))),
    '样本编号已存在，或同 ISBN 需要为各档案填写不同的版次／印次',409);
    data.progress||='待采集';
    if(input.study!==undefined)data.study=mergeBookStudy(p,id,input.study,previous?.study);
  }
  if(kind==='resource'){
    requireThat(httpUrl(data.url),'请填写有效来源网址');
    if(!previous){
      data.book=needs(p,input.book,'book').id;
      data.query=String(input.query||'');
      data.searchedAt=String(input.searchedAt||now());
    }
  }
  if(kind==='manual'){
    requireThat(data.name&&data.definition&&data.rules&&data.unit,'请填写变量名称、操作定义、判定规则和分析单元');
    requireThat(['定类','定序','定距','定比'].includes(data.variableType),'变量类型无效');
    requireThat(['单选','多选','数值','文本'].includes(data.valueType),'输入方式无效');
    requireThat(!['单选','多选'].includes(data.valueType)||data.options?.trim(),'请填写分类选项');
    if(previous&&JSON.stringify(strip(previous))===JSON.stringify(data)) return previous;
    data.version=(previous?.version||0)+1;
  }
  if(kind==='coding'){
    const manual=needs(p,input.manual||data.manual,'manual');
    const book=needs(p,input.book||data.book,'book');
    requireThat(['预编码','正式编码'].includes(data.phase),'请填写编码阶段');
    requireThat(data.phase!=='预编码'||book.pilotEnabled,'请先在档案中将本书加入预编码');
    valueValid(manual,data.value);
    requireThat(data.basis&&data.unitLabel&&data.analyst,'请填写分析单元标识、判断依据及编码者');
    data.assets=input.assets||data.assets||[];
    requireThat(Array.isArray(data.assets)&&data.assets.length&&data.assets.every(x=>needs(p,x,'asset').book===book.id),'请选择同版本的原图作为编码证据');
    data.manual=manual.id; data.manualVersion=manual.version; data.book=book.id;
    data.version=(previous?.version||0)+1;
    if(input.analysis||data.analysis){
      const analysis=needs(p,input.analysis||data.analysis,'analysis');
      requireThat(analysis.book===book.id,'AI分析与书目不一致');
      data.analysis=analysis.id;data.origin='AI候选 / 人工摘录';
    }else data.origin='人工';
  }
  if(kind==='comparisonPlan'){
    requireThat(data.title.length<=200,'比较方案名称过长');
    requireThat(Array.isArray(data.books)&&data.books.length>=2&&data.books.length<=250&&new Set(data.books).size===data.books.length,
      '请选择至少两本不同版本的图书');
    data.books.forEach(id=>needs(p,id,'book'));
    requireThat(!data.part||types.includes(data.part),'图版部位无效');
    requireThat(['预编码','正式编码'].includes(data.phase),'编码阶段无效');
    requireThat(!data.dimension||caseDimensions.some(([key])=>key===data.dimension),'编码维度无效');
    requireThat(typeof (data.feature??'')==='string'&&(data.feature||'').length<=200,'视觉取值无效');
    requireThat(data.filters&&!Array.isArray(data.filters)&&typeof data.filters==='object'&&Object.entries(data.filters).every(
      ([key,value])=>groupFields.some(([field])=>field===key)&&typeof value==='string'&&value.length<=500),'出版属性筛选无效');
    requireThat(['book','category'].includes(data.axis)&&['matrix','network'].includes(data.panel),'比较视图无效');
  }
  if(kind==='comparison') validateComparison(p,data);
  if(['finding','chapter','output'].includes(kind)) data.evidence=evidence(p,data.evidence||[],id);
  if(['chapter','output'].includes(kind)&&input.evidence){
    const already=new Set(previous?.evidence||[]);
    requireThat(data.evidence.every(key=>{
      const row=needs(p,key);
      return already.has(key)||row.kind!=='finding'||row.status==='已确认';
    }),'论文引用与成果仅可加入已经人工确认的研究发现');
  }
  const relationIds=(input,types)=>{
    requireThat(Array.isArray(input)&&input.length<=100,'关联记录格式错误');
    for(const key of input)requireThat(key!==id&&types.includes(needs(p,key).kind),'关联类型无效');
    return [...new Set(input)];
  };
  if(kind==='finding'){
    data.counterEvidence=evidence(p,data.counterEvidence||[],id);
    data.variables=relationIds(data.variables||[],['manual']);
    data.books=relationIds(data.books||[],['book']);
    requireThat(['研究假设','待补充证据','待人工审核','已确认','已否定'].includes(data.status),'研究发现状态无效');
    if(data.status==='已确认') requireThat(data.claim&&data.evidence.length&&data.evidence.some(key=>{
      const record=needs(p,key);
      if(record.kind==='asset'||record.kind==='literature') return true;
      if(record.kind==='coding') return metrics(p).approved.some(c=>c.id===key);
      return false;
    }),'确认论点至少需要原图、文献或通过复核的编码');
    if(data.chapter) needs(p,data.chapter,'chapter');
  }
  if(kind==='atlasNode'){
    requireThat(layers.includes(data.layer)&&['研究假设','待补充证据','待人工审核','已确认','已否定','已归档'].includes(data.status),'节点层级或研究状态无效');
    requireThat(!data.subject||subjects.includes(data.subject),'表达主体无效');
    requireThat(!data.mechanismKey||mechanisms.includes(data.mechanismKey),'机制方向无效');
    data.links=relationIds(data.links||[],['book','manual','finding','atlasNode','chapter','comparison']);
    data.evidence=evidence(p,data.evidence||[],id);
    if(data.status==='已确认'){
      requireThat(data.evidence.some(ref=>['asset','literature','coding'].includes(needs(p,ref).kind)&&
        (needs(p,ref).kind!=='coding'||metrics(p).approved.some(row=>row.id===ref))),'确认节点须关联原图、文献或通过复核的编码');
      if(data.layer===layers[7])requireThat(data.conditions&&data.links.some(ref=>{
        const row=needs(p,ref);
        return row.kind==='finding'&&row.status==='已确认';
      }),'确认策略须连接已确认的研究发现并说明适用条件');
    }
    if(data.mergedInto){
      const target=needs(p,data.mergedInto,'atlasNode');
      requireThat(target.id!==id&&!target.mergedInto&&target.status!=='已归档'&&target.layer===data.layer,'请选择同层级的有效归并目标');
      data.status='已归档';
    }
  }
  const labels={book:'图书档案',manual:'编码手册',coding:'编码记录',comparison:'比较报告',finding:'研究发现',resource:'检索资源',chapter:'论文章节',output:'研究成果',atlasNode:'图谱节点'};
  return store.transaction(()=>store.put(p,kind,data,id,{label:kind==='chapter'&&previous?'':(previous?'更新':'新增')+labels[kind]+' · '+(data.title||data.name||data.unitLabel)}));
}

const assetCategory=name=>{
  const patterns=[['封面',/COV[-_]?F|封面|front/i],['封底',/COV[-_]?B|封底|back/i],['书脊',/SPINE|书脊/i],['环衬',/\bEND\b|环衬/i],['扉页',/(^|[_ -])TP([_. -]|$)|扉页/i],['版权页',/(^|[_ -])CP([_. -]|$)|版权/i],['目录',/TOC|目录/i],['章首页',/(^|[_ -])CH\d*([_. -]|$)|章首页/i],['跨页',/(^|[_ -])SP\d*([_. -]|$)|跨页/i],['内页',/(^|[_ -])IN\d*([_. -]|$)|内页|正文/i],['地图',/MAP|地图/i],['文献',/DOC|文献/i],['信息图',/INFO|信息图/i],['材料',/MAT|材料/i],['装订',/BIND|装订/i],['插图',/插图|ILL\d/i]];
  return patterns.find(([,rx])=>rx.test(name))?.[0]||'待分类';
};

function plateMetadata(record,input){
  const data={...strip(record),...clean('asset',input)};
  requireThat(types.includes(data.category),'图像类别无效');
  data.page??='';
  requireThat(typeof data.page==='string'&&data.page.length<=160,'页码或位置无效');
  requireThat(!data.unit||/^P[1-5]$/.test(data.unit),'预编码单元无效');
  requireThat(Number.isFinite(Number(data.order)),'需要有效顺序');
  if(data.annotations) requireThat(Array.isArray(data.annotations)&&data.annotations.length<=100&&data.annotations.every(validRegion),'无效的局部标注');
  if(input.confirmCatalog===true){
    requireThat(data.category!=='待分类'&&data.page,'确认前须填写部位及页码或位置');
    data.cataloguedAt=now();
  }else if(data.category!==record.category||data.page!==record.page)delete data.cataloguedAt;
  return data;
}

async function storeAsset(p,book,image,name,category,origin){
  const {ext,thumbnail,width,height}=await imageInfo(image);
  if(origin)requireThat(width>=24&&height>=24,'源站返回的是占位图，无法入档');
  const signature=sha(image);
  return store.transaction(()=>{
    const same=store.list(p,'asset').filter(a=>a.book===book.id);
    const duplicate=same.find(a=>a.digest===signature);
    if(duplicate){
      const origins=duplicate.origins||[];
      if(origin&&!origins.some(row=>row.url===origin.url&&row.image===origin.image)){
        const asset=store.put(p,'asset',{...strip(duplicate),origins:[...origins,origin]},duplicate.id);
        return {asset,duplicate:true};
      }
      return {asset:duplicate,duplicate:true};
    }
    const asset=store.put(p,'asset',{
      book:book.id,filename:name||[book.code,category,origin.provider].filter(Boolean).join('_')+'.'+ext,
      category,file:store.write(image,ext),thumb:store.write(thumbnail,'webp'),width,height,size:image.length,
      digest:signature,order:Math.max(0,...same.map(a=>a.order||0))+1,page:'',unit:'',annotations:[],
      ...(origin?{origins:[origin]}:{})
    },undefined,{label:'归档图片 · '+(book.code||book.title)+' / '+category});
    return {asset,duplicate:false};
  });
}
const lookupLifetime=15*60*1000;
function saveImageLookup(project,book,items){
  const now=Date.now();
  for(const [key,lookup] of imageLookups)if(lookup.expires<now)imageLookups.delete(key);
  while(imageLookups.size>=20)imageLookups.delete(imageLookups.keys().next().value);
  const id=uid();
  const candidates=items.slice(0,45).map((row,index)=>({...row,id:id+'-'+index}));
  imageLookups.set(id,{project,book:book.id,year:book.year,isbn:book.isbn,expires:now+lookupLifetime,candidates});
  return candidates;
}
function findImageCandidate(project,book,id=''){
  const lookup=imageLookups.get(String(id).slice(0,36));
  const item=lookup?.candidates.find(row=>row.id===id);
  requireThat(item&&lookup.project===project&&lookup.book===book.id&&lookup.expires>=Date.now(),'查图结果已失效，请重新查图',404);
  requireThat(lookup.isbn===book.isbn&&lookup.year===book.year,'图书版本已更新，请重新查图',409);
  return item;
}

function comparisonReport(p,record){
  const bookName=id=>{
    const book=needs(p,id,'book');
    return [book.code,book.title,book.year,book.isbn?'ISBN '+book.isbn:''].filter(Boolean).join(' · ');
  };
  const observationRows=record.observations||[];
  const dimensions=comparisonDimensions.flatMap(dimension=>{
    const rows=observationRows.filter(row=>row.dimension===dimension.id);
    if(!rows.length) return [];
    return [[dimension.title,'观察要点　'+dimension.observe,'研究追问　'+dimension.question,...rows.map(row=>[
      bookName(row.book)+'　'+row.status,
      row.observation&&'客观观察　'+row.observation,
      row.interpretation&&'研究阐释　'+row.interpretation,
      row.evidence?.length&&'原图证据　'+row.evidence.map(id=>'['+id+']').join('、')
    ].filter(Boolean).join('\n'))].join('\n\n')];
  });
  const summary=[['category','对照方式'],['common','共同特征'],['differences','差异与具体位置'],['context','可能的出版语境'],['counter','反例'],['conclusion','现有证据支持的结论'],['pending','仍待验证']]
    .flatMap(([field,label])=>record[field]?[label+'\n'+record[field]]:[]);
  const imageIds=[...new Set([...(record.assets||[]),...observationRows.flatMap(row=>row.evidence||[])])];
  const refs=imageIds.map(id=>{
    const image=needs(p,id,'asset');
    const sources=[...new Set((image.origins||[]).map(origin=>origin.url).filter(httpUrl))];
    return ['['+id+']',bookName(image.book),image.category,image.page||'页码待录',image.filename,...sources].join(' · ');
  });
  return ['样本\n'+record.books.map(bookName).join('\n'),...dimensions,...summary,refs.length&&'证据定位\n'+refs.join('\n')].filter(Boolean).join('\n\n');
}

function reportSections(p,records){
  return records.map(r=>{
    if(r.kind==='comparison') return {title:r.title,body:comparisonReport(p,r)};
    if(r.kind==='finding'){
      const approved=new Map(metrics(p).approved.map(row=>[row.id,row]));
      const locate=id=>{
        const row=needs(p,id);
        if(row.kind==='coding'){
          const code=approved.get(id);
          return '['+id+'] '+[store.find(p,row.manual)?.name,row.unitLabel,'手册 v'+row.manualVersion,code?'复核值 '+code.approvedValue:'待复核',row.assets.join(' / ')].filter(Boolean).join(' · ');
        }
        if(row.kind==='asset')return '['+id+'] '+[store.find(p,row.book)?.title,row.category,row.page?'p. '+row.page:'页码待录',row.origins?.[0]?.url].filter(Boolean).join(' · ');
        return '['+id+'] '+[row.title||row.name||row.kind,row.reference,row.doi].filter(Boolean).join(' · ');
      };
      const fields=[['研究问题',r.question],['研究发现',r.claim],['共性',r.common],['差异',r.difference],['解释路径',r.interpretation],['形象表达与证据',r.partyEvidence],['其他解释',r.alternative],['反例',r.counter],['适用边界',r.limits],['策略建议',r.strategy],['论文段落定位',r.paragraph],
        ['支持证据',(r.evidence||[]).map(locate).join('\n')],['反例证据',(r.counterEvidence||[]).map(locate).join('\n')]];
      return {title:r.title,body:fields.filter(([,v])=>v).map(([label,v])=>label+'\n'+v).join('\n\n')};
    }
    const refs=(r.evidence||[]).map(key=>{const e=needs(p,key);const book=e.book&&store.find(p,e.book,'book');return '['+e.id+'] '+(book?book.code+' '+book.title+' · ':'')+(e.title||e.filename||e.kind)+(e.page?' · '+e.page:'');});
    return {title:r.title,body:(r.body||r.claim||'')+(refs.length?'\n\n证据定位\n'+refs.join('\n'):'')};
  });
}

function statRows(m,manual,phase){
  const scope=m.codings.filter(c=>(!manual||c.manual===manual)&&(!phase||c.phase===phase));
  const eligible=m.approved.filter(c=>(!manual||c.manual===manual)&&(!phase||c.phase===phase));
  const freq={};
  for(const c of eligible){
    const rule=m.all.find(x=>x.id===c.manual);
    const values=rule?.valueType==='多选'&&c.approvedValue!=='不适用'?c.approvedValue.split(/[,，\n]/).map(v=>v.trim()):[c.approvedValue];
    for(const value of new Set(values)){
      const key=rule.name+' ['+rule.unit+'] / '+value;
      freq[key]=(freq[key]||0)+1;
    }
  }
  const agreement=[];
  for(const manualId of new Set(scope.map(c=>c.manual))){
    const rule=m.all.find(x=>x.id===manualId);
    if(!rule||!['单选','多选'].includes(rule.valueType)) continue;
    const pairs=new Map();
    for(const c of scope.filter(c=>c.manual===manualId&&c.manualVersion===rule.version)){
      const reviews=m.reviews.filter(r=>r.coding===c.id&&r.codingVersion===c.version&&r.value);
      for(let i=0;i<reviews.length;i++) for(let j=i+1;j<reviews.length;j++){
        const [a,b]=[reviews[i],reviews[j]].sort((a,b)=>a.reviewer.localeCompare(b.reviewer));
        const key=JSON.stringify([a.reviewer,b.reviewer]);
        const sample=pairs.get(key)||[];
        sample.push([a.value,b.value]);pairs.set(key,sample);
      }
    }
    for(const [key,sample] of pairs){
      const n=sample.length, observed=sample.filter(([a,b])=>a===b).length/n;
      const categories=new Set(sample.flat());
      const expected=[...categories].reduce((sum,c)=>sum+sample.filter(x=>x[0]===c).length*sample.filter(x=>x[1]===c).length/(n*n),0);
      agreement.push({variable:rule.name,reviewers:JSON.parse(key),n,observed,kappa:n>=2&&expected<1?(observed-expected)/(1-expected):null});
    }
  }
  return {n:scope.length,approved:eligible.length,missing:scope.length-eligible.length,freq,agreement,coverage:m.complete};
}

function bookBundle(p,id,res){
  const book=needs(p,id,'book'), all=store.list(p);
  const directly=all.filter(row=>row.book===id);
  const directIds=new Set([id,...directly.map(row=>row.id)]);
  const contextual=all.filter(row=>['comparison','comparisonPlan','comparisonRun','finding','atlasNode','output','chapter'].includes(row.kind)&&
    [...(row.books||[]),...(row.evidence||[]),...(row.counterEvidence||[]),...(row.assets||[]),...(row.links||[])].some(key=>directIds.has(key)));
  const relatedIds=new Set(contextual.flatMap(row=>[...(row.evidence||[]),...(row.counterEvidence||[]),...(row.variables||[])]));
  const records=[book,...directly.filter(row=>row.kind!=='job'),...contextual,...all.filter(row=>
    (row.kind==='review'&&directIds.has(row.coding))||
    (row.kind==='manual'&&(relatedIds.has(row.id)||directly.some(ref=>ref.manual===row.id)))||
    (row.kind==='literature'&&relatedIds.has(row.id)))];
  const unique=[...new Map(records.map(row=>[row.id,row])).values()];
  const filenames=new Map();
  const zip=new JSZip();
  const safe=value=>String(value||'').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').replace(/^\.+/,'').slice(0,100);
  let n=0;
  for(const row of unique){
    if(!row.file)continue;
    requireThat(/^[a-f0-9]{64}\.[a-z0-9]{1,10}$/.test(row.file),'原始文件标识异常',422);
    const path=store.file(row.file);
    requireThat(statSync(path,{throwIfNoEntry:false})?.isFile(),'缺少原始文件 · '+row.filename,422);
    const dir=row.kind==='asset'?'原始图版/'+safe(row.category):'附件';
    const extension=extname(row.file);
    const label=safe(basename(row.filename||'',extname(row.filename||'')))||row.id;
    const name=dir+'/'+String(++n).padStart(3,'0')+'_'+label+extension;
    filenames.set(row.id,name);
    zip.file(name,createReadStream(path),{compression:'STORE'});
  }
  const history=Object.fromEntries(unique.map(row=>[row.id,store.revisions(row.id)]).filter(([,versions])=>versions.length));
  zip.file('研究材料.json',JSON.stringify({exportedAt:now(),book,files:Object.fromEntries(filenames),records:unique,history},null,2));
  zip.file('图版清单.csv',csv([['文件','部位','页码或位置','编目核对时间','来源'],
    ...directly.filter(row=>row.kind==='asset').map(row=>[filenames.get(row.id),row.category,row.page,row.cataloguedAt,
      (row.origins||[]).map(origin=>origin.url).filter(Boolean).join(' / ')||row.note||''])]));
  const filename=(safe(book.code)||'图书')+'-'+safe(book.title)+'-研究材料.zip';
  res.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(filename),'Cache-Control':'no-store'});
  const output=zip.generateNodeStream({streamFiles:true,compression:'DEFLATE'});
  output.on('error',error=>res.destroy(error));
  res.on('close',()=>{if(!res.writableFinished)output.destroy();});
  output.pipe(res);
}

function runComparisonPlan(p,plan){
  const m=metrics(p);
  const result=compareCases({books:m.books,records:m.all,reviewed:Object.fromEntries(m.approved.map(row=>[row.id,row.approvedValue]))},
    {...plan,ids:plan.books});
  requireThat(result.samples.length>=2,'按当前筛选条件不足两本，请调整后重跑');
  return store.put(p,'comparisonRun',{
    title:plan.title,plan:plan.id,books:result.samples.map(book=>book.id),part:plan.part,
    phase:plan.phase,dimension:plan.dimension,feature:plan.feature,filters:plan.filters,axis:plan.axis,panel:plan.panel,
    manuals:result.manuals.map(({id,name,unit,version})=>({id,name,unit,version})),assets:result.report.flatMap(row=>row.assets.map(asset=>asset.id)),
    plates:result.report.flatMap(row=>row.assets.map(({id,book,category,page,filename,origins})=>({id,book,category,page,filename,origins}))),
    rows:comparisonCSV(result)
  },undefined,{label:'运行比较方案 · '+plan.title});
}

async function backup(p,res){
  const rows=store.list(p);
  const history=Object.fromEntries(rows.map(r=>[r.id,store.revisions(r.id)]).filter(([,v])=>v.length));
  const manifest={version:1,project:store.project(p),rows,history,events:store.events(p)};
  const files=[...new Set(rows.flatMap(r=>[r.file,r.thumb]).filter(Boolean))];
  const buffer=await packageZip([['research.json',JSON.stringify(manifest,null,2)],...files.map(key=>['files/'+key,readFileSync(store.file(key))])]);
  download(res,buffer,'ScholarSpace-'+p+'.zip','application/zip');
}

async function restore(buffer){
  const zip=await JSZip.loadAsync(buffer);
  const manifest=JSON.parse(await zip.file('research.json')?.async('string')||'null');
  requireThat(manifest?.version===1&&manifest.project?.title&&Array.isArray(manifest.rows)&&manifest.rows.length<=20000,'未识别的 ScholarSpace 备份');
  const ids=new Map(manifest.rows.map(r=>[r.id,uid()]));
  requireThat(ids.size===manifest.rows.length&&manifest.rows.every(r=>kinds.has(r.kind)),'备份记录无效');
  const mapLink=x=>ids.get(x)||x;
  const remap=data=>{
    for(const key of ['book','manual','coding','analysis','chapter','asset','result','mergedInto','plan']) if(data[key]) data[key]=mapLink(data[key]);
    for(const key of ['books','assets','evidence','links','variables','counterEvidence']) if(Array.isArray(data[key])) data[key]=data[key].map(mapLink);
    if(data.codingSpec) data.codingSpec=remap(data.codingSpec);
    if(Array.isArray(data.plates))data.plates=data.plates.map(row=>({...row,id:mapLink(row.id),book:mapLink(row.book)}));
    if(Array.isArray(data.manuals))data.manuals=data.manuals.map(row=>({...row,id:mapLink(row.id)}));
    if(Array.isArray(data.observations)) data.observations=data.observations.map(remap);
    if(data.study){
      if(Array.isArray(data.study.sequence)) data.study.sequence=data.study.sequence.map(remap);
      if(Array.isArray(data.study.physical)) data.study.physical=data.study.physical.map(remap);
    }
    return data;
  };
  const files=[...new Set(manifest.rows.flatMap(r=>[r.file,r.thumb]).filter(Boolean))];
  for(const file of files){
    requireThat(/^[a-f0-9]{64}\.[a-z0-9]{1,10}$/.test(file),'备份文件路径无效');
    const entry=zip.file('files/'+file);
    requireThat(entry,'备份缺少文件 '+file);
    const data=await entry.async('nodebuffer');
    requireThat(file.startsWith(sha(data)+'.'),'备份文件指纹不符');
    store.write(data,file.split('.')[1]);
  }
  return store.transaction(()=>{
    const project=store.saveProject({...clean('project',manifest.project),name:(manifest.project.name||manifest.project.title)+'（恢复副本）'});
    for(const r of manifest.rows){
      const data=remap(strip(r));
      if(r.kind==='job'&&data.status==='运行中') data.status='中断';
      store.put(project.id,r.kind,data,ids.get(r.id));
      store.db.prepare('UPDATE records SET created=?,updated=? WHERE id=?').run(r.created||now(),r.updated||now(),ids.get(r.id));
      for(const version of (manifest.history?.[r.id]||[]).slice().reverse()) store.db.prepare('INSERT INTO revisions(record,data,created) VALUES(?,?,?)').run(ids.get(r.id),JSON.stringify(remap(version.data)),version.created||now());
    }
    for(const event of (manifest.events||[]).slice().reverse()) store.db.prepare('INSERT INTO events(project,label,created) VALUES(?,?,?)').run(project.id,String(event.label),event.created||now());
    store.activity(project.id,'从项目备份恢复');
    return project;
  });
}
async function runAI(p,input){
  requireThat(input.consent===true,'请确认外发资料范围');
  requireThat(roles[input.role],'请选择科研角色');
  const prompt=String(input.prompt||'').trim().slice(0,18000);
  requireThat(prompt,'请填写分析任务');
  const assets=[...new Set(input.assets||[])].map(id=>needs(p,id,'asset'));
  requireThat(assets.length<=12,'每次最多发送 12 张图片');
  const pData=store.project(p);
  const picked=evidence(p,input.evidence||[]).map(id=>needs(p,id));
  const m=metrics(p);
  requireThat(picked.every(x=>x.kind!=='coding'||m.approved.some(c=>c.id===x.id)),'AI 论证仅使用已复核编码');
  const context=[{project:pData.title,method:pData.method,scope:pData.scope,questions:pData.questions}];
  let dimension;
  if(input.comparisonDimension!==undefined){
    dimension=comparisonDimension(input.comparisonDimension);
    requireThat(input.role==='compare'&&dimension,'比较研究的观察维度无效');
    context.push({comparisonDimension:dimension,guidance:'围绕该维度逐本记录可核验的事实和原图定位，将形象阐释写为待验证解释，并列出缺图、页面不可比以及其他证据限制。纸张、开本、印刷、装订和多媒体入口只记录有明确实物或文献证据的特征。'});
  }
  let codingSpec;
  if(input.codingSpec){
    const manual=needs(p,input.codingSpec.manual,'manual');
    const book=needs(p,input.codingSpec.book,'book');
    const unitLabel=String(input.codingSpec.unitLabel||'').trim();
    const phase=input.codingSpec.phase;
    requireThat(unitLabel&&assets.length&&assets.every(x=>x.book===book.id),'编码任务需要同一版本的原图与单元定位');
    requireThat(phase==='正式编码'||(phase==='预编码'&&book.pilotEnabled),'编码阶段或预编码样本无效');
    codingSpec={manual:manual.id,manualVersion:manual.version,book:book.id,unitLabel,phase};
    context.push({codingSpec,manual});
  }
  for(const item of picked) {
    if(item.kind==='literature'){
      const selected=(input.locators||{})[item.id];
      const excerpt=item.text?.filter(x=>selected&&String(x.page||x.position)===String(selected)).slice(0,2).map(x=>({...x,text:x.text.slice(0,6500)}))||[];
      context.push({id:item.id,title:item.title,author:item.author,reference:item.reference,excerpt});
    }else if(item.kind==='coding'){
      const confirmed=m.approved.find(c=>c.id===item.id);
      context.push({id:item.id,rule:item.manual,manualVersion:item.manualVersion,page:item.unitLabel,value:confirmed.approvedValue,assets:item.assets,basis:item.basis});
    }else context.push(item);
  }
  requireThat(JSON.stringify(context).length<=100000,'文字材料过长，请缩小选取范围');
  const books=[...new Set(assets.map(x=>x.book))].map(id=>needs(p,id,'book'));
  context.push(...books.map(({id,code,title,isbn,year,publisher,verification})=>({id,code,title,isbn,year,publisher,verification})));
  const conf=config.read();
  const model=assets.length?conf.visionModel:conf.textModel;
  requireThat(model,'请在系统设置配置'+(assets.length?'多模态':'文本')+'模型');
  const signature=sha(JSON.stringify({model,base:conf.base,role:input.role,prompt,context,assets:assets.map(({id,file,page,category})=>({id,file,page,category})),rules:ruleVersion}));
  const cached=store.list(p,'job').find(r=>r.signature===signature&&['已完成','运行中'].includes(r.status));
  if(cached) return cached;
  const controller=new AbortController();
  const job=store.put(p,'job',{title:roles[input.role][0],role:input.role,model,prompt,context,assets:assets.map(x=>x.id),evidence:picked.map(x=>x.id),rules:ruleVersion,provider:conf.base,signature,codingSpec,comparisonDimension:dimension?.id,status:'运行中'});
  running.set(job.id,controller);
  void (async()=>{
    const snapshot=strip(job);
    try {
      const data=await completion(conf,{role:input.role,model,prompt,context,signal:AbortSignal.any([controller.signal,AbortSignal.timeout(150_000)]),images:assets.map(a=>({path:store.file(a.file),label:'证据 ['+a.id+'] · '+a.category+' · '+(a.page||'页码未录')+' · '+a.filename}))});
      if(controller.signal.aborted) throw new Error('任务取消');
      store.transaction(()=>{
        const result=store.put(p,'analysis',{title:job.title,job:job.id,role:input.role,book:books.length===1?books[0].id:'',assets:job.assets,evidence:job.evidence,codingSpec,comparisonDimension:job.comparisonDimension,...data});
        store.put(p,'job',{...snapshot,status:'已完成',result:result.id,usage:data.usage,finished:now()},job.id,{label:'AI任务完成 · '+job.title});
      });
    } catch(error){
      const status=controller.signal.aborted?'已取消':'失败';
      store.put(p,'job',{...snapshot,status,error:status==='已取消'?'研究者取消请求':error.name==='TimeoutError'?'模型请求超时':error.message,finished:now()},job.id);
    } finally {running.delete(job.id);}
  })();
  return job;
}

async function api(req,res,url){
  const [, ,area,p,entity,key,action]=url.pathname.split('/');
  const method=req.method;
  if(area==='projects'&&!p){
    if(method==='GET') return send(res,store.projects());
    if(method==='POST'){
      const data=clean('project',await body(req));
      requireThat(data.title,'请填写论文题目');
      return send(res,store.transaction(()=>store.saveProject(data)),201);
    }
  }
  if(area==='settings'){
    if(method==='GET') return send(res,config.summary());
    if(method==='PUT') return send(res,config.save(await body(req)));
    if(method==='POST'&&p==='test'){
      const input=await body(req);
      requireThat(input.consent===true,'请确认连接测试');
      const conf=config.read();
      if(['google','brave','internetArchive','openLibrary'].includes(input.provider)){
        const result=await searchResources({title:'Pride and Prejudice',isbn:'9780141439518'},conf,[input.provider]);
        requireThat(!result.errors.length,result.errors.join('，'),502);
        return send(res,{ok:true,count:result.items.length});
      }
      const vision=input.provider==='vision';
      const images=[];
      if(vision){
        const data=await sharp({create:{width:64,height:64,channels:3,background:'#a3332d'}}).png().toBuffer();
        images.push({path:store.file(store.write(data,'png')),label:'连接测试色块'});
      }
      const data=await completion(conf,{connection:true,model:vision?conf.visionModel:conf.textModel,images});
      return send(res,{ok:true,model:data.providerModel,usage:data.usage});
    }
  }
  if(area==='restore'&&method==='POST') return send(res,await restore(await bytes(req,300_000_000)),201);
  requireThat(area==='projects'&&p&&store.project(p),'找不到论文项目',404);
  if(!entity&&method==='GET'){
    const m=metrics(p);
    return send(res,{project:store.project(p),records:m.all.map(brief),summary:m.summary,events:store.events(p),coverage:m.complete,reviewed:m.approved.map(x=>x.id),reviewedValues:Object.fromEntries(m.approved.map(x=>[x.id,x.approvedValue])),settings:config.summary()});
  }
  if(!entity&&method==='PUT'){
    const data={...strip(store.project(p)),...clean('project',await body(req))};
    requireThat(data.title,'请填写论文题目');
    return send(res,store.transaction(()=>store.saveProject(data,p)));
  }
  if(entity==='records'&&method==='POST') return send(res,createRecord(p,key,await body(req)),201);
  if(entity==='record'){
    const rec=needs(p,key);
    if(method==='GET'&&action==='history') return send(res,store.revisions(key));
    if(method==='GET'&&action==='file'){
      const file=url.searchParams.has('thumb')?rec.thumb:rec.file;
      requireThat(file&&/^[a-f0-9]{64}\.[a-z0-9]{1,10}$/.test(file),'原始文件不存在',404);
      const type=mime[extname(file)]||'application/octet-stream';
      return stream(res,store.file(file),type,url.searchParams.has('download')||!mime[extname(file)]?rec.filename:undefined);
    }
    if(method==='GET') return send(res,rec);
    if(method==='PUT'){
      const input=await body(req);
      if(['asset','literature'].includes(rec.kind)){
        const data=rec.kind==='asset'?plateMetadata(rec,input):{...strip(rec),...clean(rec.kind,input)};
        return send(res,store.put(p,rec.kind,data,key));
      }
      return send(res,createRecord(p,rec.kind,input,key));
    }
  }
  if(entity==='import'&&method==='POST'){
    const name=basename(url.searchParams.get('name')||'bibliography.csv');
    const file=await bytes(req,25_000_000);
    requireThat(/\.(csv|tsv|xlsx)$/i.test(name),'支持 CSV、TSV 与 XLSX');
    const rows=/\.xlsx$/i.test(name)?await readSheet(file):parseCsv(file.toString('utf8'));
    const books=mapBooks(rows,name);
    requireThat(books.length&&books.length<=10000,'每次需要导入 1–10000 条书目');
    const existing=store.list(p,'book');
    const isbn=new Set(existing.map(b=>b.isbn).filter(Boolean));
    const codes=new Set(existing.map(b=>b.code).filter(Boolean));
    const keys=new Set(existing.map(b=>[b.title,b.publisher||'',b.year||''].join('|')));
    let added=0, skipped=0;
    store.transaction(()=>{
      for(const book of books){
        const identity=[book.title,book.publisher||'',book.year||''].join('|');
        if((book.isbn?isbn.has(book.isbn):keys.has(identity))||(book.code&&codes.has(book.code))){skipped++;continue;}
        if(book.isbn) isbn.add(book.isbn);
        if(book.code) codes.add(book.code);
        keys.add(identity);
        store.put(p,'book',{...book,progress:book.progress||'待采集'});added++;
      }
      store.activity(p,'书目导入 · 新增 '+added+' / 跳过 '+skipped);
    });
    return send(res,{added,skipped});
  }
  if(entity==='upload'&&method==='POST'){
    const name=basename(url.searchParams.get('name')||'');
    requireThat(name,'请指定文件名称');
    const file=await bytes(req,50_000_000);
    if(key==='literature'){
      const text=await literatureText(file,name);
      const ext=extname(name).slice(1).toLowerCase();
      return send(res,store.put(p,'literature',{title:name.replace(/\.[^.]+$/,''),filename:name,file:store.write(file,ext),text,size:file.length},undefined,{label:'导入文献 · '+name}),201);
    }
    const book=needs(p,key,'book');
    return send(res,await storeAsset(p,book,file,name,assetCategory(name)),201);
  }
  if(entity==='plate-check'&&method==='PUT'){
    const book=needs(p,key,'book');
    const {plates}=await body(req);
    requireThat(Array.isArray(plates)&&plates.length>0&&plates.length<=100,'每次核对 1–100 张图版');
    const selected=store.transaction(()=>{
      const ids=new Set();
      const edits=plates.map(entry=>{
        const asset=needs(p,entry?.id,'asset');
        requireThat(asset.book===book.id&&!ids.has(asset.id),'图版所属图书或选中记录无效');
        requireThat(entry.updated===asset.updated,'图版已在其他窗口更改，请重新打开核对清单',409);
        ids.add(asset.id);
        return [asset.id,plateMetadata(asset,{category:entry.category,page:entry.page,confirmCatalog:true})];
      });
      edits.forEach(([id,data])=>store.put(p,'asset',data,id));
      store.activity(p,'核对图版 · '+book.title+' / '+edits.length+' 张');
      return edits.length;
    });
    return send(res,{checked:selected});
  }
  if(entity==='comparison-plans'&&method==='POST'&&action==='run'){
    return send(res,brief(runComparisonPlan(p,needs(p,key,'comparisonPlan'))),201);
  }
  if(entity==='book-images'){
    const book=needs(p,key,'book');
    if(method==='POST'&&!action){
      requireThat((await body(req)).consent===true,'请确认发送公开书目检索词');
      const sources=store.list(p,'resource').filter(row=>row.book===book.id).map(row=>row.url);
      const result=await searchBookImages(book,config.read(),sources);
      const candidates=saveImageLookup(p,book,result.items);
      const existing=store.list(p,'asset').filter(row=>row.book===book.id);
      return send(res,{...result,items:candidates.map(row=>({...row,
        preview:row.image&&previewableImage(row.image)?'/api/projects/'+p+'/book-images/'+book.id+'/preview?id='+encodeURIComponent(row.id):null,
        saved:existing.find(a=>a.origins?.some(origin=>origin.url===row.url&&origin.image===row.image))?.id
      }))});
    }
    if(method==='GET'&&action==='preview'){
      const item=findImageCandidate(p,book,url.searchParams.get('id'));
      const {bytes}=await downloadBookImage(item.image);
      const {thumbnail}=await imageInfo(bytes);
      res.writeHead(200,{'Content-Type':'image/webp','Content-Length':thumbnail.length,'Cache-Control':'private, max-age=120'});
      res.end(thumbnail);
      return;
    }
    if(method==='POST'&&action==='import'){
      const input=await body(req);
      const item=findImageCandidate(p,book,input.id);
      requireThat(item.importable&&item.isbn===normalizedISBN(book.isbn)&&types.includes(item.category),'需要 ISBN 匹配且无版本冲突的公开图像',409);
      const same=store.list(p,'asset').filter(a=>a.book===book.id);
      const already=same.find(a=>a.origins?.some(origin=>origin.url===item.url&&origin.image===item.image));
      if(already)return send(res,{asset:already,duplicate:true});
      const {bytes,url:finalURL}=await downloadBookImage(item.image);
      const current=needs(p,key,'book');
      findImageCandidate(p,current,input.id);
      const origin={provider:item.provider,url:item.url,image:item.image,downloadedFrom:finalURL.href,
        isbn:item.isbn,year:item.year,format:item.format,kind:item.kind,access:item.access,checkedAt:item.searchedAt,importedAt:now()};
      return send(res,await storeAsset(p,current,bytes,'',item.category,origin),201);
    }
  }
  if(entity==='visual-compare'&&method==='POST'){
    const input=await body(req);
    requireThat(Array.isArray(input.assets)&&input.assets.length>=2&&input.assets.length<=8,'请选择 2–8 本图书的对照图片');
    const images=[...new Set(input.assets)].map(id=>needs(p,id,'asset'));
    requireThat(new Set(images.map(a=>a.book)).size===images.length&&images.length>=2,'每个图书版本请选择一张对照图片');
    const measured=await Promise.all(images.map(async a=>{
      const existing=()=>store.list(p,'measurement').find(r=>r.asset===a.id&&r.type==='colors'&&!r.region);
      let record=existing();
      if(record)return record;
      const result=await colors(readFileSync(store.file(a.file)));
      return existing()||store.put(p,'measurement',{asset:a.id,book:a.book,type:'colors',region:null,result});
    }));
    return send(res,{measurements:measured.map(r=>r.id)});
  }
  if(entity==='search'&&method==='POST'){
    const input=await body(req);
    requireThat(input.consent===true,'请确认发送检索词');
    requireThat(input.title?.trim()||input.isbn?.trim(),'请输入书名或 ISBN');
    requireThat(Array.isArray(input.providers)&&input.providers.length&&input.providers.length<=4,'请选择检索服务');
    return send(res,await searchResources(input,config.read(),[...new Set(input.providers)]));
  }
  if(entity==='review'&&method==='POST'){
    const coding=needs(p,key,'coding');
    const input=await body(req), reviewer=String(input.reviewer||'').trim(), note=String(input.note||'').trim();
    requireThat(reviewer&&reviewer.toLowerCase()!==coding.analyst.trim().toLowerCase(),'请填写与初编者不同的复核者姓名');
    requireThat(['已通过','需修订','已否定'].includes(input.status),'请选择复核结果');
    requireThat(note,'请填写复核依据');
    const manual=needs(p,coding.manual,'manual');
    requireThat(coding.manualVersion===manual.version,'手册版本已更新，请先重新编码');
    valueValid(manual,input.value);
    const previous=store.list(p,'review').find(r=>r.coding===key&&r.codingVersion===coding.version&&r.reviewer.toLowerCase()===reviewer.toLowerCase());
    return send(res,store.transaction(()=>store.put(p,'review',{coding:key,codingVersion:coding.version,reviewer,note,status:input.status,value:input.value},previous?.id,{label:'复核编码 · '+coding.unitLabel+' / '+input.status})));
  }
  if(entity==='measurement'&&method==='POST'){
    const asset=needs(p,key,'asset'),input=await body(req);
    requireThat(['colors','ocr'].includes(input.type),'未知测量类型');
    requireThat(!input.region||validRegion(input.region),'选区不在图像范围内');
    requireThat(input.type!=='ocr'||!input.region,'OCR 当前用于整图');
    const cached=store.list(p,'measurement').find(r=>r.asset===key&&r.type===input.type&&JSON.stringify(r.region||null)===JSON.stringify(input.region||null));
    if(cached) return send(res,cached);
    let result;
    if(input.type==='colors') result=await colors(readFileSync(store.file(asset.file)),input.region);
    else{
      requireThat(process.platform==='darwin','本地 OCR 需要 macOS Vision');
      const {stdout}=await promisify(execFile)('swift',['-module-cache-path',resolve(store.dir,'swift-cache'),resolve(root,'scripts/ocr.swift'),store.file(asset.file)],{timeout:90_000,maxBuffer:4_000_000});
      result={lines:JSON.parse(stdout),method:'macOS Vision / zh-Hans, zh-Hant, en-US'};
    }
    return send(res,store.put(p,'measurement',{asset:key,book:asset.book,type:input.type,region:input.region||null,result},undefined,{label:'图像计算 · '+asset.filename}),201);
  }
  if(entity==='ai'&&method==='POST'){
    if(!key) return send(res,await runAI(p,await body(req)),202);
    const job=needs(p,key,'job');requireThat(running.has(job.id),'任务已结束',409);
    running.get(job.id).abort();
    return send(res,{ok:true});
  }
  if(entity==='library-search'&&method==='GET'){
    const q=String(url.searchParams.get('q')||'').trim().toLocaleLowerCase();
    const found=store.list(p,'literature').flatMap(r=>{
      const metadata=[r.title,r.tags,r.author,r.reference,r.note].join(' ').toLocaleLowerCase();
      const match=q?r.text?.find(x=>x.text.toLocaleLowerCase().includes(q)):null;
      if(q&&!match&&!metadata.includes(q)) return [];
      const i=match?match.text.toLocaleLowerCase().indexOf(q):0;
      return [{id:r.id,page:match?.page,position:match?.page?'第 '+match.page+' 页':match?.position,snippet:match?.text.slice(Math.max(0,i-35),i+Math.max(q.length,1)+65)}];
    });
    return send(res,found);
  }
  if(entity==='stats'&&method==='GET') return send(res,statRows(metrics(p),url.searchParams.get('manual'),url.searchParams.get('phase')));
  if(entity==='export'&&method==='GET'){
    const m=metrics(p);
    if(key==='backup') return backup(p,res);
    if(key==='book-bundle')return bookBundle(p,url.searchParams.get('id'),res);
    if(key==='comparison-plan'||key==='comparison-run'){
      const snapshot=needs(p,url.searchParams.get('id'),key==='comparison-plan'?'comparisonPlan':'comparisonRun');
      if(key==='comparison-run'&&url.searchParams.get('format')==='csv')
        return download(res,csv(snapshot.rows),'ScholarSpace-比较结果.csv','text/csv; charset=utf-8');
      return download(res,JSON.stringify(snapshot,null,2),key==='comparison-plan'?'ScholarSpace-比较方案.json':'ScholarSpace-比较结果.json','application/json; charset=utf-8');
    }
    if(['atlas-matrix','atlas-findings','atlas-samples'].includes(key)){
      const q=url.searchParams;
      let rows;
      if(key==='atlas-matrix'){
        const group=groupFields.find(([id])=>id===q.get('group'))?.[0]||'category';
        const filters=Object.fromEntries(groupFields.map(([id])=>[id,q.get('filter:'+id)]));
        const variables=m.all.filter(row=>row.kind==='manual'&&row.unit===(q.get('unit')||'整书级')&&(!q.get('variable')||row.id===q.get('variable')));
        const reviewed=Object.fromEntries(m.approved.map(row=>[row.id,row.approvedValue]));
        rows=chartRows(codingMatrix({books:m.books,records:m.all,reviewed},group,variables,q.getAll('groupValue'),filters));
      }else if(key==='atlas-samples'){
        const data=Map.groupBy(m.books,book=>JSON.stringify(groupFields.map(([field])=>bookAttribute(book,field)||'未著录')));
        rows=[[...groupFields.map(([,label])=>label),'图书版本数','样本编号'],...[...data].map(([labels,books])=>[...JSON.parse(labels),books.length,books.map(book=>book.code).join(' / ')])];
      }else{
        rows=[['已确认研究发现','研究问题','论点','适用样本','编码变量','支持证据','反例证据','反例','解释','其他解释','边界','论文章节','已确认设计策略','策略适用条件']];
        for(const finding of m.all.filter(row=>row.kind==='finding'&&row.status==='已确认')){
          const strategies=m.all.filter(row=>row.kind==='atlasNode'&&row.layer===layers[7]&&row.status==='已确认'&&row.links.includes(finding.id));
          for(const strategy of strategies.length?strategies:[null])rows.push([finding.title,finding.question,finding.claim,(finding.books||[]).join(' / '),(finding.variables||[]).join(' / '),
            finding.evidence.join(' / '),(finding.counterEvidence||[]).join(' / '),finding.counter,finding.interpretation,finding.alternative,finding.limits,finding.chapter,
            strategy?.title||'',strategy?.conditions||'']);
        }
      }
      const excel=q.get('format')==='xlsx';
      return download(res,excel?await xlsx(rows):csv(rows),'ScholarSpace-'+key+(excel?'.xlsx':'.csv'),excel?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/csv; charset=utf-8');
    }
    if(['books','template','coding','stats'].includes(key)){
      let rows;
      if(key==='books'||key==='template') rows=[Object.values(bookColumns),...(key==='books'?m.books.map(b=>Object.keys(bookColumns).map(k=>b[k]||'')):[])];
      else if(key==='coding'){
        rows=[['样本编号','图书','阶段','分析单位定位','变量','手册版本','复核值','原图证据 ID'],
          ...m.approved.map(c=>[m.books.find(b=>b.id===c.book)?.code,m.books.find(b=>b.id===c.book)?.title,c.phase,c.unitLabel,m.all.find(r=>r.id===c.manual)?.name,c.manualVersion,c.approvedValue,c.assets.join(' / ')])];
      } else {
        const stat=statRows(m,url.searchParams.get('manual'),url.searchParams.get('phase'));
        rows=[['口径','值'],['阶段',url.searchParams.get('phase')||'全部已复核阶段'],['编码行数',stat.n],['纳入统计',stat.approved],['排除/待复核',stat.missing],['频次','计数'],...Object.entries(stat.freq)];
      }
      const excel=url.searchParams.get('format')==='xlsx';
      return download(res,excel?await xlsx(rows):csv(rows),'ScholarSpace-'+key+(excel?'.xlsx':'.csv'),excel?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/csv; charset=utf-8');
    }
    if(key==='writing'||key==='report'){
      const raw=key==='writing'?m.all.filter(x=>x.kind==='chapter').sort((a,b)=>Number(a.order)-Number(b.order)):[needs(p,url.searchParams.get('id'))];
      if(raw[0]?.kind==='finding')requireThat(raw[0].status==='已确认','请先完成人工审核，再导出论文发现');
      const sections=reportSections(p,raw);
      if(key==='report') sections[0].body||=Object.entries(strip(raw[0])).filter(([,v])=>typeof v==='string'&&v).map(([k,v])=>k+'  '+v).join('\n');
      const title=key==='writing'?store.project(p).title:sections[0].title;
      if(url.searchParams.get('format')==='docx') return download(res,await word(title,sections),'ScholarSpace-'+key+'.docx',mime['.docx']);
      return download(res,'# '+title+'\n\n'+sections.map(s=>'## '+s.title+'\n\n'+s.body).join('\n\n'),'ScholarSpace-'+key+'.md','text/markdown; charset=utf-8');
    }
  }
  return send(res,{error:'接口不存在'},404);
}

function validRegion(region){
  return ['x','y','w','h'].every(k=>typeof region?.[k]==='number'&&region[k]>=0&&region[k]<=1)&&region.w>0&&region.h>0&&region.x+region.w<=1.000001&&region.y+region.h<=1.000001;
}
const vendor=resolve(root,'node_modules/lucide/dist/umd/lucide.min.js');
const coverSources=new Map(exhibitionCovers.map(book=>[book.id,book.url]));
const coverImageOrigins=[...new Set([...coverSources.values()].map(source=>new URL(source).origin))].join(' ');
function exhibitionPlate(req,res,id){
  const source=coverSources.get(id);
  requireThat(req.method==='GET'&&source,'找不到封面图版',404);
  try{
    return stream(res,resolve(store.dir,'cover-study-plates',id+'.jpg'),mime['.jpg']);
  }catch(error){
    if(error.code!=='ENOENT')throw error;
    res.writeHead(302,{'Location':source,'Cache-Control':'no-store'});
    res.end();
  }
}
const server=createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  const coverOrigins=req.url?.split('?')[0]==='/cover-study.html'?' '+coverImageOrigins:'';
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' blob: data: https://archive.org https://*.archive.org https://covers.openlibrary.org https://books.google.com https://books.googleusercontent.com https://*.search.brave.com"+coverOrigins+"; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'");
  try{
    const host=req.headers.host;
    requireThat(['127.0.0.1:'+port,'localhost:'+port].includes(host),'仅允许本机访问',403);
    const url=new URL(req.url,'http://'+host);
    if(url.pathname.startsWith('/api/')){
      const origin=req.headers.origin;
      requireThat(!origin||origin==='http://'+host,'请求来源不被允许',403);
      requireThat(req.headers['sec-fetch-site']!=='cross-site','请求来源不被允许',403);
      const coverMatch=url.pathname.match(/^\/api\/cover-study\/plates\/(b[0-9]+)\.jpg$/);
      if(coverMatch)return exhibitionPlate(req,res,coverMatch[1]);
      return await api(req,res,url);
    }
    if(url.pathname==='/vendor/lucide.js') return stream(res,vendor,mime['.js']);
    const route=url.pathname==='/'?'/index.html':url.pathname;
    requireThat(/^\/[a-zA-Z0-9_-]+\.(html|css|js|svg)$/.test(route),'页面不存在',404);
    return stream(res,resolve(root,'public',route.slice(1)),mime[extname(route)]);
  }catch(e){
    if(res.headersSent){res.destroy();return;}
    const status=e.status|| (e.code==='ENOENT'?404:e instanceof SyntaxError?400:422);
    send(res,{error:e.code==='ENOENT'?'文件不存在':e instanceof SyntaxError?'请求或文件格式错误':e.message},status);
  }
});
server.listen(port,'127.0.0.1',()=>console.log('ScholarSpace · http://127.0.0.1:'+port+' · '+store.dir));
