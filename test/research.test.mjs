import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, rm, mkdir, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import JSZip from 'jszip';
import sharp from 'sharp';
import {xlsx, readSheet} from '../server/formats.mjs';
import {renderView, viewTools, mainNav} from '../public/views.js';
import {visualSVG} from '../public/workspace.js';
import {inspectBookPage} from '../server/domestic-images.mjs';

const delay=ms=>new Promise(r=>setTimeout(r,ms));
const body=(json,method='POST')=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(json)});

function samplePdf(){
  const stream='BT /F1 16 Tf 20 100 Td (ScholarSpace PDF fixture) Tj ET';
  const parts=[
    '<</Type /Catalog /Pages 2 0 R>>',
    '<</Type /Pages /Kids [3 0 R] /Count 1>>',
    '<</Type /Page /Parent 2 0 R /MediaBox [0 0 260 160] /Resources <</Font <</F1 4 0 R>>>> /Contents 5 0 R>>',
    '<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>',
    '<</Length '+stream.length+'>>\nstream\n'+stream+'\nendstream'
  ];
  let pdf='%PDF-1.4\n';
  const offsets=parts.map((part,index)=>{
    const offset=pdf.length;
    pdf+=(index+1)+' 0 obj\n'+part+'\nendobj\n';
    return String(offset).padStart(10,'0')+' 00000 n \n';
  });
  const xref=pdf.length;
  pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.join('')+'trailer\n<</Size 6 /Root 1 0 R>>\nstartxref\n'+xref+'\n%%EOF\n';
  return Buffer.from(pdf);
}

test('domestic previews verify bibliographic year and identify the actual book image',()=>{
  const book={title:'读懂长征',publisher:'江苏人民出版社',isbn:'9787214196606',year:'2016'};
  const reader='<meta property="og:image" content="https://pic.arkread.com/cover/example.jpg"><h1>读懂长征</h1>出版社 江苏人民出版社 / 2016-10 <a itemprop="isbn">9787214196606</a>';
  const [ebook]=inspectBookPage(book,{type:'reader'},reader,new URL('https://read.douban.com/ebook/34889381/'));
  assert.equal(ebook.importable,true);
  assert.equal(ebook.kind,'电子版封面');
  const [conflict]=inspectBookPage(book,{type:'reader'},reader.replace('2016-10','2026-05'),new URL('https://read.douban.com/ebook/34889381/'));
  assert.equal(conflict.importable,false);
  assert.match(conflict.match,/年份冲突/);
  const trial='<p>读懂长征。出版时间：2016-10-01 ISBN：9787214196606</p>'+
    '<img class="logo-icon" src="https://bookbk.img.zhangyue01.com/logo.jpg">'+
    '<div class="book_wraper"><img src="https://bookbk.img.zhangyue01.com/book.jpg"></div>';
  const [cover,link]=inspectBookPage(book,{type:'trial'},trial,new URL('https://se.zhangyue.com/book/read'));
  assert.match(cover.image,/book\.jpg$/);
  assert.equal(cover.importable,true);
  assert.equal(link.image,null);
  assert.equal(link.importable,false);
});

test('isolated research workflow and persistent evidence', {timeout: 90000},async t=>{
  const temp=await mkdtemp(join(tmpdir(),'scholarspace-test-'));
  const original=await sharp({create:{width:60,height:60,channels:3,background:'#a3332d'}}).png().toBuffer();
  const second=await sharp({create:{width:60,height:60,channels:3,background:'#eee9d8'}}).png().toBuffer();
  const freePort=createServer(); freePort.listen(0,'127.0.0.1'); await once(freePort,'listening');
  const port=freePort.address().port; await new Promise(resolve=>freePort.close(resolve));
  const base='http://127.0.0.1:'+port;
  let proc;
  let service;
  const stop=async()=>{if(proc&&proc.exitCode===null&&proc.signalCode===null){const exited=once(proc,'exit');proc.kill();await exited;}};
  t.after(async()=>{await stop();if(service)await new Promise(resolve=>service.close(resolve));await rm(temp,{force:true,recursive:true});});
  const start=async()=>{
    proc=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,PORT:String(port),SCHOLARSPACE_DATA_DIR:temp,SCHOLARSPACE_NO_SEED:'0'},stdio:['ignore','pipe','pipe']});
    let diagnostic='';
    proc.stderr.on('data',d=>diagnostic+=d);
    for(let i=0;i<75;i++){
      if(proc.exitCode!==null)throw new Error(diagnostic);
      try{if((await fetch(base)).ok)return;}catch{}
      await delay(75);
    }
    throw new Error('test server startup timed out '+diagnostic);
  };
  const call=async(path,options,expected)=>{
    const response=await fetch(base+path,options);
    const value=await response.json();
    if(expected)assert.equal(response.status,expected,JSON.stringify(value));
    else assert.ok(response.ok,JSON.stringify(value));
    return value;
  };
  await start();

  const coverRoute='/api/cover-study/plates/b1.jpg';
  const fallbackReply=await fetch(base+coverRoute,{redirect:'manual'});
  assert.equal(fallbackReply.status,302);
  assert.equal(new URL(fallbackReply.headers.get('location')).origin,'https://lib.xiyi.edu.cn');
  assert.equal((await fetch(base+'/api/cover-study/plates/b999.jpg')).status,404);
  await mkdir(join(temp,'cover-study-plates'));
  const coverJpeg=await sharp(original).jpeg().toBuffer();
  await writeFile(join(temp,'cover-study-plates','b1.jpg'),coverJpeg);
  const localCover=await fetch(base+coverRoute);
  assert.equal(localCover.headers.get('content-type'),'image/jpeg');
  assert.deepEqual(Buffer.from(await localCover.arrayBuffer()),coverJpeg);

  const starter=await call('/api/projects/scholarspace');
  assert.equal(starter.summary.books,0);
  assert.equal(starter.summary.assets,0);
  assert.deepEqual(mainNav.map(([id])=>id),['archive','comparison','analytics','graph']);

  const project=await call('/api/projects',body({name:'隔离验收',title:'隔离测试',questions:'研究问题',target:2}),201);
  const prefix='/api/projects/'+project.id;
  const record=(kind,data)=>call(prefix+'/records/'+kind,body(data),201);
  const edit=(id,data)=>call(prefix+'/record/'+id,body(data,'PUT'));
  await editProject();
  async function editProject(){const saved=await call(prefix,body({title:'隔离验收项目'},'PUT'));assert.equal(saved.title,'隔离验收项目');}
  const sheet=await xlsx([['书名','样本编号','ISBN','出版社','出版年份'],['测试书目甲','T01','9780000000001','测试出版社','2024'],['测试书目乙','T02','9780000000002','测试出版社','2025']]);
  const importPath=prefix+'/import?name=check.xlsx';
  assert.deepEqual(await call(importPath,{method:'POST',body:sheet}),{added:2,skipped:0});
  assert.deepEqual(await call(importPath,{method:'POST',body:sheet}),{added:0,skipped:2});
  assert.deepEqual(await call(prefix+'/import?name=check.csv',{method:'POST',body:'书名,样本编号,ISBN\r\n测试书目甲,T01,9780000000001'}),{added:0,skipped:1});
  const books=(await call(prefix)).records.filter(x=>x.kind==='book').sort((a,b)=>a.code.localeCompare(b.code));
  const [book,other]=books;
  await edit(book.id,{pilotEnabled:true,verification:'隔离验收已校验'});
  const upload=(name,buffer,b=book)=>call(prefix+'/upload/'+b.id+'?name='+encodeURIComponent(name),{method:'POST',body:buffer},201);
  const cover=(await upload('T01_COV-F.png',original)).asset;
  const spread=(await upload('T01_SP01.png',second)).asset;
  const opposite=(await upload('T02_COV-F.png',second,other)).asset;
  assert.ok((await upload('duplicate.png',original)).duplicate);
  assert.equal(cover.category,'封面');
  assert.equal(spread.category,'跨页');
  await edit(spread.id,{page:'42–43',unit:'P3',annotations:[{x:.1,y:.1,w:.5,h:.4,note:'隔离测试局部'}]});
  const physical=[{key:'foil',value:'金色反光',status:'待核验',evidence:[cover.id]}];
  await edit(book.id,{study:{profile:{theme:'测试主题'},physical}});
  const bookStudy=await edit(book.id,{study:{sequence:[{asset:spread.id,alignment:'同一情节',role:'连续跨页'}]}});
  assert.equal(bookStudy.study.profile.theme,'测试主题');
  assert.equal(bookStudy.study.physical[0].evidence[0],cover.id);
  await call(prefix+'/record/'+book.id,body({study:{physical:[{...physical[0],evidence:[opposite.id]}]}},'PUT'),400);
  const graphData={data:await call(prefix)};
  const graph=renderView('graph',graphData,viewTools(graphData),book.id);
  assert.match(graph,/测试主题/);
  assert.match(graph,/正文取样/);
  assert.match(graph,/装帧核验 · 烫金/);
  const measured=await call(prefix+'/measurement/'+cover.id,body({type:'colors',region:{x:.1,y:.1,w:.5,h:.4}}),201);
  await call(prefix+'/book-images/'+book.id,body({consent:false}),400);
  await call(prefix+'/book-images/'+book.id+'/import',body({id:'invented',url:'https://pic.arkread.com/counterfeit.jpg'}),404);
  await call(prefix+'/visual-compare',body({assets:[cover.id,spread.id]}),400);
  const visualization=await call(prefix+'/visual-compare',body({assets:[cover.id,opposite.id]}));
  const figureRows=await Promise.all(visualization.measurements.map(id=>call(prefix+'/record/'+id)));
  assert.deepEqual(figureRows.map(row=>row.result.palette[0].hex),['#a3332d','#eee9d8']);
  const figureUI={data:await call(prefix),visualMeasurements:visualization.measurements};
  const figure=visualSVG(figureUI,viewTools(figureUI));
  assert.match(figure,/#a3332d/);
  assert.match(figure,/#eee9d8/);
  assert.match(figure,/饱和度分布矩阵/);
  assert.deepEqual(await call(prefix+'/visual-compare',body({assets:[cover.id,opposite.id]})),visualization);
  assert.equal(measured.result.palette[0].hex,'#a3332d');
  assert.ok(measured.result.pixels>1);
  if(process.platform==='darwin'){
    const sample=await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="660" height="160"><rect width="100%" height="100%" fill="#fff"/><text x="25" y="105" font-size="62" font-family="Helvetica">ScholarSpace 2026</text></svg>')).png().toBuffer();
    const ocrAsset=(await upload('T01_OCR_fixture.png',sample)).asset;
    const result=await call(prefix+'/measurement/'+ocrAsset.id,body({type:'ocr'}),201);
    assert.ok(result.result.lines.some(x=>x.text.includes('2026')),JSON.stringify(result.result));
  }
  const pdf=samplePdf();
  const importedPdf=await call(prefix+'/upload/literature?name=check.pdf',{method:'POST',body:pdf},201);
  const importedPages=(await call(prefix+'/record/'+importedPdf.id)).text;
  assert.equal(importedPages.length,1);
  assert.ok(importedPages[0].text.includes('ScholarSpace PDF fixture'));
  const document=await call(prefix+'/upload/literature?name=check.txt',{method:'POST',body:'第一段和待检索关键词'},201);
  assert.equal((await call(prefix+'/library-search?q='+encodeURIComponent('待检索关键词')))[0].id,document.id);
  const manual=await record('manual',{name:'图像类型',variableType:'定类',valueType:'单选',unit:'跨页级',definition:'判断图像类型',options:'摄影\n插图',rules:'根据图像和图注'});
  const coding=await record('coding',{manual:manual.id,book:book.id,value:'摄影',phase:'预编码',unitLabel:'P3 · 42–43',analyst:'编码者甲',basis:'隔离验收原图',assets:[spread.id]});
  assert.equal((await call(prefix+'/stats?phase=预编码')).approved,0);
  await call(prefix+'/review/'+coding.id,body({reviewer:'编码者甲',status:'已通过',value:'摄影',note:'不应允许本人复核'}),400);
  await call(prefix+'/review/'+coding.id,body({reviewer:'复核者乙',status:'已通过',value:'插图',note:'人工调整候选值'}));
  await call(prefix+'/review/'+coding.id,body({reviewer:'复核者丙',status:'已通过',value:'插图',note:'第二位复核者独立通过'}));
  const stats=await call(prefix+'/stats?phase=预编码');
  assert.equal(stats.approved,1);
  assert.equal(stats.freq['图像类型 [跨页级] / 插图'],1);
  assert.equal(stats.agreement[0].observed,1);
  await edit(manual.id,{rules:'修订后的判定规则'});
  assert.equal((await call(prefix+'/stats?phase=预编码')).approved,0);
  assert.equal((await call(prefix+'/record/'+manual.id+'/history'))[0].data.version,1);
  const formal=await record('coding',{manual:manual.id,book:book.id,value:'摄影',phase:'正式编码',unitLabel:'42–43',analyst:'甲',basis:'隔离验收原图',assets:[spread.id]});
  await call(prefix+'/review/'+formal.id,body({reviewer:'乙',status:'已通过',value:'插图',note:'隔离验收复核'}));
  const atlasData={data:await call(prefix),atlasMode:'matrix',atlasUnit:'跨页级'};
  assert.equal(atlasData.data.reviewedValues[formal.id],'插图');
  assert.match(renderView('graph',atlasData,viewTools(atlasData)),/1\/1 · 100.0%/);
  const matrixCsv=await (await fetch(base+prefix+'/export/atlas-matrix?unit='+encodeURIComponent('跨页级'))).text();
  assert.match(matrixCsv,/插图/);
  assert.doesNotMatch(matrixCsv,new RegExp(coding.id));
  const samplePair={books:[book.id,other.id],assets:[cover.id,opposite.id]};
  const oldComparison=await record('comparison',{title:'旧版对照组',...samplePair,differences:'旧版差异记录'});
  const oldComparisonPath=prefix+'/record/'+oldComparison.id;
  assert.equal((await call(oldComparisonPath)).observations,undefined);
  const oldRevision=await edit(oldComparison.id,{context:'保留旧版内容的局部修订'});
  assert.equal(oldRevision.differences,'旧版差异记录');
  assert.equal(oldRevision.observations,undefined);

  const observations=[
    {dimension:'cover',book:book.id,observation:'隔离测试封面观察',interpretation:'隔离测试阐释',evidence:[cover.id],status:'已观察'},
    {dimension:'cover',book:other.id,observation:'隔离测试对照书封面',interpretation:'',evidence:[opposite.id],status:'已观察'},
    {dimension:'physical',book:book.id,observation:'照片无法确认纸张',interpretation:'',evidence:[],status:'证据不足'},
    {dimension:'interactive',book:other.id,observation:'',interpretation:'',evidence:[],status:'不适用'}
  ];
  const comparison=await record('comparison',{title:'维度对照组',...samplePair,observations,differences:'隔离测试'});
  const comparisonPath=prefix+'/record/'+comparison.id;
  assert.deepEqual((await call(comparisonPath)).observations,observations);
  const crossBook=await call(comparisonPath,body({observations:[{...observations[0],evidence:[opposite.id]}]},'PUT'),400);
  assert.match(crossBook.error,/观察证据须来自对应的图书/);
  const revisions=[{...observations[0],observation:'修订后的隔离测试封面观察'},...observations.slice(1)];
  assert.deepEqual((await edit(comparison.id,{observations:revisions})).observations,revisions);
  assert.deepEqual((await call(comparisonPath+'/history'))[0].data.observations,observations);
  const reportPath=prefix+'/export/report?id='+comparison.id;
  const reportResponse=await fetch(base+reportPath);
  assert.equal(reportResponse.status,200);
  const report=await reportResponse.text();
  assert.match(report,/封面与封底/);
  assert.match(report,/开本、纸张与装订/);
  assert.match(report,/修订后的隔离测试封面观察/);
  assert.match(report,/隔离测试阐释/);
  assert.match(report,/证据不足/);
  assert.ok(report.includes(cover.id));
  const reportDocx=await fetch(base+reportPath+'&format=docx');
  assert.equal(reportDocx.status,200);
  const reportPackage=await JSZip.loadAsync(Buffer.from(await reportDocx.arrayBuffer()));
  const reportXML=await reportPackage.file('word/document.xml').async('string');
  assert.match(reportXML,/修订后的隔离测试封面观察/);
  const finding=await record('finding',{title:'论点定位测试',claim:'隔离数据库测试文本',question:'研究问题',status:'已确认',evidence:[spread.id,document.id,comparison.id]});
  const mechanism=await record('atlasNode',{title:'待验机制',layer:'视觉表达机制',status:'研究假设',links:[finding.id],evidence:[spread.id]});
  assert.equal((await fetch(base+prefix+'/export/atlas-findings')).status,200);
  assert.equal((await edit(mechanism.id,{description:'隔离验收路径'})).links[0],finding.id);
  const chapter=await record('chapter',{title:'第一章',body:'原稿',status:'草稿',evidence:[finding.id,spread.id]});
  await edit(chapter.id,{body:'测试章稿修订'});
  assert.equal((await call(prefix+'/record/'+chapter.id+'/history'))[0].data.body,'原稿');
  assert.ok((await (await fetch(base+prefix+'/export/writing')).text()).includes(spread.id));
  const wordFile=Buffer.from(await (await fetch(base+prefix+'/export/writing?format=docx')).arrayBuffer());
  assert.ok((await JSZip.loadAsync(wordFile)).file('word/document.xml'));
  const exportedBooks=await readSheet(Buffer.from(await (await fetch(base+prefix+'/export/books?format=xlsx')).arrayBuffer()));
  assert.equal(exportedBooks.length,3);
  const backup=Buffer.from(await (await fetch(base+prefix+'/export/backup')).arrayBuffer());
  const restored=await call('/api/restore',{method:'POST',body:backup},201);
  const reread=await call('/api/projects/'+restored.id);
  assert.equal(reread.summary.assets,process.platform==='darwin'?4:3);
  const restoredFinding=reread.records.find(r=>r.kind==='finding');
  assert.equal(reread.records.find(r=>r.kind==='atlasNode').links[0],restoredFinding.id);
  assert.ok(restoredFinding.evidence.every(key=>reread.records.some(x=>x.id===key)));
  assert.ok(!restoredFinding.evidence.includes(spread.id));
  const restoredBook=reread.records.find(r=>r.kind==='book'&&r.code==='T01');
  assert.ok(reread.records.some(r=>r.kind==='asset'&&r.book===restoredBook.id&&r.id===restoredBook.study.sequence[0].asset));
  assert.ok(reread.records.some(r=>r.kind==='asset'&&r.book===restoredBook.id&&r.id===restoredBook.study.physical[0].evidence[0]));
  const restoredComparison=reread.records.find(r=>r.kind==='comparison'&&r.title==='维度对照组');
  assert.equal(restoredComparison.observations.length,revisions.length);
  for(const observation of restoredComparison.observations){
    assert.ok(restoredComparison.books.includes(observation.book));
    assert.notEqual(observation.book,book.id);
    assert.notEqual(observation.book,other.id);
    assert.ok(observation.evidence.every(id=>reread.records.some(r=>r.kind==='asset'&&r.id===id&&r.book===observation.book)));
  }

  // The fixture verifies request construction and persistence. It is not a live model.
  let requests=0;
  service=createServer(async (req,res)=>{
    let source='';for await(const c of req)source+=c;
    const parsed=JSON.parse(source);
    assert.equal(req.url,'/v1/chat/completions');
    assert.equal(parsed.model,'vision-fixture');
    assert.ok(parsed.messages[1].content.some(x=>x.type==='image_url'&&x.image_url.url.startsWith('data:image/jpeg;base64,')));
    requests++;
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({model:'vision-fixture',usage:{prompt_tokens:12,completion_tokens:4},choices:[{message:{content:'明确标记的隔离测试输出'}}]}));
  });
  service.listen(0,'127.0.0.1');await once(service,'listening');
  await call('/api/settings',body({base:'http://127.0.0.1:'+service.address().port+'/v1',visionModel:'vision-fixture',apiKey:'fixture-only'},'PUT'));
  assert.equal((await call('/api/settings')).apiKey,undefined);
  const ai={role:'visual',assets:[cover.id],prompt:'隔离测试请求',consent:true};
  const job=await call(prefix+'/ai',body(ai),202);
  let done;
  for(let i=0;i<40;i++){
    done=await call(prefix+'/record/'+job.id);
    if(done.status!=='运行中')break;
    await delay(60);
  }
  assert.equal(done.status,'已完成',JSON.stringify(done));
  assert.equal(done.usage.prompt_tokens,12);
  assert.equal((await call(prefix+'/ai',body(ai),202)).id,job.id);
  assert.equal(requests,1);
  assert.equal((await call(prefix+'/record/'+done.result)).assets[0],cover.id);
  const candidate=await call(prefix+'/ai',body({...ai,prompt:'隔离初编',codingSpec:{manual:manual.id,book:book.id,phase:'预编码',unitLabel:'P1'}}),202);
  let draft;
  for(let i=0;i<40;i++){
    draft=await call(prefix+'/record/'+candidate.id);
    if(draft.result)break;
    await delay(60);
  }
  assert.equal((await call(prefix+'/record/'+draft.result)).codingSpec.manualVersion,2);
  const missing=await call(prefix+'/search',body({title:'Pride and Prejudice',providers:['brave'],consent:true}));
  assert.match(missing.errors[0],/Brave Search/);
  await stop();await start();
  const persisted=await call(prefix);
  assert.equal(persisted.project.title,'隔离验收项目');
  assert.equal(persisted.summary.assets,process.platform==='darwin'?4:3);
  assert.equal(persisted.summary.analyses,2);
  assert.deepEqual(persisted.records.find(r=>r.id===book.id).study,bookStudy.study);
  assert.deepEqual(Buffer.from(await (await fetch(base+prefix+'/record/'+cover.id+'/file')).arrayBuffer()),original);
  const revivedChapter=persisted.records.find(r=>r.id===chapter.id);
  assert.equal(revivedChapter.body,'测试章稿修订');
  assert.ok(revivedChapter.evidence.includes(finding.id));
  assert.deepEqual(persisted.records.find(r=>r.id===comparison.id).observations,revisions);
  assert.equal(persisted.records.find(r=>r.id===oldComparison.id).differences,'旧版差异记录');
});
