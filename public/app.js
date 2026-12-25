import {icon,esc,htmlUrl,stamp,button,link,empty,field,checkbox,checks,table,types,roles,names,statuses,resourceStatuses,bookFields,projectFields,formatDate,formFields,valueOf} from './ui.js';
import {nav,mainNav,extraNav,navEntry,renderView,viewTools,measurement} from './views.js?v=shelf';
import {selectedVisualAssets,visualSVG,comparisonObservations,comparisonMatrixSVG} from './workspace.js';
import {comparisonDimension,comparisonObservationStatuses} from './comparison-dimensions.js';
import {studyAreas,collectionParts,physicalFields,profileFields,studyEditor} from './book-study.js';
import {atlasStatCell} from './knowledge.js';
import {layers,subjects,mechanisms,groupFields} from './atlas-data.js';
import {caseTags,compareCases,comparisonCSV,crossCaseConfig} from './cross-case-data.js';
import {crossCaseInput,crossMatrixSVG,cooccurrenceSVG} from './cross-case.js';
import {atlasZoom,installAtlasInteractions} from './atlas-interactions.js';
import {codedPlates,plateStatus,plateLocation,savedPlanState} from './study-flow.js';

const app=document.querySelector('#app');
installAtlasInteractions(app);
const dialog=document.querySelector('#dialog');
const toastBox=document.querySelector('#toast');
const saved=key=>localStorage.getItem('scholarspace:'+key);
const remember=(key,value)=>localStorage.setItem('scholarspace:'+key,value);
const dark=matchMedia('(prefers-color-scheme:dark)');
const state={
  project:saved('project'),projects:[],data:null,
  theme:saved('theme')||'system',reduced:saved('reduced')==='1',
  archiveQuery:'',category:'',list:false,pilotOnly:false,compareBooks:[],compareAssets:{},compareZoom:100,compareType:'',
  compareDimension:'color',compareReport:'',compareDrafts:{},
  visualMeasurements:[],visualDistribution:'saturation',zoom:75,reading:false,selectRegion:false
};
const route=()=>location.hash.slice(1).split('/').map(x=>decodeURIComponent(x||''));
const tools=()=>viewTools(state);
const icons=()=>window.lucide?.createIcons({attrs:{class:'ico','aria-hidden':'true'}});
function applyTheme(){
  document.documentElement.dataset.theme=state.theme==='system'?(dark.matches?'dark':'light'):state.theme;
  document.documentElement.dataset.motion=state.reduced?'reduced':'normal';
}
dark.addEventListener('change',applyTheme);
applyTheme();

let toastTimer;
function toast(text){
  toastBox.textContent=text;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>toastBox.textContent='',5200);
}
async function request(url,opt={}){
  const req={method:opt.method||'GET',headers:{}};
  if(opt.json!==undefined){req.headers['Content-Type']='application/json';req.body=JSON.stringify(opt.json);}
  if(opt.file){req.headers['Content-Type']='application/octet-stream';req.body=opt.file;}
  const res=await fetch(url,req);
  const result=await res.json();
  if(!res.ok) throw new Error(result.error||'请求失败');
  return result;
}
const get=path=>request(tools().api+path);
const post=(path,json)=>request(tools().api+path,{method:'POST',json});
const put=(path,json)=>request(tools().api+path,{method:'PUT',json});
const writeRecord=(kind,id,data)=>id?put('/record/'+id,data):post('/records/'+kind,data);

function centerCatalog(){
  const stage=app.querySelector('.stage-scroller');
  const book=stage?.querySelector('.stage-book');
  if(!book)return;
  stage.scrollLeft=book.offsetLeft+(book.offsetWidth-stage.clientWidth)/2;
}

function render(options={}){
  const [raw,key]=route(), view=navEntry(raw)[0], t=tools();
  if(!state.data){
    app.innerHTML='<main class="main"><div class="brand"><span class="mark"></span><strong>ScholarSpace</strong></div>'+empty('创建论文研究项目','从研究问题和样本计划开始。')+button('新建项目','new-project','plus','primary')+'</main>';
    icons();
    return;
  }
  const content=renderView(view,state,t,key);
  if(options.mainOnly&&app.querySelector('.main')){
    app.querySelector('.main').innerHTML=content;
    icons();
    centerCatalog();
    return;
  }
  const tabs=mainNav.map(([name,title,,ico])=>
    '<a class="workspace-tab '+(name===view?'active':'')+'" href="#'+name+'" '+(name===view?'aria-current="page"':'')+'>'+icon(ico)+'<span>'+title+'</span></a>').join('')+
    '<a class="workspace-tab" href="/globe.html?project='+encodeURIComponent(t.p.id)+'">'+icon('globe')+'<span>球形图谱</span></a>'+
    '<a class="workspace-tab" href="http://localhost:4174/#workspace">'+icon('users')+'<span>账号工作区</span></a>';
  app.innerHTML='<div class="studio-shell"><header class="studio-header"><div class="studio-nav">'+
    '<a class="studio-brand" href="#archive"><span class="mark"></span><span><strong>ScholarSpace</strong><small>出版视觉档案</small></span></a>'+
    '<div class="studio-tools">'+
    '<button class="studio-icon" data-act="global-search" aria-label="全局搜索" title="全局搜索 ⌘K">'+icon('search')+'</button>'+
    '<button class="studio-icon" data-act="workspace-tools" aria-label="项目与工具" title="项目与工具">'+icon('ellipsis')+'</button></div></div></header>'+
    '<div class="studio-body"><nav class="studio-rail" aria-label="主要研究功能">'+tabs+'</nav>'+
    '<main class="main studio-main enter '+(view==='archive'&&!key?'studio-shelf':'')+'" id="main">'+content+'</main></div></div>';
  icons();
  centerCatalog();
}
async function reload({paint=true}={}){
  const project=state.project;
  if(project){
    const data=await request('/api/projects/'+encodeURIComponent(project));
    if(project!==state.project) return;
    state.data=data;
  }else state.data=null;
  if(paint) render();
  scheduleJobs();
}
async function refreshProjects(){
  state.projects=await request('/api/projects');
  if(!state.projects.some(p=>p.id===state.project)) state.project=state.projects[0]?.id||null;
  if(state.project) remember('project',state.project);
}
function loadComparison(report,t){
  if(report?.kind!=='comparison'||state.compareReport===report.id)return;
  state.compareReport=report.id;
  state.compareBooks=report.books.slice();
  state.compareType='';
  state.compareAlignment='';
  state.compareDimension=comparisonObservations(state,t)[0]?.dimension||'color';
}
async function navigate(){
  const [view,key]=route();
  if(view==='graph'&&key!=='cases'&&tools().get(key)?.kind==='finding'&&(!state.atlasMode||['explore','cross','sequence','matrix'].includes(state.atlasMode)))state.atlasMode='findings';
  if(view==='comparison'&&key){
    const t=tools(), b=t.get(key);
    if(b?.kind==='book'){
      state.compareReport='';
      state.compareBooks=(b.group?t.all('book').filter(x=>x.group===b.group):[b]).map(x=>x.id);
      state.compareAlignment='';
    }
    loadComparison(b,t);
  }
  if(view==='discovery'&&key&&state.searchBook!==key){
    state.searchResults=null;
    state.searchBook=key;
  }
  if(view==='analytics'){
    state.visualMeasurements=readVisualSelection();
    if(key?.startsWith('matrix:')){
      const t=tools();
      loadComparison(t.get(key.slice(7)),t);
    }
  }
  render();
}
const go=(view,id='')=>{
  const hash='#'+view+(id?'/'+encodeURIComponent(id):'');
  if(location.hash===hash) void navigate().catch(e=>toast(e.message));
  else location.hash=hash;
};
async function switchProject(id){
  state.project=id; remember('project',id);
  for(const key of Object.keys(state))if(key.startsWith('atlas')||key.startsWith('cross'))delete state[key];
  Object.assign(state,{compareBooks:[],compareAssets:{},compareType:'',compareDimension:'color',compareReport:'',compareDrafts:{},compareAlignment:'',compareProfile:'',graphKind:'',searchBook:'',searchResults:null,labAsset:'',libraryMatches:null,libraryQuery:'',archiveQuery:'',category:'',visualMeasurements:[],visualDistribution:'saturation'});
  await reload({paint:false});
  closeDialog();go('archive');
}
let poll;
function scheduleJobs(){
  clearTimeout(poll);
  if(!state.data?.records.some(r=>r.kind==='job'&&r.status==='运行中')) return;
  poll=setTimeout(async()=>{
    try {
      const before=state.data.records.filter(x=>x.kind==='job'&&x.status==='运行中').map(x=>x.id);
      await reload({paint:false});
      const ended=state.data.records.filter(x=>before.includes(x.id)&&x.status!=='运行中');
      if(ended.length) toast(ended.map(x=>x.title+' · '+x.status).join(' / '));
      if(route()[0]==='agents'&&!dialog.open) render({mainOnly:true});
    }catch(e){toast(e.message);}
  },2200);
}
function openDialog(title,content,cls=''){
  dialog.className=cls;
  dialog.dataset.mode='';
  dialog.innerHTML='<header class="dialog-head"><h2 id="dialog-title">'+esc(title)+'</h2><button type="button" class="iconbtn" data-act="close" aria-label="关闭">'+icon('x')+'</button></header><div class="dialog-body">'+content+'</div>';
  if(!dialog.open) dialog.showModal();
  icons();
}
function closeDialog(){if(dialog.open) dialog.close();}
function form(type,content,id='',label='保存',extra=''){
  return '<form class="form grid" data-form="'+type+'" data-id="'+esc(id)+'" '+extra+'>'+content+'<div class="actions full"><button type="submit" class="button primary">'+esc(label)+'</button>'+button('取消','close')+'</div></form>';
}

function bookDialog(record={},title){
  openDialog(title||(record.id?'编辑图书档案':'新增图书'),form('book',formFields(bookFields,record)+
    '<p class="small muted full">不同版本请使用独立样本编号。同 ISBN 的不同版本或印次，请在各档案填写不同版次或印次。</p>'+
    '<div class="full">'+checkbox('pilotEnabled','加入本项目的预编码样本',record.pilotEnabled)+'</div>',record.id));
}
function projectDialog(){
  openDialog('新建论文项目',form('new-project',formFields(projectFields,{target:0,pilotTarget:0}),'','创建项目'));
}
function manualDialog(record={}){
  openDialog(record.id?'修订编码变量 v'+record.version:'新增编码变量',form('manual',
    field('name','变量名称',record.name,{required:true})+
    field('variableType','测量尺度',record.variableType,{list:['定类','定序','定距','定比']})+
    field('valueType','输入方式',record.valueType,{list:['单选','多选','数值','文本']})+
    field('unit','分析单元',record.unit,{list:['封面级','页面级','跨页级','图像级','整书级']})+
    field('definition','操作定义',record.definition,{type:'area',full:true,required:true})+
    field('criteria','分类标准',record.criteria,{type:'area',full:true})+
    field('rules','判定规则',record.rules,{type:'area',full:true,required:true})+
    field('options','分类选项',record.options,{type:'area',full:true,hint:'单选或多选变量请用换行或逗号分隔。所有变量可记“不适用”。'})+
    field('example','典型示例',record.example,{type:'area'})+field('counterexample','反例',record.counterexample,{type:'area'}),record.id,record.id?'发布修订版本':'保存 v1'));
}
function codingDialog(record={},target){
  const t=tools(), books=t.all('book'), manuals=t.all('manual');
  if(!manuals.length){manualDialog();toast('先建立变量，再创建编码记录');return;}
  if(!books.length){bookDialog();return;}
  const book=t.get(record.book||target)||books.find(x=>x.pilotEnabled&&t.assets(x.id).length)||books.find(x=>t.assets(x.id).length)||books[0];
  const manual=t.get(record.manual)||manuals[0];
  const references=t.assets(book.id);
  const value=manual.valueType==='单选'?field('value','编码值',record.value,{list:[['','请选择'],...(manual.options||'').split(/[,，\n]/).map(s=>s.trim()).filter(Boolean),'不适用'],required:true}):
    field('value','编码值',record.value,{required:true,hint:manual.valueType==='多选'?'可用选项：'+manual.options+'。用逗号分隔。':'不适用时填写“不适用”。'});
  openDialog(record.id?'编辑编码记录':'新增编码',form('coding',
    field('book','图书',book.id,{list:books.map(x=>[x.id,t.bookName(x.id)]),extra:'data-coding-select'})+
    field('manual','手册变量',manual.id,{list:manuals.map(x=>[x.id,x.name+' · v'+x.version]),extra:'data-coding-select'})+
    '<p class="small muted full">'+esc(manual.unit+' · '+manual.definition+' · '+manual.rules)+'</p>'+
    field('phase','研究阶段',record.phase||(book.pilotEnabled?'预编码':'正式编码'),{list:book.pilotEnabled?['预编码','正式编码']:['正式编码']})+
    field('unitLabel','分析单元标识 / 页码',record.unitLabel,{required:true,placeholder:'如 P3 · 第 42–43 页'})+
    field('analyst','初编者',record.analyst,{required:true})+value+
    '<label class="field full">对应原图</label><div class="full">'+checks('assets',references.map(x=>[x.id,t.assetName(x)]),record.assets)+'</div>'+
    field('analysis','AI 初步分析（可选）',record.analysis,{list:[['','人工独立编码'],...t.all('analysis').filter(x=>x.book===book.id).map(x=>[x.id,x.title+' · '+formatDate(x.created,true)])],full:true})+
    field('basis','判断依据',record.basis,{type:'area',full:true,required:true}),record.id,record.id?'保存新编码版本':'保存编码'));
}
function reviewDialog(record){
  const t=tools(), manual=t.get(record.manual);
  const old=t.all('review').filter(x=>x.coding===record.id&&x.codingVersion===record.version);
  openDialog('独立复核', '<p class="statusline">'+esc(t.bookName(record.book)+' / '+record.unitLabel+' · '+manual.name+' v'+record.manualVersion+': '+record.value)+'</p>'+
    (manual.version!==record.manualVersion?'<p class="statusline">手册已更新。请先按新版重编，再提交复核。</p>':'')+t.refs(record.assets)+
    form('review',field('reviewer','复核者', '',{required:true,hint:'需与初编者 '+record.analyst+' 不同'})+
      field('status','复核判定','已通过',{list:['已通过','需修订','已否定']})+
      field('value','复核值',record.value,{required:true})+field('note','修改或通过的依据','',{type:'area',full:true,required:true}),record.id,'提交复核')+
    (old.length?'<details class="section"><summary>已有复核记录</summary>'+table(['复核者','结果','复核值','备注'],old.map(r=>[esc(r.reviewer),esc(r.status),esc(r.value),esc(r.note)]))+'</details>':''));
}
function assetDialog(a){
  openDialog('图片编目',form('asset',field('category','页面类型',a.category,{list:types})+field('page','原书页码或定位',a.page,{placeholder:'如 42–43、无页码或折页'})+
    field('order','阅读排序',a.order,{type:'number',required:true,extra:'step="1"'})+field('unit','预编码单元',a.unit,{list:[['','未分配'],'P1','P2','P3','P4','P5']})+
    field('note','来源、授权或编目备注',a.note,{type:'area',full:true})+
    '<div class="full">'+checkbox('confirmCatalog','确认部位和页码，加入待编码清单',false)+'</div>',a.id));
}
function plateCheckDialog(book){
  const t=tools(), coded=codedPlates(t.rows);
  const unchecked=t.assets(book.id).filter(asset=>plateStatus(asset,coded)==='待核对');
  const batch=unchecked.slice(0,100);
  if(!batch.length){toast('没有待核对图版，已编目图版可在档案中单独编辑');return;}
  const cards=batch.map(asset=>'<section class="plate-review-row">'+
    '<img loading="lazy" src="'+esc(t.file(asset.id,'?thumb'))+'" alt="'+esc(asset.filename)+'">'+
    '<div><strong>'+esc(asset.filename)+'</strong>'+checkbox('plates','核对此张',false,asset.id)+'</div>'+
    field('category_'+asset.id,'图版部位',asset.category,{list:types})+
    field('page_'+asset.id,'页码或位置',asset.page,{placeholder:'如 42–43、无页码或封面内侧'})+
    '<input type="hidden" name="updated_'+esc(asset.id)+'" value="'+esc(asset.updated)+'"></section>').join('');
  openDialog('核对图版 · '+t.bookName(book.id),form('plate-check',
    '<p class="small muted full">请核对原图后勾选。封面、版权页和目录可填写「无页码」。'+
    (unchecked.length>batch.length?'本批 '+batch.length+' 张，共 '+unchecked.length+' 张待核对。':'')+'</p>'+
    '<div class="plate-review-list full">'+cards+'</div>',book.id,'确认选中的图版'));
}
function planDialog(id){
  if(state.crossDemo)return;
  const plan=tools().get(id), config=crossCaseConfig(state);
  if(config.ids.length<2)throw new Error('请先载入至少两本图书');
  openDialog(plan?'更新比较方案':'保存比较方案',form('comparison-plan',
    field('title','方案名称',plan?.title||'',{required:true,full:true,extra:'maxlength="200"'})+
    '<p class="small muted full">'+esc(config.ids.map(tools().bookName).join(' / ')+' · '+(config.part||'全部部位')+' · '+config.phase)+'</p>',
    plan?.id||''));
}
function fieldLog(b){
  const pilot=b.pilot?.units||[];
  openDialog('现场记录 · '+b.code,form('field-log',
    pilot.map(u=>field('pilot_'+u.code,u.code+' · '+u.name,b.pilotLog?.[u.code],{hint:u.guide})).join('')+
    (b.tasks||[]).map((u,i)=>field('field_'+i,'拍摄要点 '+(i+1),b.fieldLog?.[i],{hint:u})).join(''),b.id));
}
function availableEvidence(t,confirmed=false,self){
  return t.rows.filter(r=>{
    if(r.id===self) return false;
    if(r.kind==='coding') return !confirmed||state.data.reviewed.includes(r.id);
    if(r.kind==='finding') return !confirmed||r.status==='已确认';
    return ['asset','literature','analysis','comparison','measurement','resource'].includes(r.kind)&&(!confirmed||!['analysis','resource','measurement'].includes(r.kind));
  }).map(r=>[r.id,t.evidenceLabel(r)]);
}
function findingDialog(record={}){
  const t=tools(), qs=(t.p.questions||'').split('\n').map(x=>x.trim()).filter(Boolean);
  openDialog(record.id?'编辑研究发现':'新增研究发现',form('finding',
    field('title','论点标题',record.title,{required:true,full:true})+
    field('question','研究问题',record.question,{list:[['','选择研究问题'],...new Set([...qs,...record.question?[record.question]:[]])],full:true})+
    field('claim','学术论点',record.claim,{type:'area',full:true,required:true})+
    '<div class="field full">支持证据'+checks('evidence',availableEvidence(t,false,record.id),record.evidence)+'</div>'+
    '<details class="full"><summary>研究样本、变量与反例证据</summary><p class="small muted section">适用图书样本</p>'+checks('books',t.all('book').map(b=>[b.id,t.bookName(b.id)]),record.books)+
    '<p class="small muted section">涉及的编码变量</p>'+checks('variables',t.all('manual').map(r=>[r.id,r.name]),record.variables)+
    '<p class="small muted section">反例或缺口的证据</p>'+checks('counterEvidence',availableEvidence(t,false,record.id),record.counterEvidence)+'</details>'+
    field('counter','反例与替代解释',record.counter,{type:'area'})+
    field('common','共性证据摘要',record.common,{type:'area'})+
    field('difference','差异证据摘要',record.difference,{type:'area'})+
    field('interpretation','可能的解释路径',record.interpretation,{type:'area'})+
    field('partyEvidence','形象表达关联及依据',record.partyEvidence,{type:'area'})+
    field('alternative','其他可能的解释',record.alternative,{type:'area'})+
    field('strategy','可检验的设计策略',record.strategy,{type:'area'})+
    field('limits','研究局限',record.limits,{type:'area'})+
    field('sufficiency','证据充分程度',record.sufficiency,{list:[['','未评估'],'初步','部分','充分']})+
    field('status','人工审核状态',record.status,{list:statuses})+
    field('chapter','论文章节',record.chapter,{list:[['','未关联'],...t.all('chapter').map(x=>[x.id,x.title])],full:true})+
    field('paragraph','论文段落定位',record.paragraph,{full:true})+
    '<div class="field full">案例标签'+checks('caseTags',caseTags.map(tag=>[tag,tag]),record.caseTags)+'</div>',record.id));
}
function atlasNodeDialog(record={}){
  const t=tools();
  const nodes=t.all('atlasNode').filter(row=>row.id!==record.id&&row.status!=='已归档');
  const relationships=[...t.all('book'),...t.all('manual'),...t.all('finding'),...nodes,...t.all('comparison'),...t.all('chapter')];
  openDialog(record.id?'编辑图谱节点':'新增图谱节点',form('atlas-node',
    field('title','节点标题',record.title,{required:true,full:true})+
    field('layer','节点层级',record.layer||layers[5],{list:layers})+
    field('status','研究状态',record.status||'研究假设',{list:[...statuses,'已归档']})+
    field('subject','表达主体',record.subject,{list:[['','未指定'],...subjects],full:true})+
    field('mechanismKey','所属候选机制',record.mechanismKey,{list:[['','未指定'],...mechanisms],full:true})+
    field('description','解释或观察',record.description,{type:'area',full:true})+
    field('conditions','适用条件或边界',record.conditions,{type:'area',full:true})+
    '<details class="full"><summary>关联研究节点</summary>'+checks('links',relationships.map(row=>[row.id,row.kind==='book'?t.bookName(row.id):row.title||row.name]),record.links)+'</details>'+
    '<details class="full"><summary>附上原图、编码或文献</summary>'+checks('evidence',availableEvidence(t),record.evidence)+'</details>'+
    (record.id?field('mergedInto','同层节点归并',record.mergedInto,{full:true,list:[['','独立节点'],...nodes.filter(row=>row.layer===record.layer).map(row=>[row.id,row.title])]})+
      '<div class="actions full">'+button('历史版本','history','history','',record.id)+'</div>':''),record.id));
}
function comparisonAssetIds(t){
  return selectedVisualAssets(state,t).filter(Boolean).map(asset=>asset.id);
}
function observationDetail(entry,t){
  const labels=[['observation',entry.status==='证据不足'?'观察与证据缺口':'观察事实'],['interpretation','待验证阐释']];
  return '<p class="section">'+stamp(entry.status,entry.status==='已观察'?'green':'accent')+'</p>'+
    labels.filter(([key])=>entry[key]).map(([key,label])=>'<h3 class="section">'+label+'</h3><p class="pre">'+esc(entry[key])+'</p>').join('')+
    t.refs(entry.evidence);
}
function comparisonNote(book){
  const t=tools(), dimension=comparisonDimension(state.compareDimension);
  const entry=comparisonObservations(state,t).find(row=>row.book===book&&row.dimension===dimension.id);
  const assets=t.assets(book), asset=selectedVisualAssets(state,t)[state.compareBooks.indexOf(book)];
  const suggested=[asset?.id,...(dimension.id==='cover'?assets.filter(item=>item.category==='封底').slice(0,1).map(item=>item.id):[])].filter(Boolean);
  openDialog('观察记录 · '+dimension.title,form('compare-note',
    '<div class="full"><h3>'+esc(t.bookName(book))+'</h3><p class="section">'+esc(dimension.observe)+'</p><p class="small muted">'+esc(dimension.question)+'</p></div>'+
    '<input type="hidden" name="dimension" value="'+dimension.id+'">'+
    field('status','记录状态',entry?.status||(asset?'已观察':'证据不足'),{list:[['','未记录'],...comparisonObservationStatuses],full:true})+
    field('observation','观察事实、页面定位或证据缺口',entry?.observation,{type:'area',full:true,extra:'maxlength="6000"',placeholder:'记录所见结构和页码。资料缺失时写明待查范围。'})+
    field('interpretation','待验证的形象表达阐释',entry?.interpretation,{type:'area',full:true,extra:'maxlength="6000"',placeholder:'说明可能的表达及判断依据。'})+
    '<div class="field full">关联原图'+checks('evidence',assets.map(image=>[image.id,t.assetName(image)]),entry?.evidence||suggested)+'</div>'+
    '<p class="small muted full">记录先加入当前对照草稿。选择「保存比较报告」写入项目数据库。</p>',book,'纳入对照'));
}
function comparisonDialog(record={}){
  const t=tools(), books=state.compareBooks;
  if(books.length<2){toast('请先载入至少两本图书');return;}
  const rows=comparisonObservations(state,t), retained=rows.filter(row=>books.includes(row.book));
  const evidence=new Set(retained.flatMap(row=>row.evidence));
  openDialog(record.id?'编辑比较报告':'保存比较报告',form('comparison',
    field('title','比较主题',record.title,{required:true,full:true})+
    '<p class="small muted full">'+esc(books.map(t.bookName).join(' / '))+'</p>'+
    books.map(id=>'<input type="hidden" name="books" value="'+id+'">').join('')+
    field('category','对照方式',record.category??state.compareType,{full:true,placeholder:'如 同文本异版 / 相同章节'})+
    '<div class="statusline full">本次保存含 '+retained.length+' 条维度记录、'+evidence.size+' 张关联原图。'+
    (retained.length<rows.length?'已移出对照的样本记录不计入本次报告。':'')+'</div>'+
    '<div class="field full">报告补充原图'+checks('assets',books.flatMap(id=>t.assets(id).map(a=>[a.id,t.bookName(id)+' · '+t.assetName(a)])),record.assets||comparisonAssetIds(t))+'</div>'+
    [['common','共同特征'],['differences','差异与具体位置'],['context','可能的出版语境'],['counter','反例'],['conclusion','现有证据支持的结论'],['pending','仍待验证']].map(([key,title])=>field(key,title,record[key],{type:'area'})).join(''),record.id));
}
function resourceDialog(record={},isNew=false){
  const t=tools();
  openDialog('核验检索来源',form('resource',
    field('book','归入图书',record.book,{list:[['','请选择'],...t.all('book').map(b=>[b.id,t.bookName(b.id)])],required:true,full:true})+
    field('title','来源标题',record.title,{required:true,full:true})+field('url','来源网址',record.url,{type:'url',required:true,full:true})+
    field('provider','检索渠道',record.provider||'人工查证')+
    field('status','资源类型',record.status,{list:resourceStatuses})+
    field('match','版本匹配',record.match,{list:['待人工核验','ISBN 匹配','其他版本信息匹配','版本不匹配']})+
    field('access','访问权限',record.access)+field('edition','版本信息',record.edition)+field('completeness','资料完整程度',record.completeness)+
    field('note','资料范围与核验备注',record.note,{type:'area',full:true})+
    '<input type="hidden" name="searchedAt" value="'+esc(record.searchedAt||new Date().toISOString())+'"><input type="hidden" name="query" value="'+esc(record.query||'')+'">',isNew?'':record.id,'确认并保存'));
}
function chapterDialog(){
  const t=tools();
  openDialog('新建章节',form('chapter',field('title','章节标题','',{required:true,full:true})+
    field('order','目录顺序',t.all('chapter').length+1,{type:'number',extra:'min="1"'})+
    field('status','状态','草稿',{list:['草稿','审阅中','定稿']})+
    field('body','正文','',{type:'area',full:true}),'','创建章节'));
}
function outputDialog(record={}){
  openDialog(record.id?'编辑研究成果':'新增研究成果',form('output',
    field('title','成果名称',record.title,{required:true,full:true})+
    field('format','成果类型',record.format,{list:['研究进度汇报','案例图版说明','设计策略模型','理论框架','单本研究报告','参考文献清单','其他'],full:true})+
    field('body','成果内容',record.body,{type:'area',full:true})+
    '<div class="field full">研究依据'+checks('evidence',availableEvidence(tools()),record.evidence)+'</div>',record.id));
}
function aiCodingDialog(target,carry={}){
  const t=tools(), manuals=t.all('manual'), books=t.all('book');
  if(!manuals.length){manualDialog();toast('请先建立手册变量');return;}
  const b=t.get(target)||books.find(x=>x.pilotEnabled&&t.assets(x.id).length)||books.find(x=>t.assets(x.id).length)||books[0];
  if(!b){toast('请先创建图书档案');return;}
  openDialog('AI 辅助初编',form('ai-coding',
    field('book','图书版本',b.id,{list:books.map(x=>[x.id,t.bookName(x.id)]),extra:'data-ai-coding-book'})+
    field('manual','手册变量',carry.manual,{list:manuals.map(x=>[x.id,x.name+' · v'+x.version])})+
    field('phase','研究阶段',b.pilotEnabled?(carry.phase||'预编码'):'正式编码',{list:b.pilotEnabled?['预编码','正式编码']:['正式编码']})+
    field('unitLabel','分析单元定位',carry.unitLabel,{required:true,placeholder:'如 P3 · 第 42–43 页'})+
    '<div class="field full">原图与页码'+checks('assets',t.assets(b.id).map(x=>[x.id,t.assetName(x)]),carry.assets)+'</div>'+
    '<p class="statusline full">向 '+esc(state.data.settings.base)+' 发送项目研究背景、所选手册变量和原图。AI 只产生候选值与依据。</p>'+
    '<div class="full">'+checkbox('consent','确认发送所选资料，可能产生服务用量')+'</div>','','提交初编任务'));
}
function codingFromAI(id){
  const analysis=tools().get(id), spec=analysis?.codingSpec;
  if(!spec)return;
  const manual=tools().get(spec.manual);
  if(manual?.version!==spec.manualVersion){
    toast('手册已更新，请基于新版变量重新初编');return;
  }
  let record={};
  try{
    const text=analysis.output.replace(/^\s*```(?:json)?\s*/i,'').replace(/\s*```\s*$/,'');
    record=JSON.parse(text);
  }catch{}
  codingDialog({...spec,analysis:id,assets:analysis.assets,analyst:'AI '+analysis.providerModel,
    value:typeof record.value==='string'?record.value:'',basis:typeof record.basis==='string'?record.basis:analysis.output});
}
function aiDialog(role='visual'){
  const t=tools(),[view,key]=route(), config=state.data.settings;
  const firstId=document.querySelector('[data-filter=labAsset]')?.value||state.labAsset||t.assets(key)[0]?.id;
  const dimension=role==='compare'&&view==='comparison'?comparisonDimension(state.compareDimension):null;
  const selected=role==='compare'?[...new Set([...comparisonAssetIds(t),...(dimension?comparisonObservations(state,t).filter(row=>row.dimension===dimension.id&&state.compareBooks.includes(row.book)).flatMap(row=>row.evidence):[])])].slice(0,12):
    role==='visual'&&firstId?[firstId]:[];
  const chapter=view==='writing'?(t.get(key)||t.all('chapter')[0]):null;
  const purpose={
    visual:'按六个层次分析选定原图。区分可观察视觉事实、推断、理论阐释和证据缺口，核对版次与实物判断的边界。',
    compare:'比较对应页面、共同特征、具体差异、可比性、出版语境、反例及需要验证的判断。',
    methods:'检查目的性抽样、分析单元、变量定义、反例和复核条件。',
    discovery:'核查所选版本、已归档资源和待补材料。',
    writing:'以所选已确认的研究证据拟写可核验论证，标记证据定位和约束。',
    review:'从出版学、设计学和研究方法检查论证，主动查找反例与证据不足。',
    theory:'根据所选材料分析出版语境、视觉表征、可援引的原文及替代解释。',
    advisor:'根据目前的研究设计与所选材料，提出可执行的下一步任务。'
  };
  if(view==='graph')purpose[role]+=' 只生成可复核的候选发现。列出研究问题、变量、适用样本及数量、支持与不支持案例、图版页码、理论依据、解释与替代解释、适用边界、论文位置和待验证策略。材料不足时标记为研究假设，并注明缺失的证据。';
  const originals=t.all('asset').filter(a=>(!dimension||state.compareBooks.includes(a.book))&&(role!=='visual'||!key||a.book===key));
  const lit=t.all('literature');
  const content=field('role','科研角色',role,{list:dimension?[[role,roles[role]]]:Object.entries(roles),full:true})+
    (dimension?'<input type="hidden" name="comparisonDimension" value="'+dimension.id+'"><p class="statusline full">'+esc(dimension.title+' · '+dimension.observe+' '+dimension.question)+'</p>':'')+
    field('prompt','任务说明 / 待审阅章稿',purpose[role]+(role==='review'&&chapter?'\n\n章稿 · '+chapter.title+'\n'+(chapter.body||'') : ''),{type:'area',full:true,required:true})+
    '<div class="field full">原图（每次至多 12 张，最长边缩至 1600px）'+checks('assets',originals.map(a=>[a.id,t.bookName(a.book)+' / '+t.assetName(a)]),selected)+'</div>'+
    '<div class="field full">授权文字资料'+checks('evidence',availableEvidence(t,role==='writing'||role==='review').filter(([id])=>t.get(id).kind!=='asset'),chapter?.evidence)+'</div>'+
    (lit.length?'<details class="full"><summary>文献摘录定位（可选）</summary><p class="small muted">勾选文献并填写对应页码或段落；未填写时只发送文献著录。</p>'+lit.map(r=>field('locator_'+r.id,r.title,'',{placeholder:'如 3 或 段落 12'})).join('')+'</details>':'')+
    '<div class="statusline full">目标服务 '+esc(config.base)+'。发送本项目题目、范围、研究方法、研究问题、任务文字和勾选资料。'+
    (config.textModel||config.visionModel?'服务商可能记录请求或收取费用。':'请在系统设置配置模型名称。')+'</div>'+
    '<div class="full">'+checkbox('consent','我确认本次外发范围与可能产生的用量')+'</div>';
  openDialog('AI 科研任务',form('ai',content,'','开始真实请求'));
}

let viewerAsset, region, dragStart;
function viewer(id,reset=true){
  const t=tools(), a=t.get(id);
  if(!a||a.kind!=='asset')return;
  if(reset){region=null;state.selectRegion=false;}
  viewerAsset=id;
  const list=t.assets(a.book), index=list.findIndex(x=>x.id===id);
  const references=t.all('finding').filter(r=>[...(r.evidence||[]),...(r.counterEvidence||[])].some(key=>{
    if(key===id)return true;
    const record=t.get(key);
    return record?.assets?.includes(id)||record?.observations?.some(row=>row.evidence?.includes(id));
  }));
  const next=state.reading&&list[index+1]?list[index+1]:null;
  const normalized=(r)=>'--x:'+r.x*100+'%;--y:'+r.y*100+'%;--w:'+r.w*100+'%;--h:'+r.h*100+'%';
  function image(p,first){
    const boxes=(p.annotations||[]).map(r=>'<span class="roi" style="'+normalized(r)+'" title="'+esc(r.note)+'"></span>').join('');
    return '<div class="viewer-canvas '+(first&&state.selectRegion?'selecting':'')+'" data-canvas="'+p.id+'"><img src="'+t.file(p.id)+'" alt="'+esc(t.assetName(p))+'" draggable="false">'+boxes+(first?'<span class="roi" id="roi" '+(region?'style="'+normalized(region)+'"':'hidden')+'></span>':'')+'</div>';
  }
  const readings=state.reading?'48%':state.zoom+'%';
  openDialog(t.bookName(a.book)+' · '+a.category,
    '<div class="toolbar">'+button('上一张','viewer-step','chevron-left','','-1')+stamp((index+1)+' / '+list.length)+button('下一张','viewer-step','chevron-right','','1')+
    button(state.reading?'单页':'跨页','viewer-reading','book-open')+button(state.selectRegion?'退出框选':'框选细节','viewer-region','crop',state.selectRegion?'primary':'')+
    '<label class="field">原图缩放<input type="range" data-zoom="viewer" min="25" max="240" value="'+state.zoom+'"></label></div>'+
    '<div class="viewer" style="--zoom:'+readings+'">'+image(a,true)+(next?image(next,false):'')+'</div>'+
    '<p class="small muted section">'+esc(t.assetName(a))+' · '+a.width+'×'+a.height+' px</p>'+
    '<div class="actions">'+link('保存原图',t.file(a.id,'?download'),'download')+button('编目','edit-asset','tag','',a.id)+button('区域色彩','measure-region','palette','',a.id)+button('保存框选标注','save-region','square-pen','',a.id)+'</div>'+
    ((a.origins||[]).length?'<section class="card section"><h3>线上来源</h3>'+a.origins.map(origin=>'<p class="small muted section">'+esc([origin.format,origin.isbn?'ISBN '+origin.isbn:'',origin.year,formatDate(origin.checkedAt,true)].filter(Boolean).join(' · '))+'</p><div class="actions"><a class="button" href="'+htmlUrl(origin.url)+'" target="_blank" rel="noopener noreferrer">'+icon('external-link')+esc(origin.provider)+'</a><a class="button ghost" href="'+htmlUrl(origin.image)+'" target="_blank" rel="noopener noreferrer">源站图像</a></div>').join('')+'</section>':'')+
    (a.annotations?.length?'<details class="section"><summary>已保存局部标注 · '+a.annotations.length+'</summary>'+a.annotations.map(r=>'<p class="small">'+esc(r.note)+'</p>').join('')+'</details>':'')+
    (references.length?'<section class="card section"><h3>引用本图的研究发现</h3>'+references.map(row=>'<p>'+stamp(row.status)+' '+link(row.title,'#graph/'+encodeURIComponent(row.id))+'</p>').join('')+'</section>':''),'wide');
}
async function showEvidence(id){
  const t=tools(), r=t.get(id)||await get('/record/'+id);
  if(r.kind==='asset'){viewer(id);return;}
  if(r.kind==='book'){closeDialog();go('archive',id);return;}
  let body='';
  if(r.kind==='analysis'){
    body='<p class="statusline">模型输出 · 待人工核验 · '+esc(r.providerModel)+' / '+esc(r.ruleVersion)+'</p><p class="pre">'+esc(r.output)+'</p>'+t.refs([...(r.assets||[]),...(r.evidence||[])])+
      '<div class="actions section">'+(r.codingSpec?button('载入 AI 编码候选','coding-from-ai','list-checks','primary',r.id):button('载入待审发现草稿','atlas-ai-draft','notebook-pen','',r.id))+'</div>';
  }else if(r.kind==='literature'){
    const document=await get('/record/'+id);
    body='<div class="actions"><a href="'+t.file(id)+'" target="_blank" rel="noopener" class="button">查看原始文献</a>'+button('编辑著录','edit-literature','square-pen','',id)+'</div>'+
      (document.text?.some(x=>x.text.trim())?document.text.filter(x=>x.text.trim()).slice(0,30).map(x=>'<details class="section"><summary>'+esc(x.page?'第 '+x.page+' 页':x.position)+'</summary><p class="pre small">'+esc(x.text)+'</p></details>').join(''):'<p class="statusline">未提取到文本。请查看原始文件。</p>');
  }else if(r.kind==='measurement'){
    body=measurement(r)+t.refs([r.asset]);
  }else if(r.kind==='job'){
    const full=await get('/record/'+id);
    body='<p class="statusline">'+esc(full.status+' · '+full.model+' · '+(full.error||''))+'</p><p class="pre">'+esc(full.prompt)+'</p>'+
      '<details class="section"><summary>请求资料快照</summary><p class="pre small">'+esc(JSON.stringify(full.context,null,2))+'</p></details>'+t.refs([...(r.assets||[]),...(r.evidence||[]),...(r.result?[r.result]:[])]);
  }else if(r.kind==='coding'){
    const manual=t.get(r.manual);
    const reviewed=state.data.reviewedValues?.[r.id];
    body='<p class="statusline">'+esc(t.bookName(r.book)+' / '+r.unitLabel+' · 手册 v'+r.manualVersion)+'</p><p><b>'+esc(manual?.name)+'</b> '+esc(reviewed??r.value)+' · '+(reviewed!==undefined?'已复核':'初编')+'</p><p class="pre">'+esc(r.basis)+'</p>'+t.refs([...r.assets,...(r.analysis?[r.analysis]:[])])+
      '<div class="actions section">'+button('查看复核','review','clipboard-check','',id)+button('编码历史','history','history','',id)+'</div>';
  }else if(r.kind==='finding'){
    body='<div class="chips section">'+stamp(r.status,'accent')+stamp(r.sufficiency||'证据程度待评估')+'</div><h3>'+esc(r.question)+'</h3><p class="pre section">'+esc(r.claim)+'</p>'+t.refs(r.evidence)+
      '<p class="pre section">'+esc([r.counter,r.limits].filter(Boolean).join('\n'))+'</p>'+(r.chapter?'<div class="actions">'+link('打开论文章节','#writing/'+r.chapter,'file-text')+'</div>':'');
  }else if(r.kind==='comparison'){
    const keys=[['common','共同特征'],['differences','差异'],['context','语境'],['counter','反例'],['conclusion','结论'],['pending','待验证']];
    body=keys.filter(([k])=>r[k]).map(([k,l])=>'<h3 class="section">'+l+'</h3><p class="pre">'+esc(r[k])+'</p>').join('')+
      (r.observations||[]).map(entry=>'<details class="section"><summary>'+esc(comparisonDimension(entry.dimension)?.title+' · '+t.bookName(entry.book)+' · '+entry.status)+'</summary>'+observationDetail(entry,t)+'</details>').join('')+t.refs(r.assets);
  }else if(r.kind==='resource'){
    body='<p>'+esc([r.status,r.match,r.access,r.note].filter(Boolean).join(' · '))+'</p><a class="button" href="'+htmlUrl(r.url)+'" target="_blank" rel="noopener">打开来源</a>';
  }else body='<p class="pre">'+esc(r.body||JSON.stringify(r,null,2))+'</p>'+t.refs(r.evidence);
  openDialog(r.title||r.unitLabel||names[r.kind],body);
}
async function showHistory(id){
  const r=tools().get(id), rows=await get('/record/'+id+'/history');
  openDialog('版本历史 · '+(r.title||r.name||r.unitLabel),rows.length?rows.map(x=>'<details class="section"><summary>'+esc(formatDate(x.created,true))+(x.data.version?' · v'+x.data.version:'')+'</summary><p class="pre small">'+esc(Object.entries(x.data).map(([k,v])=>k+'  '+(typeof v==='string'?v:JSON.stringify(v))).join('\n'))+'</p>'+(r.kind==='chapter'?button('载入此版为新版本','restore-chapter','rotate-ccw','',id+':'+x.id):'')+'</details>').join(''):empty('暂无旧版本','保存一次编辑后可查看之前的版本。','history'));
}
function projectPicker(){
  openDialog('切换论文项目','<div class="stack">'+state.projects.map(p=>'<div class="card"><h3>'+esc(p.name||p.title)+'</h3><p class="small muted">'+esc(p.title)+'</p>'+button(p.id===state.project?'当前项目':'打开项目','switch-project','folder-open',p.id===state.project?'ghost':'primary',p.id)+'</div>').join('')+'</div>'+button('新建项目','new-project','plus'));
}
function globalList(q){
  const target=dialog.querySelector('#global-matches');
  const t=tools(), terms=q.trim().toLowerCase();
  const pages=nav.flatMap(([,n])=>n).filter(([,cn,en])=>(cn+' '+en).toLowerCase().includes(terms));
  const results=terms?t.rows.filter(r=>['book','asset','literature','finding','chapter','comparison','resource','analysis','output'].includes(r.kind)&&[r.title,r.filename,r.code,r.author,r.isbn,r.note,r.claim,r.category].join(' ').toLowerCase().includes(terms)).slice(0,25):[];
  target.innerHTML=pages.map(([id,title,,ico])=>'<a href="#'+id+'" class="nav-item">'+icon(ico)+esc(title)+'</a>').join('')+results.map(r=>r.kind==='book'||r.kind==='chapter'?'<a class="nav-item" href="#'+(r.kind==='book'?'archive':'writing')+'/'+r.id+'">'+icon('file-text')+esc(t.evidenceLabel(r))+'</a>':button(t.evidenceLabel(r),'evidence','file-text','ghost',r.id)).join('')+(!pages.length&&!results.length?'<p class="muted">没有找到匹配项</p>':'');
  icons();
}
function globalSearch(){
  openDialog('全局搜索','<input id="global-query" type="search" placeholder="搜索研究模块、书名、编号、文献或发现" aria-label="全局搜索词"><div id="global-matches" class="stack section"></div>');
  globalList('');
  dialog.querySelector('#global-query').focus();
}
function chooseFiles(accept,multiple,folder,callback){
  const input=document.createElement('input');
  input.type='file';input.accept=accept;input.multiple=multiple;
  if(folder)input.webkitdirectory=true;
  input.onchange=()=>void callback([...input.files]).catch(e=>toast(e.message));
  input.click();
}
async function uploadFiles(book,files,folder=false){
  if(!files.length) return;
  const api=tools().api;
  const target=state.project;
  let approved=0,duplicates=0,skipped=0;
  const failures=[];
  for(let i=0;i<files.length;i++){
    const file=files[i];
    if(folder&&!/\.(jpe?g|png|webp|tiff?|gif|avif|heic|heif)$/i.test(file.name)){skipped++;continue;}
    toast('正在保存 '+(i+1)+' / '+files.length+' · '+file.name);
    try{
      const data=await request(api+'/upload/'+book+'?name='+encodeURIComponent(file.name),{method:'POST',file});
      if(data.duplicate) duplicates++; else approved++;
    }catch(e){failures.push(file.name+' · '+e.message);}
  }
  if(target===state.project)await reload();
  toast('保存 '+approved+' 项 · 重复 '+duplicates+(skipped?' · 跳过 '+skipped:'')+(failures.length?' · 失败 '+failures.length:''));
  if(failures.length)openDialog('部分文件未保存','<p class="pre">'+esc(failures.join('\n'))+'</p>');
}
function saveBlob(blob,filename){
  const url=URL.createObjectURL(blob), anchor=document.createElement('a');
  anchor.href=url;anchor.download=filename;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function readVisualSelection(){
  try{
    const ids=JSON.parse(saved('figure:'+state.project)||'[]');
    return Array.isArray(ids)?ids.slice(0,8):[];
  }catch{return [];}
}
async function makeVisualFigure(){
  const assets=selectedVisualAssets(state,tools()).filter(Boolean).map(a=>a.id);
  if(assets.length<2||assets.length>8)throw new Error('需要 2–8 本书的对照图片');
  toast('正在读取原图并计算色彩…');
  const project=state.project;
  const result=await post('/visual-compare',{assets});
  if(project!==state.project)return;
  state.visualMeasurements=result.measurements;
  remember('figure:'+project,JSON.stringify(result.measurements));
  await reload({paint:false});
  go('analytics','compare');
  toast('视觉对比图已生成');
}
async function exportFigure(mode,svg,filename){
  if(!svg)throw new Error('请先生成视觉对比图');
  const blob=new Blob([svg],{type:'image/svg+xml;charset=utf-8'});
  if(mode==='svg'){saveBlob(blob,filename+'.svg');return;}
  const url=URL.createObjectURL(blob), image=new Image();image.src=url;
  try{
    await image.decode();
    const canvas=document.createElement('canvas');
    canvas.width=image.naturalWidth*2;canvas.height=image.naturalHeight*2;
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    const file=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!file)throw new Error('PNG 生成失败，请下载 SVG');
    saveBlob(file,filename+'.png');
  }finally{URL.revokeObjectURL(url);}
}
function workspaceTools(){
  openDialog('项目与工具','<div class="tool-project"><div><strong>'+esc(tools().p.name||tools().p.title)+'</strong><p class="small muted">'+esc(tools().p.title)+'</p></div>'+button('切换项目','projects','folders')+'</div>'+
    extraNav.map(([label,items])=>'<details class="section"><summary>'+label+'</summary><div class="actions section">'+items.map(([name,title,,ico])=>link(title,'#'+name,ico)).join('')+'</div></details>').join(''));
}
function manualImageLinks(book,query,expanded){
  const id=encodeURIComponent(book.isbn||book.title);
  const byTitle=encodeURIComponent([book.title,book.isbn,book.publisher].filter(Boolean).join(' '));
  const press=book.publisher==='江苏人民出版社'?[['凤凰出版传媒集团官网','https://www.ppmg.cn/site/jtgl']]:[];
  const domestic=[...press,['出版社书讯','https://www.bing.com/search?q='+encodeURIComponent([book.publisher,book.title,book.isbn,'官网 书讯'].filter(Boolean).join(' '))],
    ['豆瓣 ISBN','https://book.douban.com/isbn/'+id+'/'],['当当','https://search.dangdang.com/?key='+byTitle],['京东','https://search.jd.com/Search?keyword='+byTitle]];
  const anchors=list=>list.map(([name,url])=>'<a class="button" href="'+htmlUrl(url)+'" target="_blank" rel="noopener noreferrer">'+icon('external-link')+esc(name)+'</a>').join('');
  return '<details class="section"'+(expanded?' open':'')+'><summary>按来源继续查找封面、封底与内页</summary><div class="actions section">'+anchors(domestic)+'</div>'+
    query.map(search=>'<div class="manual-query"><span>'+esc(search)+'</span><div class="actions">'+anchors([['百度图片','https://image.baidu.com/search/index?tn=baiduimage&word='+encodeURIComponent(search)],['必应图片','https://www.bing.com/images/search?q='+encodeURIComponent(search)]])+'</div></div>').join('')+'</details>';
}
function imageResultActions(entry,index){
  const source='<a class="button ghost" href="'+htmlUrl(entry.url)+'" target="_blank" rel="noopener noreferrer">'+icon('external-link')+(entry.kind==='试读入口'?'打开试读':'打开来源')+'</a>';
  return source+(entry.saved?button('查看档案图','view','check','',entry.saved):
    entry.importable&&entry.preview?button('加入图书档案','import-image-hit','image-plus','primary',index):button('保存来源','save-image-hit','bookmark','',index));
}
function imageResultMeta(entry){
  return '<div class="chips">'+stamp(entry.kind)+stamp(entry.provider)+(entry.match?stamp(entry.match,entry.importable?'green':'accent'):'')+'</div>'+
    '<p class="small muted">'+esc([entry.edition,entry.access].filter(Boolean).join(' · '))+'</p>'+(entry.note?'<p class="small muted">'+esc(entry.note)+'</p>':'');
}
function showImageResults(){
  const {book:id,result}=state.imageResults;
  const book=tools().get(id);
  const results=result.items;
  const ready=results.filter(item=>item.importable&&item.preview).length;
  const title='线上图像 · '+book.title;
  openDialog(title,'<div class="card-head"><p class="small muted">ISBN '+esc(book.isbn||'待补')+' · '+ready+' 张可入档 · '+results.length+' 条来源</p><p class="small muted">'+esc(formatDate(result.searchedAt,true))+'</p></div>'+
    (result.errors.length?'<details class="section"><summary>部分来源暂不可访问</summary><p class="small pre">'+esc(result.errors.join('\n'))+'</p></details>':'')+
    (results.length?'<div class="image-hits">'+results.map((entry,index)=>{
      const thumb=entry.preview?'<button class="image-hit-visual" data-act="preview-image-hit" data-value="'+index+'" aria-label="预览 '+esc(entry.provider+' '+entry.kind)+'"><img src="'+esc(entry.preview)+'" alt="'+esc(entry.provider+' '+entry.kind)+'" loading="lazy"></button>':
        '<div class="image-hit-visual">'+icon(entry.kind==='试读入口'?'book-open':'image-off')+'</div>';
      return '<article class="card image-hit">'+thumb+'<div class="image-hit-copy">'+imageResultMeta(entry)+'<div class="actions">'+imageResultActions(entry,index)+'</div></div></article>';
    }).join('')+'</div>':empty('本次未查到可预览图像','可按 ISBN 前往出版社、豆瓣或书店继续核对。','image-off'))+
    manualImageLinks(book,result.query,!ready),'wide');
}
function previewImageHit(index){
  const entry=state.imageResults?.result.items[Number(index)];
  if(!entry?.preview)return;
  openDialog('预览 · '+entry.provider+' · '+entry.kind,'<div class="remote-image-preview"><img src="'+esc(entry.preview)+'" alt="'+esc(entry.provider+' '+entry.kind)+'"></div><div class="section">'+imageResultMeta(entry)+'</div><div class="actions">'+
    imageResultActions(entry,index)+button('返回查图结果','back-image-results','chevron-left')+'</div>','wide');
}
async function importImageHit(index){
  const lookup=state.imageResults, item=lookup?.result.items[Number(index)];
  if(!item?.importable)return;
  const project=state.project;
  toast('正在获取公开图片并归档…');
  const result=await post('/book-images/'+lookup.book+'/import',{id:item.id});
  if(project!==state.project)return;
  item.saved=result.asset.id;
  await reload();
  showImageResults();
  toast(result.duplicate?'图像已在档案，来源已登记':'图像及来源已加入图书档案');
}
async function lookupBookImages(id){
  const book=tools().get(id);
  const project=state.project;
  const requestId=Symbol();
  state.imageRequest=requestId;
  openDialog('线上图像 · '+book.title,'<div class="skeleton"></div><p class="section muted" role="status">先查出版社、豆瓣与国内试读来源，再核对 ISBN…</p>','wide');
  dialog.dataset.mode='image-search';
  let result;
  try {result=await post('/book-images/'+id,{consent:true});}
  catch(error){result={items:[],errors:[error.message],query:[book.title+' '+(book.isbn||'')+' 封面',book.title+' 封底 内页'],searchedAt:null};}
  if(requestId!==state.imageRequest||project!==state.project||!dialog.open||dialog.dataset.mode!=='image-search')return;
  state.imageResults={book:id,result};
  showImageResults();
}

let autosaveTimer, queuedWrite=Promise.resolve();
const writeEpoch=new Map();
function writeChapter(formData){
  clearTimeout(autosaveTimer);
  const id=formData.dataset.id, p=state.project, draft=valueOf(formData);
  if(!draft.title.trim())return Promise.resolve();
  const seq=(writeEpoch.get(id)||0)+1;
  writeEpoch.set(id,seq);
  const status=()=>document.querySelector('#writing-form')?.dataset.id===id?document.querySelector('#autosave-status'):null;
  if(status())status().textContent='正在保存…';
  queuedWrite=queuedWrite.catch(()=>{}).then(async()=>{
    const route='/api/projects/'+p+'/record/'+id;
    const current=await request(route);
    if(!Object.keys(draft).some(k=>String(current[k]??'')!==String(draft[k]))) {
      if(status()&&writeEpoch.get(id)===seq)status().textContent='已保存';
      return;
    }
    const row=await request(route,{method:'PUT',json:draft});
    if(state.project===p&&state.data) state.data.records=state.data.records.map(r=>r.id===id?row:r);
    if(status()&&writeEpoch.get(id)===seq)status().textContent='已保存';
  }).catch(error=>{
    if(status())status().textContent='保存失败 · '+error.message;
    toast(error.message);
  });
  return queuedWrite;
}
const actions={
  'cross-open':id=>{
    state.atlasMode='cross';
    state.crossDemo=false;
    if(id)state.crossBooks=[...new Set([...(state.crossBooks||[]),id])];
    go('graph','cases');
  },
  'cross-pair':()=>{
    const pair=['J03','J04'].map(code=>tools().all('book').find(book=>book.code===code)?.id);
    if(pair.some(id=>!id)){toast('本项目未登记《骡子和金子》两版');return;}
    Object.assign(state,{crossBooks:pair,crossFocus:null,crossPart:'封面',crossPage:0});
    render({mainOnly:true});
  },
  'save-plan':id=>planDialog(id),
  'run-plan':async id=>{
    if(state.crossDemo)return;
    const plan=tools().get(id), project=state.project;
    const run=await post('/comparison-plans/'+encodeURIComponent(id)+'/run',{});
    if(project!==state.project)return;
    Object.assign(state,savedPlanState(plan,groupFields),{crossActivePlan:plan.id});
    await reload();
    toast('已用当前数据重跑 · '+run.books.length+' 本，结果已保存');
  },
  'cross-panel':panel=>{state.crossPanel=panel;render({mainOnly:true});},
  'cross-demo':()=>{state.crossDemo=!state.crossDemo;render({mainOnly:true});},
  'cross-network-zoom':value=>{
    const amount=Number(value);
    state.crossNetworkZoom=amount?Math.min(220,Math.max(70,(state.crossNetworkZoom||100)+amount)):100;
    app.querySelector('.cross-network')?.style.setProperty('--cross-graph-zoom',state.crossNetworkZoom+'%');
  },
  'cross-cluster':()=>{state.crossCluster=!state.crossCluster;render({mainOnly:true});},
  'cross-marks':()=>{state.crossMarks=!state.crossMarks;render({mainOnly:true});},
  'cross-page':direction=>{
    const key=state.crossDemo?'crossDemoPage':'crossPage';
    state[key]=Math.max(0,(state[key]||0)+Number(direction));
    render({mainOnly:true});
  },
  'cross-focus':selection=>{
    state[state.crossDemo?'crossDemoFocus':'crossFocus']=JSON.parse(selection);
    render({mainOnly:true});
    app.querySelector('.atlas-details')?.focus();
  },
  'cross-tags':id=>{
    const book=tools().get(id);
    openDialog('案例标签 · '+book.code,form('cross-tags',checks('caseTags',caseTags.map(tag=>[tag,tag]),book.caseTags),id));
  },
  'cross-tagged-plate':()=>{
    if(state.crossDemo)return;
    const t=tools(), input=crossCaseInput(state,t,route()[1]);
    const cases=compareCases(input,input.config).report.filter(({book,assets})=>book.caseTags?.length&&assets.length);
    openDialog('典型案例与反例对照图版','<div class="actions plate-actions">'+button('打印／另存为 PDF','print-plate','printer','primary')+
      '</div><div class="plate-grid">'+cases.flatMap(({book,assets})=>{
        const selected=assets.find(row=>row.id===state.crossAssets?.[book.id])||assets[0];
        const origin=selected.origins?.[0];
        return '<figure><img src="'+esc(t.file(selected.id))+'" alt="'+esc(t.assetName(selected))+'"><figcaption><strong>'+
          esc(t.bookName(book.id))+'</strong><p>'+esc(book.caseTags.join('、')+' · '+t.assetName(selected))+'</p><p>'+
          (origin?.url?'<a href="'+htmlUrl(origin.url)+'">'+esc(origin.provider||'原图来源')+'</a>':'本地档案')+
          '</p></figcaption></figure>';
      }).join('')+'</div>','comparison-plate-dialog');
  },
  'cross-draft':key=>{
    if(state.crossDemo)return;
    const input=crossCaseInput(state,tools(),route()[1]), result=compareCases(input,input.config);
    const feature=result.features.find(row=>row.key===key);
    if(!feature?.count)return;
    const supporters=feature.links.filter(rel=>rel.confirmed.length);
    findingDialog({title:feature.manual.name+' · '+feature.value, status:'研究假设',books:result.samples.map(book=>book.id),
      variables:[feature.manual.id],evidence:supporters.flatMap(link=>link.confirmed).slice(0,100),
      claim:'在所选样本中，'+feature.count+' 本的已复核'+feature.manual.unit+'记录出现「'+feature.value+'」。',
      limits:'本次范围 '+result.samples.length+' 本；对应变量当前有 '+feature.covered+' 本的已登记单元无待复核缺口。适用范围和解释待进一步核验。',
      caseTags:['待验证发现']});
  },
  'cross-export':async mode=>{
    if(state.crossDemo)return;
    const input=crossCaseInput(state,tools(),route()[1]), result=compareCases(input,input.config);
    if(mode==='csv'){
      const safe=value=>'"'+String(value??'').replace(/^[=+\-@]/,"'$&").replaceAll('"','""')+'"';
      saveBlob(new Blob(['\uFEFF'+comparisonCSV(result).map(row=>row.map(safe).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'ScholarSpace-跨案例视觉编码.csv');
    }else if(mode==='pairs')await exportFigure('svg',cooccurrenceSVG(result),'ScholarSpace-视觉语言共现网络');
    else await exportFigure(mode,crossMatrixSVG(result),'ScholarSpace-视觉差异矩阵');
  },
  'atlas-mechanism':name=>{state.atlasMechanism=state.atlasMechanism===name?'':name;render({mainOnly:true});},
  'atlas-mechanism-add':name=>atlasNodeDialog({title:name,layer:layers[5],mechanismKey:name}),
  'atlas-mode':mode=>{
    state.atlasMode=mode;
    if(mode!=='cross')state.crossDemo=false;
    if(mode==='cross'&&route()[1]!=='cases'){go('graph','cases');return;}
    if(route()[1]==='cases'&&mode!=='cross'){go('graph');return;}
    render({mainOnly:true});
    app.querySelector('[data-act="atlas-mode"][aria-pressed="true"]')?.focus();
  },
  'atlas-presentation':()=>{
    state.atlasPresentation=!state.atlasPresentation;
    if(state.atlasPresentation){state.atlasMode='findings';if(route()[1]==='cases'){go('graph');return;}}
    render({mainOnly:true});
  },
  'atlas-cluster':()=>{state.atlasCluster=!state.atlasCluster;render({mainOnly:true});},
  'atlas-pair':()=>{
    const books=tools().all('book');
    const pair=['J03','J04'].map(code=>books.find(book=>book.code===code));
    if(pair.some(book=>!book)){toast('本项目未登记《骡子和金子》两版');return;}
    [state.atlasBook,state.atlasVersion]=pair.map(book=>book.id);
    state.atlasAlignment='';
    render({mainOnly:true});
  },
  'atlas-node':id=>atlasNodeDialog(tools().get(id)),
  'atlas-registry':()=>{
    const t=tools();
    openDialog('图谱节点管理',button('新增节点','atlas-node','plus','primary')+
      table(['节点','层级','状态','操作'],t.all('atlasNode').map(row=>[esc(row.title),esc(row.layer),esc(row.status),button('编辑','atlas-node','square-pen','',row.id)])));
  },
  'atlas-ai-draft':id=>{
    const row=tools().get(id);
    if(row?.kind==='analysis')findingDialog({status:'待人工审核',interpretation:row.output,evidence:[...new Set([id,...(row.assets||[]),...(row.evidence||[])])]});
  },
  'atlas-stat-cell':value=>openDialog('编码证据与其他取值',atlasStatCell(state,tools(),JSON.parse(value))),
  'atlas-zoom':factor=>atlasZoom(app,factor),
  'atlas-fullscreen':()=>{
    if(document.fullscreenElement)return document.exitFullscreen();
    return app.querySelector('.atlas-canvas')?.requestFullscreen();
  },
  'atlas-export':mode=>{
    const chart=app.querySelector('.atlas-middle .atlas-svg');
    if(!chart)throw new Error('请先打开有证据的图谱');
    const clone=chart.cloneNode(true);
    clone.querySelector('.atlas-pan')?.removeAttribute('transform');
    clone.querySelector('rect[width="100%"]')?.setAttribute('fill','#ffffff');
    const svg=new XMLSerializer().serializeToString(clone);
    if(mode==='pdf'){
      openDialog('研究图谱',svg+'<div class="actions plate-actions">'+button('打印／另存为 PDF','print-plate','printer','primary')+'</div>','comparison-plate-dialog');
      return;
    }
    return exportFigure(mode,svg,'ScholarSpace-研究知识图谱');
  },
  'wall-book':(id,trigger)=>{
    const current=app.querySelector('.stage-book');
    const requested=app.querySelector('.stage-spine[data-value="'+CSS.escape(id)+'"]');
    const direction=requested&&current&&requested.offsetLeft<current.offsetLeft?-1:1;
    state.wallBook=id;
    render({mainOnly:true});
    const books=app.querySelector('.catalog-books');
    if(books&&!state.reduced&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      books.animate([{transform:'translateX('+(direction*32)+'px)'},{transform:'translateX(0)'}],{duration:400,easing:'cubic-bezier(.2,.8,.2,1)'});
    }
    const turn=app.querySelectorAll('.catalog-turn')[direction<0?0:1]?.querySelector('button');
    const focus=trigger.closest('.stage-scroller')?app.querySelector('.stage-book'):turn||app.querySelector('.stage-book');
    focus?.focus({preventScroll:true});
  },
  'wall-category':category=>{
    state.category=category;
    render({mainOnly:true});
    app.querySelector('.catalog-tabs [aria-pressed="true"]')?.focus();
  },
  'graph-layout':mode=>{
    state.graphLayout=mode;
    state.graphPage=0;
    render({mainOnly:true});
    document.querySelector('[data-act="graph-layout"][data-value="'+mode+'"]')?.focus();
  },
  'graph-page':direction=>{
    state.graphPage=Math.max(0,(state.graphPage||0)+Number(direction));
    render({mainOnly:true});
    document.querySelector('.graph-pager .button')?.focus();
  },
  'edit-study':value=>{
    const [area,id]=value.split(':');
    const t=tools(), book=t.get(id);
    if(book?.kind!=='book'||!studyAreas.includes(area))return;
    const titles={profile:'出版定位',checklist:'整体设计采集清单',sequence:'正文与跨页序列',physical:'书籍形态与装帧工艺'};
    openDialog(titles[area],form('book-study','<input type="hidden" name="area" value="'+area+'">'+studyEditor(area,book,t),id));
  },
  'refresh-graph':()=>reload(),
  'comparison-plate':()=>{
    const t=tools(), view=selectedVisualAssets(state,t).filter(Boolean);
    const notes=comparisonObservations(state,t).filter(row=>row.dimension===state.compareDimension&&state.compareBooks.includes(row.book));
    const ids=[...new Set([...view.map(asset=>asset.id),...notes.flatMap(row=>row.evidence)])];
    const dimension=comparisonDimension(state.compareDimension);
    openDialog('案例图版 · '+dimension.title,
      '<div class="actions plate-actions">'+button('打印／另存为 PDF','print-plate','printer','primary')+'</div>'+
      '<div class="plate-grid">'+ids.map(id=>{
        const asset=t.get(id), book=t.get(asset?.book);
        if(!book)return '';
        const origin=asset.origins?.[0];
        const source=origin?.url?'<a href="'+htmlUrl(origin.url)+'">'+esc(origin.provider||'原图来源')+'</a>':'本地档案';
        return '<figure><img src="'+t.file(id)+'" alt="'+esc(t.assetName(asset))+'"><figcaption><strong>'+esc(t.bookName(book.id))+'</strong><p>'+esc([book.year,book.isbn,asset.category,asset.page?'p. '+asset.page:'页码待录'].filter(Boolean).join(' · '))+'</p><p>'+source+' · '+esc(asset.filename)+'</p></figcaption></figure>';
      }).join('')+'</div>','comparison-plate-dialog');
  },
  'print-plate':async()=>{
    await Promise.all([...dialog.querySelectorAll('.plate-grid img')].map(img=>img.decode().catch(()=>{})));
    window.print();
  },
  close:()=>closeDialog(), projects:()=>projectPicker(), 'new-project':()=>projectDialog(), 'switch-project':id=>switchProject(id),
  'workspace-tools':()=>workspaceTools(),
  'global-search':()=>globalSearch(),'book-images':id=>lookupBookImages(id),
  'preview-image-hit':index=>previewImageHit(index),'import-image-hit':index=>importImageHit(index),'back-image-results':()=>showImageResults(),
  'save-image-hit':index=>{
    const item=state.imageResults?.result.items[Number(index)];
    if(!item)return;
    resourceDialog({...item,book:state.imageResults.book,note:[item.note,item.image&&'图像预览 '+item.image,item.original&&'原图线索 '+item.original].filter(Boolean).join('\n')},true);
  },
  'new-book':()=>bookDialog(),'edit-book':id=>bookDialog(tools().get(id)),
  'new-book-edition':id=>{
    const {title,author,publisher,category}=tools().get(id);
    bookDialog({title,author,publisher,category},'新增同书版本');
  },
  'pilot-toggle':()=>{state.pilotOnly=!state.pilotOnly;render({mainOnly:true});},
  'layout-toggle':()=>{state.list=!state.list;render({mainOnly:true});},
  'field-log':id=>fieldLog(tools().get(id)),
  'import-books':()=>openDialog('导入书目',form('import-books',field('file','Excel / CSV 文件','',{type:'file',full:true,required:true,extra:'accept=".xlsx,.csv,.tsv"'})+
    '<div class="full">'+link('下载 Excel 空表',tools().api+'/export/template?format=xlsx','download')+'</div><p class="small muted full">使用首个工作表的“书名”列及其他书目字段。通过 ISBN 或样本编号识别重复项。</p>','','导入书目')),
  'image-upload':id=>chooseFiles('image/*,.heic,.tiff',true,false,files=>uploadFiles(id,files)),
  'folder-upload':id=>chooseFiles('',true,true,files=>uploadFiles(id,files,true)),
  'literature-upload':()=>chooseFiles('.pdf,.docx,.txt,.md,.bib',true,false,files=>uploadFiles('literature',files)),
  'edit-literature':id=>{
    const r=tools().get(id);
    openDialog('编辑文献著录',form('literature',[['title','题名'],['author','作者'],['year','年份'],['publication','期刊或出版社'],['doi','DOI'],['tags','分类 / 关键词'],['reference','参考文献著录','area'],['note','研究备注','area']].map(([k,l,type])=>field(k,l,r[k],{type:type||'text',full:type==='area',required:k==='title'})).join(''),id));
  },
  view:id=>viewer(id), 'edit-asset':id=>assetDialog(tools().get(id)),
  'plate-check':id=>plateCheckDialog(tools().get(id)),
  'code-plate':id=>{
    const asset=tools().get(id);
    if(asset?.kind==='asset')codingDialog({book:asset.book,assets:[id],unitLabel:plateLocation(asset)});
  },
  'lab-asset':id=>{const a=tools().get(id);state.labAsset=id;closeDialog();go('lab',a.book);},
  'viewer-step':n=>{
    const t=tools(), list=t.assets(t.get(viewerAsset).book);
    const next=list[list.findIndex(a=>a.id===viewerAsset)+Number(n)*(state.reading?2:1)];if(next)viewer(next.id);
  },
  'viewer-reading':()=>{state.reading=!state.reading;viewer(viewerAsset,false);},
  'viewer-region':()=>{state.selectRegion=!state.selectRegion;viewer(viewerAsset,false);},
  'save-region':id=>{
    if(!region){toast('请先框选需要标注的区域');return;}
    openDialog('保存局部标注',form('annotation',field('note','视觉细节或追问','',{type:'area',full:true,required:true}),id));
  },
  async measure(id){const data=await post('/measurement/'+id,{type:'colors'});await reload();await showEvidence(data.id);},
  async ocr(id){const data=await post('/measurement/'+id,{type:'ocr'});await reload();await showEvidence(data.id);},
  async 'measure-region'(id){
    if(!region){toast('请先开启框选并拖动区域');return;}
    const data=await post('/measurement/'+id,{type:'colors',region});await reload();await showEvidence(data.id);
  },
  'resource-save':i=>{
    const r=state.searchResults?.items[Number(i)];
    if(r)resourceDialog({...r,book:state.searchResultBook},true);
  },
  'resource-manual':id=>resourceDialog({book:id||state.searchBook},true),'resource-edit':id=>resourceDialog(tools().get(id)),
  manual:id=>manualDialog(tools().get(id)),coding:id=>codingDialog({},id),'edit-coding':id=>codingDialog(tools().get(id)),
  review:id=>reviewDialog(tools().get(id)),history:id=>showHistory(id), evidence:id=>showEvidence(id),
  'edit-finding':id=>findingDialog(tools().get(id)),finding:()=>findingDialog(),
  comparison:()=>comparisonDialog(tools().get(state.compareReport)),
  'compare-note':id=>comparisonNote(id),
  'new-comparison':()=>{
    state.compareReport='';
    state.compareBooks=[];
    state.compareType='';
    state.compareAlignment='';
    state.compareDimension='color';
    go('comparison');
  },
  'compare-left':id=>reorder(id,state.compareBooks.indexOf(id)-1),
  'compare-right':id=>reorder(id,state.compareBooks.indexOf(id)+1),
  'compare-group':group=>{
    state.compareBooks=tools().all('book').filter(b=>b.group===group).map(b=>b.id);
    go('comparison',state.compareBooks[0]);
  },
  'compare-add':id=>{
    if(!state.compareBooks.includes(id))state.compareBooks=[...state.compareBooks,id];
    go('comparison');
  },
  visualize:()=>makeVisualFigure(),
  'visualize-matrix':()=>go('analytics',state.compareReport?'matrix:'+state.compareReport:'matrix'),
  'visual-export':mode=>exportFigure(mode,visualSVG(state,tools()),'ScholarSpace-色彩对比'),
  'matrix-export':mode=>exportFigure(mode,comparisonMatrixSVG(state,tools()),'ScholarSpace-视觉表达比较矩阵'),
  'matrix-cell':key=>{
    const [dimension,book]=key.split(':');
    const t=tools(), entry=comparisonObservations(state,t).find(row=>row.dimension===dimension&&row.book===book);
    if(entry)openDialog(comparisonDimension(dimension).title+' · '+t.bookName(book),observationDetail(entry,t));
  },
  'visual-distribution':key=>{state.visualDistribution=key;render({mainOnly:true});},
  chapter:()=>chapterDialog(),
  'chapter-evidence':async id=>{
    const writing=document.querySelector('#writing-form');
    if(writing)await writeChapter(writing);
    const t=tools(), r=t.get(id);
    openDialog('引用已确认的研究材料',form('chapter-evidence',
      '<div class="field full">证据引用'+checks('evidence',availableEvidence(t,true),r.evidence)+'</div>'+
      '<div class="full">'+checkbox('append','在正文末尾插入证据定位',true)+'</div>',id,'更新引用'));
  },
  'restore-chapter':async value=>{
    const [id,version]=value.split(':');
    const old=(await get('/record/'+id+'/history')).find(x=>String(x.id)===version);
    if(old){await put('/record/'+id,old.data);await reload();closeDialog();toast('已保存为当前章节的新版本');}
  },
  output:()=>outputDialog(),'edit-output':id=>outputDialog(tools().get(id)),
  restore:()=>openDialog('恢复项目备份',form('restore',
    '<p class="small muted full">ZIP 中的研究记录、版本历史及原始文件将恢复到新项目。</p>'+
    field('file','ScholarSpace ZIP 备份','',{type:'file',full:true,required:true,extra:'accept=".zip"'})+
    '<div class="full">'+checkbox('confirm','确认导入此项目备份并创建副本')+'</div>','','恢复项目')),
  ai:role=>aiDialog(role),'ai-coding':id=>aiCodingDialog(id),'coding-from-ai':id=>codingFromAI(id),
  'cancel-ai':async id=>{await post('/ai/'+id,{});await reload();toast('已发出取消请求');},
  'test-provider':provider=>openDialog('服务连接测试',form('test-provider',
    '<p class="small muted full">连接测试会向选定服务发送通用测试请求。视觉模型测试发送由系统生成的色块。可能产生服务用量。</p>'+
    '<input type="hidden" name="provider" value="'+esc(provider)+'"><div class="full">'+checkbox('consent','确认发起连接测试')+'</div>','','开始测试'))
};
function reorder(id,target){
  const index=state.compareBooks.indexOf(id);
  if(index<0||target<0||target>=state.compareBooks.length||target===index)return;
  state.compareBooks.splice(index,1);state.compareBooks.splice(target,0,id);render({mainOnly:true});
}
async function saveAndPaint(kind,id,data,next){
  const result=await writeRecord(kind,id,data);
  await reload({paint:!next});closeDialog();
  if(next)next(result);
  toast('已保存 · '+(result.title||result.name||names[kind]));
  return result;
}
const forms={
  'book-study':(f,data,id)=>{
    const area=data.area, values=new FormData(f);
    const nonempty=row=>Object.values(row).some(Boolean);
    const sections={
      profile:()=>Object.fromEntries(profileFields.map(([key])=>[key,data[key]])),
      checklist:()=>collectionParts.map(([part],i)=>({part,status:data['status_'+i],note:data['note_'+i]})).filter(row=>row.status||row.note),
      sequence:()=>Array.from({length:8},(_,i)=>Object.fromEntries(['asset','role','chapter','alignment','reason'].map(key=>[key,data[key+'_'+i]]))).filter(nonempty),
      physical:()=>physicalFields.map(([key])=>({key,value:data['value_'+key],status:data['status_'+key],source:data['source_'+key],evidence:values.getAll('evidence_'+key)}))
        .filter(row=>row.value||row.source||row.evidence.length||row.status!=='待核验')
    };
    return saveAndPaint('book',id,{study:{[area]:sections[area]()}});
  },
  project:async (f,data)=>{await put('',data);await refreshProjects();await reload();toast('论文项目已保存');},
  'new-project':async (f,data)=>{
    const p=await request('/api/projects',{method:'POST',json:data});
    await refreshProjects();await switchProject(p.id);go('thesis');toast('论文项目已创建');
  },
  book:(f,data,id)=>saveAndPaint('book',id,{...data,pilotEnabled:f.elements.pilotEnabled.checked},r=>go('archive',r.id)),
  'field-log':async (f,data,id)=>{
    const logs=(prefix)=>Object.fromEntries(Object.entries(data).filter(([k])=>k.startsWith(prefix)).map(([k,v])=>[k.slice(prefix.length),v]));
    await saveAndPaint('book',id,{pilotLog:logs('pilot_'),fieldLog:logs('field_')});
  },
  'import-books':async f=>{
    const file=f.elements.file.files[0];
    const r=await request(tools().api+'/import?name='+encodeURIComponent(file.name),{method:'POST',file});
    closeDialog();await reload();toast('书目导入完成 · 新增 '+r.added+' 条，跳过 '+r.skipped+' 条重复项');
  },
  asset:(f,data,id)=>saveAndPaint('asset',id,{...data,order:Number(data.order),confirmCatalog:f.elements.confirmCatalog.checked}),
  'plate-check':async (f,data,id)=>{
    const selected=new FormData(f).getAll('plates');
    if(!selected.length)throw new Error('请勾选已经核对的图版');
    const plates=selected.map(key=>({id:key,category:data['category_'+key],page:data['page_'+key],updated:data['updated_'+key]}));
    const result=await put('/plate-check/'+encodeURIComponent(id),{plates});
    closeDialog();await reload();toast('已核对 '+result.checked+' 张，可在待编码清单中查看');
  },
  'comparison-plan':async (f,data,id)=>{
    const {ids,part,phase,dimension,feature,filters}=crossCaseConfig(state);
    const record=await saveAndPaint('comparisonPlan',id,{title:data.title,books:ids,part,phase,dimension,feature,filters,
      axis:state.crossAxis||'book',panel:state.crossPanel||'network'},r=>{state.crossActivePlan=r.id;render({mainOnly:true});});
    return record;
  },
  annotation:async (f,data,id)=>{
    const a=tools().get(id);
    if(!region)throw new Error('选区已失效');
    await put('/record/'+id,{annotations:[...(a.annotations||[]),{...region,note:data.note}]});
    await reload();viewer(id);toast('局部标注已保存');
  },
  literature:(f,data,id)=>saveAndPaint('literature',id,data),
  'library-search':async (f,data)=>{
    state.libraryQuery=data.query;
    state.libraryMatches=await get('/library-search?q='+encodeURIComponent(data.query));
    render({mainOnly:true});
  },
  search:async (f,data)=>{
    const search=new FormData(f);
    const result=await post('/search',{...data,providers:search.getAll('providers'),consent:f.elements.consent.checked});
    state.searchTarget=data.target;
    state.searchResultBook=data.book;
    state.searchResults=result;
    if(result.errors.length&&!result.items.length)toast('服务返回错误，请检查连接状态');
    render({mainOnly:true});
  },
  resource:(f,data,id)=>saveAndPaint('resource',id,data),
  manual:(f,data,id)=>saveAndPaint('manual',id,data),
  coding:(f,data,id)=>saveAndPaint('coding',id,{...data,assets:new FormData(f).getAll('assets')}),
  review:async (f,data,id)=>{await post('/review/'+id,data);await reload();closeDialog();toast('独立复核已保存');},
  'compare-select':(f)=>{
    const ids=new FormData(f).getAll('books');
    if(ids.length<2)throw new Error('请至少选择两本图书');
    state.compareBooks=ids;
    state.compareAlignment='';
    if(state.compareReport||!route()[1])render({mainOnly:true});
    else go('comparison');
  },
  'compare-note':(f,data,book)=>{
    const t=tools(), rows=comparisonObservations(state,t).filter(row=>row.book!==book||row.dimension!==data.dimension);
    const evidence=new FormData(f).getAll('evidence');
    const observation=data.observation.trim(), interpretation=data.interpretation.trim();
    if(data.status==='已观察'&&!observation)throw new Error('请填写观察事实，或选择证据不足');
    if(data.status)rows.push({dimension:data.dimension,book,status:data.status,observation,interpretation,evidence});
    state.compareDrafts[state.compareReport]=rows;
    closeDialog();render({mainOnly:true});
    toast('已更新对照草稿，可保存为比较报告');
  },
  comparison:(f,data,id)=>{
    const fields=new FormData(f), books=fields.getAll('books'), t=tools();
    const observations=comparisonObservations(state,t).filter(row=>books.includes(row.book));
    return saveAndPaint('comparison',id,{...data,books,assets:fields.getAll('assets'),observations},record=>{
      delete state.compareDrafts[state.compareReport];
      state.compareReport=record.id;
      go('comparison',record.id);
    });
  },
  finding:(f,data,id)=>saveAndPaint('finding',id,{...data,...Object.fromEntries(['evidence','counterEvidence','variables','books','caseTags'].map(key=>[key,new FormData(f).getAll(key)]))}),
  'cross-tags':(f,data,id)=>saveAndPaint('book',id,{caseTags:new FormData(f).getAll('caseTags')}),
  'cross-select':f=>{
    state[state.crossDemo?'crossDemoBooks':'crossBooks']=new FormData(f).getAll('books');
    state[state.crossDemo?'crossDemoPage':'crossPage']=0;
    state[state.crossDemo?'crossDemoFocus':'crossFocus']=null;
    render({mainOnly:true});
  },
  'cross-feature':(f,data)=>{
    state[state.crossDemo?'crossDemoFeature':'crossFeature']=data.feature.trim();
    state[state.crossDemo?'crossDemoPage':'crossPage']=0;
    render({mainOnly:true});
  },
  'atlas-node':(f,data,id)=>saveAndPaint('atlasNode',id,{...data,links:new FormData(f).getAll('links'),evidence:new FormData(f).getAll('evidence')},r=>go('graph',r.mergedInto||r.id)),
  'atlas-groups':f=>{state.atlasGroups=new FormData(f).getAll('group');render({mainOnly:true});},
  chapter:(f,data)=>saveAndPaint('chapter','',data,r=>go('writing',r.id)),
  'chapter-save':f=>writeChapter(f),
  'chapter-evidence':async (f,data,id)=>{
    const t=tools(), r=t.get(id), ids=new FormData(f).getAll('evidence');
    const add=ids.filter(key=>!(r.evidence||[]).includes(key));
    const body=(r.body||'')+(f.elements.append.checked&&add.length?'\n\n'+add.map(key=>'[证据 '+key+'] '+t.evidenceLabel(t.get(key))).join('\n'):'');
    await saveAndPaint('chapter',id,{body,evidence:ids});
  },
  output:(f,data,id)=>saveAndPaint('output',id,{...data,evidence:new FormData(f).getAll('evidence')}),
  'ai-coding':async(f,data)=>{
    const assets=new FormData(f).getAll('assets');
    const result=await post('/ai',{role:'methods',prompt:'按提供的当前手册变量、分析单元和原图，给出一个可人工复核的初编候选。只返回一个 JSON 对象，字段 value（字符串，应属于该变量允许的选项，或填写不适用）、basis（字符串，含原图编号、页码、判断依据和不确定性）。不得虚构事实。',
      assets,codingSpec:{book:data.book,manual:data.manual,unitLabel:data.unitLabel,phase:data.phase},consent:f.elements.consent.checked});
    closeDialog();await reload({paint:false});go('agents');toast(result.status==='已完成'?'已载入此前的相同初编结果':'已提交初编任务');
  },
  ai:async (f,data)=>{
    const list=new FormData(f);
    const locators=Object.fromEntries(Object.entries(data).filter(([k,v])=>k.startsWith('locator_')&&v.trim()).map(([k,v])=>[k.slice(8),v]));
    const result=await post('/ai',{role:data.role,prompt:data.prompt,assets:list.getAll('assets'),evidence:list.getAll('evidence'),locators,comparisonDimension:data.comparisonDimension,consent:f.elements.consent.checked});
    closeDialog();await reload({paint:false});go('agents');toast(result.status==='已完成'?'已载入此前的相同任务结果':'已提交真实模型请求');
  },
  settings:async (f,data)=>{
    for(const key of ['apiKey','braveKey','googleKey'])data['clear_'+key]=f.elements['clear_'+key].checked;
    await request('/api/settings',{method:'PUT',json:data});await reload();toast('服务配置已保存');
  },
  'test-provider':async (f,data)=>{
    const report=await request('/api/settings/test',{method:'POST',json:{provider:data.provider,consent:f.elements.consent.checked}});
    closeDialog();toast('连接成功'+(report.model?' · '+report.model:report.count!==undefined?' · 返回 '+report.count+' 条':''));
  },
  restore:async f=>{
    if(!f.elements.confirm.checked)throw new Error('请确认备份恢复');
    const p=await request('/api/restore',{method:'POST',file:f.elements.file.files[0]});
    await refreshProjects();await switchProject(p.id);toast('项目备份已恢复为副本');
  }
};

document.addEventListener('click',event=>{
  const el=event.target.closest('[data-act]');
  if(!el){
    const anchor=event.target.closest('a[href^="#"]');
    if(anchor&&dialog.contains(anchor))closeDialog();
    const writing=document.querySelector('#writing-form');
    if(anchor&&writing)void writeChapter(writing);
    return;
  }
  const action=actions[el.dataset.act];
  if(!action)return;
  event.preventDefault();
  if(el.disabled)return;
  el.disabled=true;
  if(['measure','measure-region','ocr'].includes(el.dataset.act))toast('正在执行本地图像计算…');
  Promise.resolve().then(()=>action(el.dataset.value,el)).catch(e=>toast(e.message)).finally(()=>{el.disabled=false;});
});
document.addEventListener('submit',event=>{
  const f=event.target.closest('form[data-form]');
  if(!f)return;
  event.preventDefault();
  const handler=forms[f.dataset.form];
  if(!handler)return;
  const btn=f.querySelector('button[type=submit]');
  if(btn?.disabled)return;
  const label=btn?.textContent;
  if(btn){btn.disabled=true;btn.textContent='处理中…';}
  Promise.resolve().then(()=>handler(f,valueOf(f),f.dataset.id)).catch(e=>toast(e.message)).finally(()=>{
    if(btn){btn.disabled=false;btn.textContent=label;}
  });
});
document.addEventListener('input',event=>{
  const el=event.target;
  if(el.dataset.filter==='atlasQuery'){
    state.atlasQuery=el.value;
    const end=el.selectionEnd;
    render({mainOnly:true});
    const input=app.querySelector('[data-filter="atlasQuery"]');
    input?.focus();
    input?.setSelectionRange(end,end);
    return;
  }
  if(el.id==='global-query'){globalList(el.value);return;}
  if(el.dataset.filter==='archiveQuery'){
    const start=el.selectionStart;
    state.archiveQuery=el.value;render({mainOnly:true});
    const input=document.querySelector('[data-filter=archiveQuery]');
    input?.focus();
    if(input&&start!==null)input.setSelectionRange(start,start);
  }
  if(el.dataset.zoom==='viewer'){
    state.zoom=Number(el.value);dialog.querySelector('.viewer').style.setProperty('--zoom',state.zoom+'%');
  }
  if(el.dataset.zoom==='comparison'){
    state.compareZoom=Number(el.value);
    const grid=document.querySelector('.compare-grid');
    grid?.style.setProperty('--zoom',state.compareZoom+'%');
    grid?.style.setProperty('--zoom-ratio',state.compareZoom/100);
  }
  if(el.dataset.zoom==='cross'){
    state.crossZoom=Number(el.value);
    app.querySelector('.cross-panes')?.style.setProperty('--zoom',el.value+'%');
  }
  if(el.form?.id==='writing-form'){
    const form=el.form;
    clearTimeout(autosaveTimer);
    document.querySelector('#autosave-status').textContent='待保存…';
    autosaveTimer=setTimeout(()=>writeChapter(form),800);
  }
});
document.addEventListener('change',event=>{
  const el=event.target;
  if(el.dataset.filter&&!['archiveQuery','atlasQuery'].includes(el.dataset.filter)){
    const key=el.dataset.filter;
    state[key]=el.value;
    if(key==='atlasGroup')state.atlasGroups=[];
    if(key==='atlasUnit')state.atlasVariable='';
    if(key==='atlasBook'||key==='atlasVersion')state.atlasAlignment='';
    if(key.startsWith('cross'))state[state.crossDemo?'crossDemoPage':'crossPage']=0;
    if(key==='theme'){remember('theme',state.theme);applyTheme();return;}
    render({mainOnly:true});
    if(['compareDimension','compareType','compareProfile','compareAlignment','graphKind'].includes(key)||key.startsWith('atlas'))document.querySelector('[data-filter="'+key+'"]')?.focus();
  }
  if(el.name==='reduced'){state.reduced=el.checked;remember('reduced',el.checked?'1':'0');applyTheme();}
  if(el.hasAttribute('data-search-book')){
    state.searchBook=el.value;
    state.searchResults=null;
    go('discovery',el.value);
  }
  if(el.dataset.routeSelect){
    if(el.dataset.routeSelect==='graph')state.graphKind='';
    go(el.dataset.routeSelect,el.value);
  }
  if(el.dataset.crossAsset){
    state.crossAssets||={};
    state.crossAssets[el.dataset.crossAsset]=el.value;
    render({mainOnly:true});
  }
  if(el.dataset.compareAsset){
    state.compareAssets[state.compareDimension+':'+el.dataset.compareAsset]=el.value;
    render({mainOnly:true});
    document.querySelector('[data-compare-asset="'+CSS.escape(el.dataset.compareAsset)+'"]')?.focus();
  }
  if(el.hasAttribute('data-ai-coding-book')) aiCodingDialog(el.value,valueOf(el.form));
  if(el.hasAttribute('data-coding-select')){
    const f=el.form, data=valueOf(f);
    if(el.name==='book'){data.assets=[];data.phase='';data.analysis='';}
    else {data.assets=new FormData(f).getAll('assets');data.value='';}
    codingDialog({...data,id:f.dataset.id});
  }
});
let dragged;
document.addEventListener('dragstart',event=>{
  const el=event.target.closest('[data-reorder]');
  if(!el)return;
  dragged=el.dataset.reorder;event.dataTransfer.setData('text/plain',dragged);
});
document.addEventListener('dragover',event=>{
  const el=event.target.closest('[data-drop],[data-reorder]');
  if(!el)return;
  event.preventDefault();
  if(el.dataset.drop)el.classList.add('over');
});
document.addEventListener('dragleave',event=>event.target.closest('[data-drop]')?.classList.remove('over'));
document.addEventListener('drop',event=>{
  const el=event.target.closest('[data-drop],[data-reorder]');
  if(!el)return;
  event.preventDefault();
  if(el.dataset.drop){el.classList.remove('over');void uploadFiles(el.dataset.drop,[...event.dataTransfer.files]).catch(e=>toast(e.message));}
  if(el.dataset.reorder&&dragged)reorder(dragged,state.compareBooks.indexOf(el.dataset.reorder));
  dragged=null;
});
const clamp=v=>Math.max(0,Math.min(1,v));
function coords(event,canvas){
  const box=canvas.getBoundingClientRect();
  return {x:clamp((event.clientX-box.left)/box.width),y:clamp((event.clientY-box.top)/box.height)};
}
dialog.addEventListener('pointerdown',event=>{
  const canvas=event.target.closest('.viewer-canvas.selecting');
  if(!canvas)return;
  canvas.setPointerCapture(event.pointerId);
  dragStart={...coords(event,canvas),canvas};
  event.preventDefault();
});
dialog.addEventListener('pointermove',event=>{
  if(!dragStart)return;
  const end=coords(event,dragStart.canvas);
  region={x:Math.min(dragStart.x,end.x),y:Math.min(dragStart.y,end.y),w:Math.abs(dragStart.x-end.x),h:Math.abs(dragStart.y-end.y)};
  const roi=dialog.querySelector('#roi');
  roi.hidden=false;
  for(const [key,value] of Object.entries(region))roi.style.setProperty('--'+key,value*100+'%');
});
dialog.addEventListener('pointerup',()=>{dragStart=null;if(!region?.w||!region?.h)region=null;});
dialog.addEventListener('pointercancel',()=>{dragStart=null;});
document.addEventListener('keydown',event=>{
  if(!dialog.open&&event.target.closest('.catalog-stage')&&['ArrowLeft','ArrowRight'].includes(event.key)){
    const directions=app.querySelectorAll('.catalog-turn');
    const trigger=directions[event.key==='ArrowLeft'?0:1]?.querySelector('button');
    if(trigger){event.preventDefault();trigger.click();}
  }
  if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){
    event.preventDefault();globalSearch();
  }
  if(dialog.open&&dialog.querySelector('.viewer')&&['ArrowLeft','ArrowRight'].includes(event.key)&&event.target.tagName!=='INPUT'){
    event.preventDefault();actions['viewer-step'](event.key==='ArrowLeft'?-1:1);
  }
});
window.addEventListener('hashchange',()=>{
  state.graphPage=0;
  closeDialog();
  window.scrollTo(0,0);
  void navigate().catch(e=>toast(e.message));
});
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&route()[0]==='graph')void reload().catch(error=>toast(error.message));
});
setInterval(async()=>{
  if(document.hidden||dialog.open||route()[0]!=='graph'||!state.project)return;
  if(document.activeElement?.matches('input,select,textarea,[data-atlas-interactive] a'))return;
  const previous=state.data;
  const key=data=>JSON.stringify([data?.records.map(row=>[row.id,row.updated]),data?.reviewedValues]);
  try{
    await reload({paint:false});
    if(route()[0]==='graph'&&!dialog.open&&key(previous)!==key(state.data))render({mainOnly:true});
  }catch{
    // Manual refresh surfaces server errors.
  }
},15000);
window.addEventListener('pagehide',()=>{
  if(!autosaveTimer)return;
  const f=document.querySelector('#writing-form');
  if(f&&f.elements.title.value.trim())fetch(tools().api+'/record/'+f.dataset.id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(valueOf(f)),keepalive:true}).catch(()=>{});
});
try {await refreshProjects();await reload({paint:false});await navigate();}
catch(error){
  app.innerHTML='<main class="main">'+empty('无法打开 ScholarSpace',error.message,'circle-alert')+'<a class="button" href="/">重新载入</a></main>';
  icons();
}
