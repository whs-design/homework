import {icon,esc,htmlUrl,stamp,button,link,empty,page,field,checkbox,checks,bar,grid,table,types,coverage,roles,roleDescriptions,names,categories,categoryColors,formatDate,formFields,projectFields} from './ui.js';

import {archiveWall,selectedVisualAssets,visualFigure,collectionOverview,coverageMatrix,comparisonMatrix,comparisonObservations} from './workspace.js';
import {comparisonDimension,comparisonDimensions} from './comparison-dimensions.js';
import {bookStudy,comparisonProfiles,comparisonProfileValue,alignmentAssets,studyComparison} from './book-study.js';
import {knowledgeView} from './knowledge.js';
import {codedPlates,plateStatus} from './study-flow.js';

export const mainNav=[
  ['archive','样本书架','Archive','library-big'],
  ['comparison','比较研究','Comparison','columns-2'],
  ['analytics','信息可视化','Visualizations','chart-no-axes-combined'],
  ['graph','知识图谱','Research Graph','network']
];
export const extraNav=[
  ['项目资料',[['thesis','论文项目','Thesis','notebook-pen'],['library','来源文献','Library','book-open'],['discovery','书目检索','Discovery','search']]],
  ['研究记录',[['lab','图像细查','Visual Lab','scan-line'],['coding','学术编码','Coding','list-checks'],['insights','研究发现','Insights','network'],['writing','写作室','Writing Studio','file-pen-line'],['agents','AI 任务','AI Agents','sparkles']]],
  ['本地管理',[['outputs','成果与备份','Outputs','package-open'],['settings','系统设置','Settings','settings-2']]]
];
export const nav=[['研究工作区',mainNav],...extraNav];
const entries=nav.flatMap(([,items])=>items);
export const navEntry=id=>entries.find(x=>x[0]===id)||mainNav[0];

export function viewTools(state){
  const rows=state.data?.records||[];
  const get=id=>rows.find(r=>r.id===id);
  const all=kind=>{
    const list=rows.filter(x=>x.kind===kind);
    if(kind==='book') return list.sort((a,b)=>{
      const group=x=>{const index=categories.indexOf(x.category);return index<0?categories.length:index;};
      return group(a)-group(b)||String(a.code||'').localeCompare(String(b.code||''))||a.title.localeCompare(b.title,'zh-CN');
    });
    return list;
  };
  const sourceFile=name=>rows.find(r=>r.kind==='literature'&&r.filename===name+'.pdf'&&r.tags==='研究原始清单');
  const p=state.data?.project||{};
  const api='/api/projects/'+encodeURIComponent(p.id||'');
  const file=(id,opt='')=>api+'/record/'+id+'/file'+opt;
  const bookName=id=>{const b=get(id);return b?[b.code,b.title].filter(Boolean).join(' · '):'—';};
  const assets=id=>all('asset').filter(x=>x.book===id).sort((a,b)=>Number(a.order)-Number(b.order));
  const assetName=r=>[r.category,r.page&&'p. '+r.page,r.filename].filter(Boolean).join(' · ');
  const evidenceLabel=r=>[names[r.kind],r.book&&bookName(r.book),r.title||r.unitLabel||(r.filename?assetName(r):'')||r.type].filter(Boolean).join(' / ');
  const refs=(ids=[])=>ids.length?'<div class="evidence-links">'+ids.map(id=>get(id)?button(evidenceLabel(get(id)),'evidence','paperclip','ghost',id):'').join('')+'</div>':'';
  return {rows,get,all,p,api,file,bookName,assets,assetName,evidenceLabel,refs,sourceFile};
}

function thesis(s,t){
  return page('Thesis','论文项目','定义研究范围、样本目标与采集计划。',button('新建项目','new-project','plus'))+
    '<section class="card"><form class="form grid" data-form="project">'+formFields(projectFields,t.p)+'<div class="full actions"><button class="button primary" type="submit">'+icon('check')+'保存论文项目</button></div></form></section>'+
    '<section class="section card"><div class="card-head"><h2>来源资料</h2></div><div class="actions">'+link('样本书架','#archive','library-big')+link('原始清单与文献','#library','book-open')+(t.p.id==='long-march'?'<a class="button" href="codex://threads/01a1cb13-aa9e-7830-8bbc-43ac1bb56a8d">专题书目梳理聊天</a>':'')+'</div></section>';
}
function assetTile(a,t,coded){
  return '<article class="asset card"><button class="asset-preview" data-act="view" data-value="'+a.id+'" aria-label="查看 '+esc(a.filename)+'"><img loading="lazy" src="'+t.file(a.id,'?thumb')+'" alt="'+esc(a.category+' '+a.filename)+'"></button><div class="asset-body"><b>'+esc(a.category)+'</b> <span class="muted">'+esc(a.page||'未录页码')+'</span> '+stamp(plateStatus(a,coded))+'<div class="break muted">'+esc(a.filename)+'</div>'+(a.origins?.length?'<a class="asset-source" href="'+htmlUrl(a.origins[0].url)+'" target="_blank" rel="noopener noreferrer">'+icon('external-link')+esc(a.origins[0].provider)+'</a>':'')+'<div class="actions">'+button('标目','edit-asset','tag','ghost',a.id)+button('分析','lab-asset','scan-line','ghost',a.id)+'</div></div></article>';
}
function bookDetails(s,t,b){
  const assets=t.assets(b.id), stats=s.data.coverage.find(x=>x.id===b.id), coded=codedPlates(t.rows);
  const needsCheck=assets.filter(asset=>plateStatus(asset,coded)==='待核对').length;
  const pending=assets.filter(asset=>plateStatus(asset,coded)==='待编码').length;
  const group=b.group?t.all('book').filter(x=>x.group===b.group&&x.id!==b.id):[];
  const res=t.all('resource').filter(r=>r.book===b.id);
  const history=['book','analysis','coding'].slice(1).flatMap(k=>t.all(k).filter(r=>r.book===b.id));
  return page('样本档案 / '+(b.code||b.category||'图书'),b.title,[b.author,b.publisher,b.year,b.edition,b.isbn?'ISBN '+b.isbn:''].filter(Boolean).join(' · '),
    link('返回书架','#archive','library-big')+button('加入比较','compare-add','columns-2','',b.id)+button('跨案例图谱','cross-open','network','',b.id)+link('打包下载本书',t.api+'/export/book-bundle?id='+encodeURIComponent(b.id),'download')+button('一键查图','book-images','image-plus','primary',b.id))+
    '<div class="book-quickline"><span>'+icon('search')+' 查图会使用公开书名、ISBN 或出版社检索在线来源</span>'+button('编辑档案','edit-book','square-pen','ghost',b.id)+button('新增同书版本','new-book-edition','copy-plus','ghost',b.id)+'</div>'+
    '<div class="split"><section class="card"><div class="card-head"><h2>版本与研究角色</h2>'+stamp(b.category||'未分类')+'</div><p class="pre">'+esc(b.role||b.reason||'尚未记录研究角色。')+'</p><div class="section chips">'+(b.pilotEnabled?stamp('预编码','accent'):'')+stamp(b.verification||'待核验')+(b.level?stamp('优先级 '+b.level):'')+'</div><p class="muted small">'+esc([b.source,b.sourcePage&&'第 '+b.sourcePage+' 页',b.progress].filter(Boolean).join(' · '))+'</p><div class="actions section">'+(b.sourcePage&&t.sourceFile('catalog')?'<a class="button" target="_blank" rel="noopener" href="'+t.file(t.sourceFile('catalog').id)+'#page='+b.sourcePage+'">查阅书目来源</a>':'')+link('检索同版资源','#discovery/'+b.id,'search')+'</div>'+
    (group.length?'<p class="small muted">'+esc(b.group)+'</p><div class="actions">'+group.map(x=>link(x.code,'#archive/'+x.id)).join('')+link('打开对照组','#comparison/'+b.id,'columns-2')+'</div>':'')+'</section>'+
    '<section class="card"><div class="card-head"><h2>资料完整度</h2>'+stamp((stats?.coverage||0)+' / '+coverage.length)+'</div>'+bar(100*(stats?.coverage||0)/coverage.length)+'<div class="chips section">'+coverage.map(c=>stamp(c,assets.some(a=>a.category===c)?'green':'')).join('')+'</div><p class="muted small">按已归档的基础照片类别计算。</p></section></div>'+
    bookStudy(b,t)+
    (b.pilotEnabled?'<section class="section card"><div class="card-head"><h2>预编码分析单元</h2>'+(b.pilot?.page&&t.sourceFile('pilot')?'<a class="button" target="_blank" rel="noopener" href="'+t.file(t.sourceFile('pilot').id)+'#page='+b.pilot.page+'">预编码原文</a>':'')+'</div>'+ (b.pilot?'<p class="muted">'+esc(b.pilot.focus)+'</p>':'')+
      (b.pilot?.units?.length?table(['单元','采集与观察','现场页码','原图'],b.pilot.units.map(x=>[esc(x.code+' · '+x.name),esc(x.guide),esc(b.pilotLog?.[x.code]||'待录'),esc(assets.filter(a=>a.unit===x.code).length)+' 张'])):empty('待定义分析单元','编码时可填写分析单元标识。'))+
      '<div class="actions section">'+button('记录现场页码','field-log','clipboard-pen','',b.id)+link('开始编码','#coding/'+b.id,'list-checks')+'</div></section>':'')+
    (b.tasks?.length?'<details class="section"><summary>国图重点拍摄清单 · '+b.tasks.length+' 项</summary>'+table(['拍摄要点','现场页码'],b.tasks.map((x,i)=>[esc(x),esc(b.fieldLog?.[i]||'待录')]))+button('编辑拍摄记录','field-log','clipboard-pen','',b.id)+'</details>':'')+
    '<section class="section"><div class="row-head"><h2>原始视觉资料 '+stamp(assets.length+' 张')+'</h2><div class="actions">'+(assets.length?button('整书浏览','view','book-open','',assets[0].id)+link('视觉实验室','#lab/'+b.id,'scan-line'):'')+'</div></div>'+
    '<div class="drop" data-drop="'+b.id+'"><span>'+icon('upload')+' 拖入图书照片，或选择文件与文件夹</span><div class="actions">'+button('批量选图','image-upload','images','',b.id)+button('上传文件夹','folder-upload','folder-up','',b.id)+'</div></div>'+
    (assets.length?'<div class="actions section">'+(needsCheck?button('核对部位与页码 · '+needsCheck,'plate-check','list-checks','primary',b.id):'')+
      link('待编码清单 · '+pending,'#coding/'+b.id,'clipboard-list')+'</div>':'')+
    '<div class="asset-grid section">'+assets.map(x=>assetTile(x,t,coded)).join('')+'</div>'+(assets.length?'':empty('尚无原始图片','上传后可分类、登记页码、框选细节及建立论文证据。','image'))+'</section>'+
    (history.length?'<section class="section card"><h2>研究记录</h2>'+t.refs(history.map(x=>x.id))+'</section>':'')+
    '<section class="section card"><div class="card-head"><h2>已保存的线上来源</h2>'+button('查找线上图像','book-images','search','',b.id)+'</div>'+(res.length?resources(res,t,true):'<p class="muted">暂无经人工确认的检索资源。</p>')+'</section>';
}
function archive(s,t,key){
  const b=t.get(key);
  if(b?.kind==='book')return bookDetails(s,t,b);
  const all=t.all('book');
  const filtered=all.filter(x=>(!s.category||x.category===s.category)&&(!s.archiveQuery||[x.code,x.title,x.isbn,x.author,x.publisher].join(' ').toLowerCase().includes(s.archiveQuery.toLowerCase()))&&(!s.pilotOnly||x.pilotEnabled));
  const allTypes=[...new Set(all.map(b=>b.category).filter(Boolean))];
  const withImages=new Set(t.all('asset').map(asset=>asset.book)).size;
  const researchCards='<aside class="shelf-summary" aria-label="项目进度">'+
    '<section class="summary-tile summary-vermilion"><div class="summary-label">'+icon('images')+'图像采集</div><div class="summary-number">'+withImages+'<small> / '+all.length+' 本</small></div><p>已有原图的样本</p>'+
    '<div class="summary-progress" role="progressbar" aria-label="已有原图的图书数" aria-valuemin="0" aria-valuemax="'+(all.length||1)+'" aria-valuenow="'+withImages+'"><i style="--progress:'+(all.length?withImages/all.length*100:0)+'%"></i></div></section>'+
    '<section class="summary-tile summary-rose"><div class="summary-label">'+icon('columns-2')+'比较研究</div><div class="summary-number">'+t.all('comparison').length+'<small> 份报告</small></div>'+link('打开比较工作台','#comparison')+'</section>'+
    '<section class="summary-tile summary-white"><div class="summary-label">'+icon('network')+'知识图谱</div>'+
    link('打开球形图谱','/globe.html?project='+encodeURIComponent(t.p.id),'globe')+
    link('查看研究关系','#graph')+'</section></aside>';
  return '<header class="shelf-intro"><div><p class="eyebrow">'+esc(t.p.name||'研究项目')+'</p><h1>样本书架</h1><p class="shelf-meta"><span><b>'+all.length+'</b> 本图书</span><span><b>'+allTypes.length+'</b> 个类别</span><span><b>'+s.data.summary.assets+'</b> 张原图</span></p></div><div class="shelf-actions actions">'+button('导入书目','import-books','import')+button('新增图书','new-book','plus','primary')+'</div></header>'+
    '<div class="shelf-toolbar toolbar"><div class="catalog-tabs" role="group" aria-label="图书类别">'+[['','全部'],...allTypes.map(type=>[type,type])].map(([value,label])=>
      '<button type="button" data-act="wall-category" data-value="'+esc(value)+'" aria-pressed="'+(s.category===value)+'">'+esc(label)+'</button>').join('')+'</div>'+
    '<input aria-label="图书筛选" type="search" placeholder="书名、编号或 ISBN" value="'+esc(s.archiveQuery)+'" data-filter="archiveQuery">'+button(s.pilotOnly?'预编码 ✓':'预编码','pilot-toggle','list-checks',s.pilotOnly?'primary':'')+button(s.list?'书架':'列表','layout-toggle',s.list?'library-big':'list')+'</div>'+
    (filtered.length?(s.list?'<div class="card">'+table(['编号','书名','类型','出版','ISBN','原图'],filtered.map(x=>[esc(x.code),'<a href="#archive/'+x.id+'">'+esc(x.title)+'</a>',esc(x.category),esc([x.year,x.publisher].filter(Boolean).join(' · ')),esc(x.isbn),t.assets(x.id).length]))+'</div>':
      '<div class="shelf-dashboard"><div class="shelf-feature">'+archiveWall(filtered,t,s.wallBook)+'</div>'+researchCards+'</div>'):empty('没有符合条件的图书','调整筛选条件或导入书目。','library-big'));

}

function resources(rs,t,saved=false){
  return '<div class="stack">'+rs.map((r,i)=>'<article class="card"><div class="card-head"><h3><a href="'+htmlUrl(r.url)+'" target="_blank" rel="noopener noreferrer">'+esc(r.title)+'</a></h3>'+stamp(r.status)+'</div><p class="small muted">'+esc([r.provider,formatDate(r.searchedAt,true),r.match,r.access,r.completeness].filter(Boolean).join(' · '))+'</p><p class="small pre">'+esc([r.edition,r.note].filter(Boolean).join('\n'))+'</p><div class="actions section">'+(saved?button('核验记录','resource-edit','square-pen','',r.id):button('确认后归档','resource-save','bookmark','',i))+'</div></article>').join('')+'</div>';
}
function discovery(s,t,key){
  const b=t.get(key)||t.get(s.searchBook), conf=s.data.settings;
  const results=s.searchResults;
  const manualLinks=[['国家图书馆','https://www.nlc.cn/'],['Internet Archive','https://archive.org/'],['读秀','https://www.duxiu.com/'],['微信读书','https://weread.qq.com/'],['高校馆藏 CALIS','http://opac.calis.edu.cn/']];
  return page('Discovery','图书资源检索','用书名、ISBN 和资料缺口查找同版资源。',button('手动记录来源','resource-manual','plus','',b?.id||''))+
    '<section class="card"><form class="form grid" data-form="search">'+field('book','归档目标',b?.id,{list:[['','请选择图书'],...t.all('book').map(x=>[x.id,t.bookName(x.id)])],extra:'data-search-book'})+
    field('title','书名',b?.title)+field('isbn','ISBN',b?.isbn)+field('author','作者',b?.author)+field('publisher','出版社',b?.publisher)+field('year','出版年份',b?.year)+field('target','待找资料',s.searchTarget||'目录 版权页 试读',{full:true})+
    '<div class="chips full">'+checkbox('providers','Internet Archive',true,'internetArchive')+checkbox('providers','Open Library',true,'openLibrary')+checkbox('providers','Google Books',conf.hasGoogle,'google')+checkbox('providers','Brave Search'+(conf.hasBrave?'':'（待配置）'),conf.hasBrave,'brave')+'</div>'+
    '<div class="full">'+checkbox('consent','确认向所选服务发送书目字段与检索词')+'</div><div class="actions full"><button type="submit" class="button primary">'+icon('search')+'搜索真实来源</button>'+link('检索服务配置','#settings')+'</div></form></section>'+
    '<section class="section card"><h2>馆藏与授权入口</h2><div class="actions">'+manualLinks.map(([title,url])=>'<a class="button" href="'+url+'" target="_blank" rel="noopener noreferrer">'+icon('external-link')+title+'</a>').join('')+'</div></section>'+
    (results?'<section class="section"><div class="row-head"><h2>检索结果 '+stamp(results.items.length+' 条')+'</h2></div><p class="small muted pre">'+esc(results.queries.join(' / '))+'</p>'+results.errors.map(e=>'<div class="statusline">'+esc(e)+'</div>').join('')+(results.items.length?resources(results.items,t):empty('本次未返回可用线索','可调整检索词，或通过馆藏入口核验。'))+'</section>':'')+
    '<section class="section"><h2>已归档来源</h2>'+ (t.all('resource').length?resources(t.all('resource').filter(r=>!b||r.book===b.id),t,true):empty('暂无检索记录','核验版本、访问权限和资料范围后归档。'))+'</section>';
}
function lab(s,t,key){
  const selected=t.get(s.labAsset);
  const b=t.get(key)||t.get(selected?.book)||t.all('book').find(x=>t.assets(x.id).length)||t.all('book')[0];
  const assets=b?t.assets(b.id):[];
  const a=selected?.book===b?.id?selected:assets[0];
  const measurements=a?t.all('measurement').filter(x=>x.asset===a.id):[];
  return page('Visual Lab','视觉研究实验室','原图观察、图像计算与理论分析均保留独立记录。',a?button('配置 AI 视觉任务','ai','sparkles','primary','visual'):'')+
    '<div class="toolbar">'+field('book','图书',b?.id,{list:[['','请选择'],...t.all('book').map(x=>[x.id,t.bookName(x.id)])],extra:'data-route-select="lab"'})+
    (assets.length?field('asset','图像',a?.id,{list:assets.map(x=>[x.id,t.assetName(x)]),extra:'data-filter="labAsset"'}):'')+'</div>'+
    (a?'<div class="split"><section class="card"><div class="card-head"><h2>'+esc(a.category)+'</h2>'+stamp(a.page||'页码待录')+'</div><button class="compare-frame" style="min-height:150px;width:100%;display:grid;place-items:center;background:var(--tone);border-radius:8px" data-act="view" data-value="'+a.id+'"><img src="'+t.file(a.id,'?thumb')+'" alt="'+esc(a.filename)+'" style="max-height:350px;object-fit:contain"></button><div class="actions section">'+button('放大与区域标注','view','maximize','',a.id)+button('提取颜色','measure','palette','primary',a.id)+button('OCR','ocr','scan-text','',a.id)+'</div></section>'+
    '<section class="card"><h2>本地图像计算</h2>'+ (measurements.length?measurements.map(m=>measurement(m)).join(''):empty('尚无计算结果','提取图像主色、HSL 分布或 OCR 文本。','scan-line'))+'</section></div>':empty('这个版本尚无原图','在图书档案上传后即可选择图像分析。','image')+(b?'<div class="actions section">'+link('上传图书照片','#archive/'+b.id,'upload','primary')+'</div>':''))+
    '<section class="section"><h2>已保存分析</h2>'+analysisCards(t.all('analysis').filter(r=>r.book===b?.id||r.role==='visual'),t)+'</section>';
}
function measurement(m){
  const r=m.result;
  if(m.type==='ocr')return '<details open class="section"><summary>OCR · '+r.lines.length+' 行</summary><p class="small pre">'+esc(r.lines.map(x=>x.text).join('\n')||'未识别到文字')+'</p><p class="small muted">'+esc(r.method)+'</p></details>';
  const percent=v=>(v*100).toFixed(1)+'%';
  return '<details open class="section"><summary>'+(m.region?'区域色彩':'整图色彩')+' · '+r.pixels+' 像素</summary><div class="swatches">'+r.palette.map(x=>'<span title="'+x.hex+' · '+percent(x.share)+'" style="--share:'+x.share+';--swatch:'+x.hex+'"></span>').join('')+'</div><div class="chips">'+r.palette.map(x=>stamp(x.hex+' '+percent(x.share))).join('')+'</div><p class="small muted section">色相：每 30° 一档（饱和度 ≥ 5%）；饱和度、明度：每 10% 一档。</p>'+table(['分布','各档像素数'],[['色相',r.hue.join(' / ')],['饱和度',r.saturation.join(' / ')],['明度',r.lightness.join(' / ')]])+'</details>';
}
function analysisCards(rows,t){
  return rows.length?'<div class="stack">'+rows.slice().reverse().map(r=>'<article class="card"><div class="card-head"><h3>'+esc(r.title)+'</h3>'+stamp('AI 草稿','accent')+'</div><p class="small muted">'+esc([r.providerModel,r.ruleVersion,formatDate(r.created,true)].filter(Boolean).join(' · '))+'</p><div class="actions">'+button('阅读分析','evidence','file-text','',r.id)+(r.book?link('编码','#coding/'+r.book,'list-checks'):'')+'</div>'+t.refs(r.assets)+'</article>').join('')+'</div>':empty('尚无分析结果','配置模型并授权任务后，分析结果会保存到项目。','sparkles');
}
function coding(s,t,key){
  const manuals=t.all('manual'), book=t.get(key), coded=codedPlates(t.rows);
  const pending=(book?t.assets(book.id):t.all('asset')).filter(asset=>plateStatus(asset,coded)==='待编码');
  const rows=t.all('coding').filter(r=>!book||r.book===book.id);
  const pilots=t.all('book').filter(b=>b.pilotEnabled);
  return page('Academic Coding','学术编码',book?t.bookName(book.id):'先明确操作定义和分析单元，再记录、修订与人工复核。',button('新增变量','manual','plus')+button('AI 初编','ai-coding','sparkles','',book?.id||'')+button('新增编码','coding','list-plus','primary',book?.id||''))+
    (pilots.length?'<section class="card"><div class="card-head"><h2>预编码样本</h2>'+stamp(pilots.length+' 本')+'</div><div class="actions">'+link('全部编码','#coding')+pilots.map(b=>link(b.code+' '+b.title,'#coding/'+b.id,book?.id===b.id?'check':'')).join('')+'</div></section>':'')+
    '<section class="section card"><div class="card-head"><h2>待编码清单</h2>'+stamp(pending.length+' 张')+'</div>'+
    (pending.length?table(['图书','部位与位置','图版','操作'],pending.map(asset=>[link(t.bookName(asset.book),'#archive/'+asset.book),
      esc(asset.category+' · '+asset.page),button(asset.filename,'view','image','ghost',asset.id),button('开始编码','code-plate','list-plus','',asset.id)])):
      '<p class="small muted">在图书档案里核对部位和页码后，尚未建立编码的图版会出现在这里。</p>')+'</section>'+
    '<section class="section"><div class="row-head"><h2>编码手册 '+stamp(manuals.length+' 个变量')+'</h2></div>'+
    (manuals.length?table(['变量','分析单元','操作定义','当前版本','操作'],manuals.map(m=>[esc(m.name),esc(m.unit+' / '+m.variableType),esc(m.definition),stamp('v'+m.version),'<div class="actions">'+button('修订','manual','square-pen','',m.id)+button('历史','history','history','',m.id)+'</div>'])):empty('建立第一个编码变量','填写定义、规则、例证与反例，以便分析决策可重复。','list-checks'))+'</section>'+
    '<section class="section"><h2>编码记录</h2>'+
    (rows.length?table(['版本与定位','变量','编码值','状态','操作'],rows.map(r=>{
      const manual=t.get(r.manual), stale=r.manualVersion!==manual?.version;
      const reviews=t.all('review').filter(x=>x.coding===r.id&&x.codingVersion===r.version);
      const official=s.data.reviewed.includes(r.id);
      return [esc(t.bookName(r.book)+' / '+r.unitLabel),esc(manual?.name||'')+' '+stamp('v'+r.manualVersion),esc(r.value)+'<p class="small muted">'+esc(r.origin+' · '+r.phase)+'</p>',stamp(stale?'需按新版重编':official?'复核通过':reviews.length?'待达成一致':'待复核',official?'green':'accent')+(reviews.length?'<div class="small muted">'+reviews.length+' 份当前复核</div>':''),'<div class="actions">'+button('证据','evidence','paperclip','',r.id)+button('编辑','edit-coding','square-pen','',r.id)+button('复核','review','check','',r.id)+'</div>'];
    })):empty('尚无编码记录','选择样本、手册变量和原始图片，保存第一条预编码。','clipboard-list'))+'</section>';
}

function comparisonColor(t,asset){
  const measurement=t.all('measurement').find(r=>r.asset===asset.id&&r.type==='colors'&&!r.region);
  if(!measurement) return '<div class="actions section">'+button('计算整图色彩','measure','palette','',asset.id)+'</div>';
  return '<div class="swatches" aria-label="整图主色面积占比">'+measurement.result.palette.map(x=>'<span style="--swatch:'+x.hex+';--share:'+x.share+'" title="'+x.hex+' '+(x.share*100).toFixed(1)+'%"></span>').join('')+'</div>'+
    '<p class="small muted">'+measurement.result.palette.slice(0,4).map(x=>x.hex+' '+(x.share*100).toFixed(1)+'%').join(' / ')+'</p>';
}

function comparisonGuide(dimension){
  const limit={
    cover:'只有封底局部时，请标明可见范围。',
    'image-sources':'区分书内注明的图像出处与本档案的图片采集来源。',
    narrative:'章节结构需要目录或连续页支持，单页只记录其局部信息。',
    physical:'照片能支持可见结构的观察。尺寸、重量、纸张质感及翻阅体验可待实物核验。',
    interactive:'可见的二维码可以记录；链接是否有效、音视频是否可访问需要实际核验。'
  }[dimension.id];
  return '<div class="comparison-guide"><div>'+field('dimension','比较维度',dimension.id,{list:comparisonDimensions.map(item=>[item.id,item.title]),extra:'data-filter="compareDimension"'})+'</div>'+
    '<dl><div><dt>具体看什么</dt><dd>'+esc(dimension.observe)+'</dd></div><div><dt>形象表达追问</dt><dd>'+esc(dimension.question)+'</dd></div></dl>'+
    (limit?'<p class="small muted">'+esc(limit)+'</p>':'')+'</div>';
}

function observedBook(entry,book,t){
  const evidence=entry?.evidence||[];
  return '<div class="compare-observation"><div class="card-head"><span class="small muted">研究观察</span>'+stamp(entry?.status||'未记录',entry?.status==='已观察'?'green':entry?.status==='证据不足'?'accent':'')+'</div>'+
    (entry?.observation?'<p class="pre">'+esc(entry.observation)+'</p>':'')+
    (entry?.interpretation?'<p class="pre small muted"><strong>待验证阐释</strong> '+esc(entry.interpretation)+'</p>':'')+
    (evidence.length?t.refs(evidence):'')+
    button(entry?'编辑观察':'记录观察','compare-note','notebook-pen','',book.id)+'</div>';
}

function comparison(s,t,key){
  const b=t.get(key), selected=s.compareBooks;
  const real=selected.map(t.get).filter(x=>x?.kind==='book');
  const subset=t.all('comparison');
  const report=t.get(s.compareReport);
  const dimension=comparisonDimension(s.compareDimension)||comparisonDimensions[0];
  const color=dimension.id==='color';
  const notes=new Map(comparisonObservations(s,t).filter(entry=>entry.dimension===dimension.id).map(entry=>[entry.book,entry]));
  const picked=selectedVisualAssets(s,t);
  const available=picked.filter(Boolean).length;
  const books=t.all('book');
  const groups=[...new Set(books.map(book=>book.group).filter(Boolean))];
  const tags=[...new Set(real.flatMap(book=>(book.study?.sequence||[]).map(item=>item.alignment)).filter(Boolean))];
  if(s.compareAlignment&&!tags.includes(s.compareAlignment))tags.push(s.compareAlignment);
  const profileOptions=comparisonProfiles.flatMap(([key,label])=>[...new Set(books.map(book=>comparisonProfileValue(book,key)).filter(Boolean))].map(value=>[key+':'+value,label+' · '+value]));
  const split=s.compareProfile?.indexOf(':')??-1;
  const matching=split<0?books:books.filter(book=>selected.includes(book.id)||comparisonProfileValue(book,s.compareProfile.slice(0,split))===s.compareProfile.slice(split+1));
  return page('Comparative Research','比较研究','并排核查各版本原图，比较设计差异及其可能的形象表达。',link('跨案例图谱','#graph/cases','network')+
    (real.length>=2?button('生成比较矩阵','visualize-matrix','grid-3x3','')+
    (color&&available>=2&&available<=8?button('生成色彩对比图','visualize','chart-column-big','primary'):''):''))+
    '<section class="card"><div class="card-head"><div><h2>比较样本</h2>'+(report?'<p class="small muted">'+esc(report.title)+'</p>':'')+'</div><div class="actions">'+stamp(real.length+' 本')+
    (s.compareDrafts?.[s.compareReport]?stamp('有未保存的观察','accent'):'')+
    (report?button('新建对照','new-comparison','plus'):'')+'</div></div>'+
    (groups.length?'<div class="actions section" aria-label="预设对照组">'+groups.map(group=>button(group,'compare-group','',b?.kind==='book'&&group===b.group?'primary':'ghost',group)).join('')+'</div>':'')+
    '<details '+(real.length&&!s.compareProfile?'':'open')+'><summary>选择或调整样本</summary>'+
    field('profile','按出版属性筛选',s.compareProfile,{list:[['','全部样本'],...profileOptions],extra:'data-filter="compareProfile"'})+
    '<form class="form" data-form="compare-select">'+checks('books',matching.map(x=>[x.id,t.bookName(x.id)]),selected)+
    '<div class="actions"><button type="submit" class="button primary">载入对照</button>'+ (b?.group?stamp(b.group,'accent'):'')+'</div></form></details></section>'+
    '<section class="section card compare-workbench">'+comparisonGuide(dimension)+
    (real.length?'<div class="toolbar compare-toolbar">'+field('category','对照页面',s.compareType,{list:[['','所有页面'],...types],extra:'data-filter="compareType"'})+
    (tags.length?field('alignment','情节或章节对齐',s.compareAlignment,{list:[['','全部页面位置'],...tags],extra:'data-filter="compareAlignment"'}):'')+
    '<label class="field">同步缩放<input type="range" min="70" max="260" value="'+(s.compareZoom||100)+'" data-zoom="comparison"></label>'+
    (real.length>=2?'<div class="actions">'+button('保存比较报告','comparison','notebook-pen','primary')+
    (available>=2?button('案例图版','comparison-plate','layout-panel-top'):'')+
    (available?button('AI 辅助比较','ai','sparkles','','compare'):'')+'</div>':'')+'</div>'+
    (color&&available<2?'<p class="statusline">色彩计算需要至少两本图书的对照图。</p>':color&&available>8?'<p class="statusline">色彩对比图每次可使用 2–8 本。</p>':available<real.length?'<p class="statusline">'+(real.length-available)+' 本缺少所选页面类型，可先记录证据缺口。</p>':'')+
    '<div class="compare-grid" style="--zoom:'+(s.compareZoom||100)+'%;--zoom-ratio:'+(s.compareZoom||100)/100+'">'+real.map((book,index)=>{
      const aligned=s.compareAlignment?alignmentAssets(book.id,s.compareAlignment,t):t.assets(book.id);
      const candidates=aligned.filter(x=>!s.compareType||x.category===s.compareType);
      const asset=picked[index];
      const strip=dimension.id==='cover'&&!s.compareAlignment?['封面','书脊','封底'].map(part=>[part,t.assets(book.id).find(image=>image.category===part)]):
        s.compareAlignment?candidates.map(image=>[image.page||image.category,image]):[];
      const previews=strip.length?'<div class="compare-strip">'+strip.map(([name,image])=>image?
        '<button data-act="view" data-value="'+esc(image.id)+'" title="'+esc(t.assetName(image))+'"><img loading="lazy" src="'+t.file(image.id,'?thumb')+'" alt=""><span>'+esc(name)+'</span></button>':
        '<span class="muted">'+esc(name)+'待采集</span>').join('')+'</div>':'';
      return '<article class="compare-column card" data-reorder="'+esc(book.id)+'"><header draggable="true"><h3>'+esc(t.bookName(book.id))+'</h3><p class="small muted">'+esc([book.year,book.publisher,book.isbn].filter(Boolean).join(' · '))+'</p></header>'+
        (asset?'<div class="compare-frame"><button data-act="view" data-value="'+asset.id+'"><img src="'+t.file(asset.id,'?thumb')+'" alt="'+esc(t.assetName(asset))+'"></button></div>'+
        field('asset','对照图',asset.id,{list:candidates.map(a=>[a.id,t.assetName(a)]),extra:'data-compare-asset="'+esc(book.id)+'"'})+
        (color?comparisonColor(t,asset):'')+t.refs([asset.id]):empty('暂无同类图片','切换页面类别，或上传该版本的对照页。','image')+'<div class="actions section">'+link('打开档案上传','#archive/'+book.id,'upload')+'</div>')+
        previews+
        observedBook(notes.get(book.id),book,t)+
        '<div class="actions section">'+button('左移','compare-left','move-left','ghost',book.id)+button('右移','compare-right','move-right','ghost',book.id)+'</div></article>';
    }).join('')+'</div>':'')+'</section>'+studyComparison(real,t)+
    '<section class="section"><h2>比较报告</h2>'+ (subset.length?'<div class="stack">'+subset.map(r=>'<article class="card"><div class="card-head"><h3>'+esc(r.title)+'</h3>'+link('打开对照','#comparison/'+esc(r.id),'columns-2')+'</div><p class="small muted">'+esc(r.books.map(t.bookName).join(' / '))+(r.observations?.length?' · '+r.observations.length+' 条维度记录':'')+'</p><p class="pre">'+esc(r.conclusion||r.differences||r.pending)+'</p>'+t.refs(r.assets)+'</article>').join('')+'</div>':empty('尚无比较报告','保存观察、具体差异、替代解释和支持结论的原图。','columns-2'))+'</section>';
}

function analytics(s,t,key){
  const matrix=(key==='matrix'||key?.startsWith('matrix:'))&&comparisonMatrix(s,t);
  return page('Visualizations','信息可视化','比较维度记录、对照页色彩与原图覆盖情况。',link('比较研究','#comparison','columns-2'))+
    (matrix?matrix+studyComparison(s.compareBooks.map(t.get).filter(Boolean),t)+'<div class="section">'+visualFigure(s,t)+'</div>':visualFigure(s,t))+collectionOverview(t)+coverageMatrix(t);
}
function library(s,t){
  const rows=t.all('literature');
  const shown=s.libraryMatches?rows.filter(x=>s.libraryMatches.some(y=>y.id===x.id)):rows;
  return page('Research Library','文献知识库','保存原始资料、书目信息及可核验的页码或段落。',button('导入文献','literature-upload','upload','primary'))+
    '<form class="toolbar" data-form="library-search"><input type="search" name="query" value="'+esc(s.libraryQuery)+'" placeholder="题名、作者、关键词或全文" aria-label="文献检索"><button class="button" type="submit">'+icon('search')+'检索</button></form>'+
    (shown.length?'<div class="stack">'+shown.map(r=>{
      const result=s.libraryMatches?.find(x=>x.id===r.id);
      return '<article class="card"><div class="card-head"><h3>'+esc(r.title)+'</h3>'+stamp(r.tags||'文献')+'</div><p class="small muted">'+esc([r.author,r.year,r.publication,r.note].filter(Boolean).join(' · '))+'</p>'+(r.reference?'<p>'+esc(r.reference)+'</p>':'')+(result?.snippet?'<div class="statusline">'+esc(result.position+' · '+result.snippet)+'</div>':'')+
      '<div class="actions section"><a class="button" href="'+t.file(r.id)+(result?.page?'#page='+result.page:'')+'" target="_blank" rel="noopener">阅读原文</a>'+button('查看文本','evidence','file-text','',r.id)+button('编辑著录','edit-literature','square-pen','',r.id)+'</div></article>';
    }).join('')+'</div>':empty('没有文献条目','导入本地 PDF、DOCX、TXT、Markdown 或 BibTeX 资料。','book-open'));
}
function insights(s,t){
  const rows=t.all('finding');
  return page('Evidence & Insights','研究发现','让论点、反例、编码与原始页面一起进入论文。',button('新增研究发现','finding','plus','primary'))+
    (rows.length?'<div class="stack">'+rows.map(r=>'<article class="card"><div class="card-head"><h3>'+esc(r.title)+'</h3>'+stamp(r.status,r.status==='已确认'?'green':'accent')+'</div><p class="pre">'+esc(r.claim)+'</p><p class="small muted">'+esc([r.question,r.sufficiency,r.limits].filter(Boolean).join(' · '))+'</p>'+t.refs(r.evidence)+'<div class="actions section">'+button('编辑论点','edit-finding','square-pen','',r.id)+button('回溯证据','evidence','network','',r.id)+button('历史版本','history','history','',r.id)+'</div></article>').join('')+'</div>':empty('尚无研究发现','可先记录研究假设，随后补齐支撑案例与反例。','network'));
}
function writing(s,t,key){
  const chapters=t.all('chapter').sort((a,b)=>(a.order||0)-(b.order||0));
  const current=t.get(key)||chapters[0];
  const menu=chapters.map(r=>link(r.title,'#writing/'+r.id,r.id===current?.id?'check':'file-text')).join('');
  return page('Writing Studio','论文写作室','章稿自动保存，证据引用可逐条回溯。',button('新建章节','chapter','plus','primary')+link('Word',t.api+'/export/writing?format=docx','download')+link('Markdown',t.api+'/export/writing','download'))+
    (current?'<div class="toolbar">'+menu+'</div><section class="card"><div class="card-head"><h2>'+esc(current.title)+'</h2><span id="autosave-status" class="small muted">已保存</span></div>'+
    '<form class="form" id="writing-form" data-form="chapter-save" data-id="'+current.id+'">'+field('title','章节标题',current.title,{required:true})+'<div class="split">'+field('status','进度',current.status,{list:['草稿','审阅中','定稿']})+field('order','目录顺序',current.order||1,{type:'number',extra:'min="1"'})+'</div>'+
    field('body','正文（Markdown）',current.body,{type:'area',extra:'class="tall" spellcheck="false"'})+'<button type="submit" class="button primary">保存章节</button></form>'+
    '<div class="actions section">'+button('引用已确认的证据','chapter-evidence','paperclip','',current.id)+button('版本历史','history','history','',current.id)+button('AI 辅助写作','ai','sparkles','','writing')+button('学术审稿','ai','clipboard-check','','review')+'</div>'+t.refs(current.evidence)+'</section>':
    empty('创建第一个论文章节','导入研究证据后，在这里组织论证、保存版本，并导出 Word 或 Markdown。','file-pen-line'))+
    (t.p.outline?'<details class="section"><summary>项目论文目录</summary><p class="pre">'+esc(t.p.outline)+'</p></details>':'');
}
function agents(s,t){
  const jobs=t.all('job').slice().reverse(), set=s.data.settings;
  return page('AI Research Team','AI 科研团队','为每项任务选择研究角色，确认授权资料后执行。',link('模型配置','#settings','settings-2'))+
    '<div class="grid-cards">'+Object.entries(roles).map(([k,label])=>'<section class="card"><div class="card-head"><h3>'+esc(label)+'</h3>'+icon('sparkles')+'</div><p class="small muted">'+esc(roleDescriptions[k])+'</p><div class="actions section">'+button('创建任务','ai','plus','',k)+'</div></section>').join('')+'</div>'+
    '<section class="section"><h2>任务记录</h2>'+
    (jobs.length?'<div class="stack">'+jobs.map(r=>'<article class="card"><div class="card-head"><h3>'+esc(r.title)+'</h3>'+stamp(r.status,r.status==='已完成'?'green':'accent')+'</div><p class="small muted">'+esc([r.model,formatDate(r.created,true),r.rules].filter(Boolean).join(' · '))+'</p>'+
    (r.status==='运行中'?'<div class="job-progress"></div><p class="small muted">正在请求模型并等待结果</p>':'')+(r.error?'<div class="statusline">'+esc(r.error)+'</div>':'')+
    (r.usage?'<p class="small muted">用量 '+esc(r.usage.prompt_tokens??'—')+' 输入 / '+esc(r.usage.completion_tokens??'—')+' 输出 token</p>':'')+
    '<div class="actions section">'+(r.status==='运行中'?button('取消任务','cancel-ai','circle-stop','',r.id):'')+button('任务详情','evidence','file-text','',r.id)+(r.result?button('查看输出','evidence','file-check','primary',r.result):'')+'</div></article>').join('')+'</div>':empty('尚无任务',set.textModel||set.visionModel?'选择一个角色开始研究任务。':'请先在系统设置配置实际模型。','sparkles'))+'</section>';
}
function outputs(s,t){
  return page('Research Outputs','研究成果','导出图书、编码、论文和完整项目副本。',button('新增成果','output','plus','primary'))+
    '<div class="split"><section class="card"><h2>研究数据</h2><div class="actions section">'+link('书目 Excel',t.api+'/export/books?format=xlsx','download')+link('书目 CSV',t.api+'/export/books','download')+link('复核编码 Excel',t.api+'/export/coding?format=xlsx','download')+link('数据图表','#analytics','chart-column')+'</div></section>'+
    '<section class="card"><h2>文稿与项目备份</h2><div class="actions section">'+link('论文 Word',t.api+'/export/writing?format=docx','download')+link('论文 Markdown',t.api+'/export/writing','download')+link('完整项目 ZIP',t.api+'/export/backup','archive','primary')+button('恢复为新项目','restore','archive-restore')+'</div></section></div>'+
    '<section class="section"><h2>可编辑成果</h2>'+ (t.all('output').length?'<div class="stack">'+t.all('output').map(r=>'<article class="card"><div class="card-head"><h3>'+esc(r.title)+'</h3>'+stamp(r.format||'研究成果')+'</div><p class="pre">'+esc(r.body)+'</p>'+t.refs(r.evidence)+'<div class="actions">'+button('编辑','edit-output','square-pen','',r.id)+link('Word',t.api+'/export/report?id='+r.id+'&format=docx','download')+link('Markdown',t.api+'/export/report?id='+r.id,'download')+'</div></article>').join('')+'</div>':empty('尚无独立成果','可以保存采集报告、分析图版说明、框架或进度汇报。','package-open'))+
    '</section><section class="section"><h2>比较报告导出</h2><div class="stack">'+t.all('comparison').map(r=>'<article class="card"><h3>'+esc(r.title)+'</h3><div class="actions section">'+link('Word',t.api+'/export/report?id='+r.id+'&format=docx','download')+link('Markdown',t.api+'/export/report?id='+r.id,'download')+'</div></article>').join('')+'</div></section>';
}
function settings(s,t){
  const conf=s.data.settings;
  return page('Settings','系统设置','外观、本地存储与外部服务。')+
    '<div class="split"><section class="card"><h2>外观</h2><div class="form section">'+field('theme','主题',s.theme,{list:[['system','跟随系统'],['light','浅色'],['dark','深色']],extra:'data-filter="theme"'})+checkbox('reduced','减少动态效果',s.reduced)+'</div></section>'+
    '<section class="card"><h2>本地数据</h2><p class="section small muted">SQLite 保存研究记录，原图以内容指纹独立保存。项目备份含图片、文献和版本历史。</p><div class="actions">'+link('备份项目',t.api+'/export/backup','archive')+button('恢复备份','restore','archive-restore')+'</div></section></div>'+
    '<section class="section card"><div class="card-head"><h2>模型与检索连接</h2>'+stamp(conf.textModel||conf.visionModel?'已填写模型 · 未验证':'模型未连接','accent')+'</div><p class="small muted">API 密钥保存在服务端本地配置。连接测试会发送一条通用测试请求，可能产生服务用量。</p>'+
    '<form class="form grid section" data-form="settings">'+field('base','OpenAI 兼容 API 地址',conf.base,{full:true,required:true})+field('textModel','文本模型',conf.textModel)+field('visionModel','多模态模型',conf.visionModel)+
    field('apiKey','AI API 密钥'+(conf.hasAI?'（已保存）':''),'',{type:'password',hint:'留空保留已有密钥',extra:'autocomplete="new-password"'})+checkbox('clear_apiKey','清除 AI 密钥')+
    field('braveKey','Brave Search API 密钥'+(conf.hasBrave?'（已保存）':''),'',{type:'password',extra:'autocomplete="new-password"'})+checkbox('clear_braveKey','清除 Brave 密钥')+
    field('googleKey','Google Books API 密钥'+(conf.hasGoogle?'（已保存）':''),'',{type:'password',extra:'autocomplete="new-password"'})+checkbox('clear_googleKey','清除 Google Books 密钥')+
    '<div class="full"><button class="button primary" type="submit">保存服务配置</button></div></form><div class="actions">'+[['文本连接','text'],['视觉连接','vision'],['Google Books','google'],['Brave Search','brave'],['Internet Archive','internetArchive'],['Open Library','openLibrary']].map(([n,k])=>button(n+'测试','test-provider','plug','',k)).join('')+'</div></section>';
}

const views={thesis,archive,discovery,lab,coding,comparison,analytics,library,insights,writing,agents,outputs,settings,graph:knowledgeView};
export const renderView=(view,state,tools,key)=>(views[view]||archive)(state,tools,key);
export {measurement};
