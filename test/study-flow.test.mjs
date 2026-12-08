import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import JSZip from 'jszip';
import sharp from 'sharp';
import {codedPlates,plateStatus} from '../public/study-flow.js';

test('versioned books, checked plates, saved comparisons and book bundles', {timeout:45000},async t=>{
  const data=await mkdtemp(join(tmpdir(),'scholarspace-intake-'));
  const probe=createServer().listen(0,'127.0.0.1');
  await once(probe,'listening');
  const {port}=probe.address();
  await new Promise(resolve=>probe.close(resolve));
  const child=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,PORT:String(port),SCHOLARSPACE_DATA_DIR:data,SCHOLARSPACE_NO_SEED:'1'},stdio:'ignore'});
  t.after(async()=>{
    if(child.exitCode===null){const end=once(child,'exit');child.kill();await end;}
    await rm(data,{recursive:true,force:true});
  });
  const base='http://127.0.0.1:'+port+'/api/projects';
  let up=false;
  for(let i=0;i<60&&!up;i++){
    try{up=(await fetch(base)).ok;}catch{}
    if(!up)await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.ok(up);
  const json=(data,method='POST')=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const fetchOK=async(url,options,status=200)=>{
    const response=await fetch(url,options);
    assert.equal(response.status,status);
    return response;
  };
  const dataAt=async(url,options,status)=> (await fetchOK(url,options,status)).json();
  const project=await dataAt(base,json({title:'流程验收'}),201);
  const api=base+'/'+project.id;
  const create=(kind,data,status=201)=>dataAt(api+'/records/'+kind,json(data),status);
  const edit=(id,data,status=200)=>dataAt(api+'/record/'+id,json(data,'PUT'),status);
  const a=await create('book',{code:'T01',title:'同书',isbn:'9780000000001',edition:'第 1 版'});
  const b=await create('book',{code:'T02',title:'同书',isbn:a.isbn,edition:'第 2 版'});
  await create('book',{code:'T03',title:'同书',isbn:a.isbn,edition:'第２版'},409);
  assert.equal((await edit(b.id,{edition:'第 2 版第 2 印'})).edition,'第 2 版第 2 印');

  const upload=async(book,name,color)=>{
    const original=await sharp({create:{width:36,height:36,channels:3,background:color}}).png().toBuffer();
    const {asset}=await dataAt(api+'/upload/'+book.id+'?name='+encodeURIComponent(name),
      {method:'POST',headers:{'Content-Type':'application/octet-stream'},body:original},201);
    return {asset,original};
  };
  const first=await upload(a,'T01-封面.png','#911634');
  const copyright=await upload(a,'T01-版权页.png','#c1bb9e');
  const toc=await upload(a,'T01-目录.png','#23ad91');
  const page=await upload(a,'T01-内页.png','#557799');
  const other=await upload(b,'T02-封面.png','#111111');
  assert.deepEqual([first,copyright,toc,page].map(x=>x.asset.category),['封面','版权页','目录','内页']);
  const checked=(...plates)=>json({plates},'PUT');
  const entry=(item,page)=>({id:item.asset.id,updated:item.asset.updated,category:item.asset.category,page});
  const check=api+'/plate-check/'+a.id;
  await dataAt(check,checked(entry(first,'无页码'),entry(page,'')),400);
  assert.equal(plateStatus(await dataAt(api+'/record/'+first.asset.id),new Set()),'待核对');
  await dataAt(check,checked(entry(first,'无页码'),entry(copyright,'无页码'),entry(toc,'I–IV'),entry(page,'42')),200);
  await dataAt(check,checked(entry(other,'无页码')),400);
  await dataAt(check,checked(entry(page,'43')),409);
  const checkedPage=await dataAt(api+'/record/'+page.asset.id);
  assert.equal(plateStatus(checkedPage,new Set()),'待编码');
  assert.equal(plateStatus(await edit(page.asset.id,{page:'43'}),new Set()),'待核对');
  const manual=await create('manual',{name:'色彩',definition:'主色',rules:'观察原图',variableType:'定类',valueType:'文本',unit:'封面级'});
  const plan=await create('comparisonPlan',{title:'对照封面',books:[a.id,b.id],phase:'正式编码',part:'封面',dimension:'color',
    feature:'',filters:{},axis:'book',panel:'matrix'});
  const run=()=>dataAt(api+'/comparison-plans/'+plan.id+'/run',json({}),201);
  const firstRun=await run();
  const firstCSV=api+'/export/comparison-run?id='+firstRun.id+'&format=csv';
  const snapshot=await (await fetchOK(firstCSV)).text();
  assert.match(snapshot,/未编码/);
  const coding=await create('coding',{book:a.id,manual:manual.id,assets:[first.asset.id],phase:'正式编码',
    unitLabel:'封面 · 无页码',value:'朱红',basis:'目视主色',analyst:'测试初编者'});
  assert.equal(plateStatus(first.asset,codedPlates([coding])),'已有编码');
  await dataAt(api+'/review/'+coding.id,json({reviewer:'测试复核者',status:'已通过',value:'朱红',note:'核查原图'}),200);
  const secondRun=await run();
  const secondCsv=await (await fetchOK(api+'/export/comparison-run?id='+secondRun.id+'&format=csv')).text();
  assert.match(secondCsv,/朱红/);
  assert.equal(await (await fetchOK(firstCSV)).text(),snapshot);
  assert.equal((await dataAt(api+'/export/comparison-plan?id='+plan.id)).part,'封面');
  const response=await fetchOK(api+'/export/book-bundle?id='+a.id);
  const archive=await JSZip.loadAsync(await response.arrayBuffer());
  const manifest=JSON.parse(await archive.file('研究材料.json').async('string'));
  assert.equal(manifest.book.id,a.id);
  assert.equal(Object.keys(manifest.files).length,4);
  assert.equal(manifest.files[other.asset.id],undefined);
  assert.deepEqual(await archive.file(manifest.files[first.asset.id]).async('nodebuffer'),first.original);
  assert.ok(manifest.records.some(row=>row.id===secondRun.id));
  assert.ok(manifest.records.some(row=>row.kind==='review'&&row.coding===coding.id));
});
