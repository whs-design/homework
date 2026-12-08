import {button, checks, esc, field, icon, link, page, stamp, table} from './ui.js';
import {bookAttribute, codingMatrix, expressions, groupFields, layers, mechanisms} from './atlas-data.js';
import {crossControls,crossView} from './cross-case.js';

const route=id=>'#graph/'+encodeURIComponent(id);
const layerColors=['#355c8a','#547486','#426d74','#4f5e88','#a34e44','#765686','#8d586d','#53654f'];
const evidenceColor='#697483';
const modeList=[['explore','全局知识网络','network'],['cross','跨案例比较','columns-2'],['matrix','视觉语言组间统计','grid-3x3'],['sequence','整本书视觉叙事','book-open'],['path','视觉转译机制','workflow'],['findings','论文结论与证据','clipboard-check']];
const kindLayers={book:0,manual:3,coding:3,finding:4,chapter:7};
const labels={book:'图书',asset:'原始图版',resource:'来源',literature:'理论文献',coding:'编码记录',manual:'编码变量',comparison:'比较报告',finding:'研究发现',chapter:'论文章节',atlasNode:'研究节点',project:'论文项目',analysis:'AI 分析'};
const orderedParts=['封面','书脊','封底','环衬','扉页','版权页','目录','章首页','跨页','内页','插图','装订'];
const confirmed=r=>r?.status==='已确认';
const short=(value,n=12)=>[...value].length>n?[...value].slice(0,n-1).join('')+'…':value;

export function knowledgeData(t,state={}){
  const nodes=new Map(), edges=[], pairs=new Set();
  const add=(id,kind,label,layer,record)=>nodes.set(id,{id,kind,label,layer,record});
  const aliases=new Map(t.all('atlasNode').filter(row=>row.mergedInto).map(row=>[row.id,row.mergedInto]));
  const resolve=id=>{
    const seen=new Set();
    while(aliases.has(id)&&!seen.has(id)){seen.add(id);id=aliases.get(id);}
    return id;
  };
  const connect=(left,right,label)=>{
    const from=resolve(left),to=resolve(right);
    const key=JSON.stringify([from,to,label]);
    if(from===to||!nodes.has(from)||!nodes.has(to)||pairs.has(key))return;
    pairs.add(key);edges.push({from,to,label});
  };
  const category=(id,group,value,layer)=>{
    if(!value)return;
    const tag='tag:'+group+':'+value;
    if(!nodes.has(tag))add(tag,'tag',value,layer);
    connect(id,tag,group);
  };
  add(t.p.id,'project',t.p.name||t.p.title,-1);
  for(const row of t.rows){
    if(!labels[row.kind]||row.kind==='atlasNode'&&(row.status==='已归档'||row.mergedInto))continue;
    if(row.kind==='coding'&&state.atlasPresentation&&!Object.hasOwn(state.data?.reviewedValues||{},row.id))continue;
    if((row.kind==='finding'||row.kind==='atlasNode')&&state.atlasPresentation&&!confirmed(row))continue;
    const label=row.kind==='asset'?[row.category,row.page&&'p. '+row.page].filter(Boolean).join(' · '):
      row.kind==='book'?t.bookName(row.id):row.title||row.name||row.unitLabel||labels[row.kind];
    const layer=row.kind==='atlasNode'?layers.indexOf(row.layer):kindLayers[row.kind]??-1;
    add(row.id,row.kind,label,layer,row);
  }
  for(const {record:r} of nodes.values()){
    if(!r)continue;
    if(r.kind==='book'){
      connect(t.p.id,r.id,'样本');
      for(const [key,label] of groupFields)category(r.id,label,bookAttribute(r,key),1);
      const p=r.study?.profile||{};
      for(const [label,value] of [['编辑定位',p.editorial],['叙事任务',p.task],['出版定位',r.position]])category(r.id,label,value,1);
      for(const asset of t.assets(r.id)){
        const part='part:'+r.id+':'+asset.category;
        if(!nodes.has(part))add(part,'part',asset.category,2);
        connect(r.id,part,'设计部位');
        connect(part,asset.id,'归档原图');
      }
      for(const item of r.study?.sequence||[])connect(r.id,item.asset,'正文取样');
      for(const row of r.study?.physical||[])for(const id of row.evidence||[])connect(r.id,id,'装帧核验 · '+({foil:'烫金',deboss:'压凹',uv:'UV',diecut:'模切'}[row.key]||'实物'));
    }else if(r.book)connect(r.book,r.id,r.kind==='asset'?'归档原图':r.kind==='coding'?'视觉编码':'档案记录');
    if(r.manual)connect(r.id,r.manual,'采用变量');
    if(r.chapter)connect(r.id,r.chapter,'论文定位');
    for(const id of r.books||[])connect(r.id,id,'适用样本');
    for(const id of r.variables||[])connect(r.id,id,'相关变量');
    for(const id of r.counterEvidence||[])connect(r.id,id,'反例证据');
    for(const id of r.links||[])connect(r.id,id,'人工关联');
    const refs=[...(r.assets||[]),...(r.evidence||[]),...(r.observations||[]).flatMap(row=>row.evidence||[])];
    for(const id of refs)connect(r.id,id,'引用证据');
  }
  return {nodes,edges,resolve};
}

function openNode(node,t){
  const id=node.id;
  if(node.kind==='project')return link('打开论文项目','#thesis');
  if(node.kind==='book')return link('打开图书档案','#archive/'+id);
  if(node.kind==='asset')return button('预览原图','view','image','',id);
  if(node.kind==='comparison')return link('打开比较报告','#comparison/'+id);
  if(node.kind==='chapter')return link('打开论文章节','#writing/'+id);
  if(node.kind==='manual')return button('查看变量','manual','list-checks','',id);
  if(node.kind==='atlasNode')return button('编辑节点','atlas-node','square-pen','',id);
  if(node.kind==='finding')return button('编辑研究发现','edit-finding','square-pen','',id);
  return t.get(id)?button('查看记录','evidence','paperclip','',id):'';
}

function adjacent(graph,key){
  return graph.edges.filter(edge=>edge.from===key||edge.to===key).map(edge=>({...edge,node:graph.nodes.get(edge.from===key?edge.to:edge.from)}));
}

function proof(graph,id,t){
  const r=t.get(id);
  if(!r)return '';
  const children=[...(r.assets||[]),...(r.evidence||[]),...(r.counterEvidence||[])];
  const books=[...(r.books||[]),...(r.book?[r.book]:[])];
  const details=[['页码',r.page],['变量与手册版本',r.kind==='coding'&&[t.get(r.manual)?.name,'v'+r.manualVersion,r.unitLabel].filter(Boolean).join(' · ')],
    ['研究问题',r.question],['编码依据',r.basis],['论点',r.claim],['共性',r.common],['差异',r.difference],
    ['机制解释',r.interpretation],['形象表达关联与依据',r.partyEvidence],['其他解释',r.alternative],['反例',r.counter],
    ['适用边界',r.limits||r.conditions],['策略',r.strategy],['论文章节',r.chapter&&t.get(r.chapter)?.title],['段落定位',r.paragraph],['说明',r.description]];
  return '<div class="atlas-proof">'+(r.kind==='asset'?'<button data-act="view" data-value="'+esc(id)+'" aria-label="预览原图"><img src="'+t.file(id,'?thumb')+'" alt="'+esc(t.assetName(r))+'"></button>':'')+
    details.filter(([,value])=>value).map(([name,value])=>'<p><strong>'+name+'</strong> '+esc(value)+'</p>').join('')+
    (books.length?'<p>'+[...new Set(books)].map(book=>'<a href="#archive/'+esc(book)+'">'+esc(t.bookName(book))+'</a>').join(' · ')+'</p>':'')+
    ((r.caseTags||[]).length?'<p>'+r.caseTags.map(tag=>stamp(tag)).join(' ')+'</p>':'')+
    (r.kind==='finding'?'<h4>支持证据</h4>'+t.refs(r.evidence||[])+'<h4>反例证据</h4>'+t.refs(r.counterEvidence||[]):t.refs([...new Set(children)]))+'</div>';
}

function forcePoints(nodes,edges,focus,cluster){
  const points=nodes.map((node,index)=>{
    const theta=index*2.399963;
    const radius=120+((index*37)%125);
    return {node,x:400+Math.cos(theta)*radius,y:247+Math.sin(theta)*radius*.65,fixed:node.id===focus};
  });
  const map=new Map(points.map(p=>[p.node.id,p]));
  const root=map.get(focus);
  if(root){root.x=400;root.y=247;}
  for(let round=0;round<60;round++){
    for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){
      const a=points[i],b=points[j],dx=a.x-b.x,dy=a.y-b.y,d=Math.max(8,Math.hypot(dx,dy));
      const force=1900/d/d;
      if(!a.fixed){a.x+=dx/d*force;a.y+=dy/d*force;}
      if(!b.fixed){b.x-=dx/d*force;b.y-=dy/d*force;}
    }
    for(const edge of edges){
      const a=map.get(edge.from),b=map.get(edge.to);
      if(!a||!b)continue;
      const dx=b.x-a.x,dy=b.y-a.y,d=Math.max(1,Math.hypot(dx,dy)),force=(d-160)*.017;
      if(!a.fixed){a.x+=dx/d*force;a.y+=dy/d*force;}
      if(!b.fixed){b.x-=dx/d*force;b.y-=dy/d*force;}
    }
    for(const p of points){
      if(p.fixed)continue;
      const cx=cluster?130+Math.max(0,p.node.layer)*74:400;
      p.x=Math.max(73,Math.min(727,p.x+(cx-p.x)*.008));
      p.y=Math.max(55,Math.min(429,p.y+(247-p.y)*.008));
    }
  }
  return map;
}

function nodeShape(node,x,y){
  const color=layerColors[node.layer]||evidenceColor;
  if(node.layer===4||node.layer===7)return '<rect x="'+(x-10)+'" y="'+(y-10)+'" width="20" height="20" rx="4" fill="'+color+'"/>';
  if(node.layer===5||node.layer===6)return '<path d="M'+x+' '+(y-13)+' l13 13 -13 13 -13 -13Z" fill="'+color+'"/>';
  return '<circle cx="'+x+'" cy="'+y+'" r="'+(node.layer===0?11:8)+'" fill="'+color+'"/>';
}

function graphSVG(points,edges,title,width=800,height=500){
  const visible=edges.filter(e=>points.has(e.from)&&points.has(e.to));
  return '<svg class="atlas-svg" xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'" aria-label="'+esc(title)+'">'+
    '<rect width="100%" height="100%" fill="#fffdf9"/><g class="atlas-pan">'+visible.map(e=>{
      const a=points.get(e.from),b=points.get(e.to);
      return '<path data-from="'+esc(e.from)+'" data-to="'+esc(e.to)+'" d="M'+a.x+' '+a.y+' C'+((a.x+b.x)/2)+' '+a.y+' '+((a.x+b.x)/2)+' '+b.y+' '+b.x+' '+b.y+'" fill="none" stroke="#8fa4b5" stroke-opacity=".65" stroke-width="1.35"><title>'+esc(e.label)+'</title></path>';
    }).join('')+[...points.values()].map(({node,x,y})=>'<a class="atlas-vertex" href="'+esc(route(node.id))+'" data-node="'+esc(node.id)+'" data-x="'+x+'" data-y="'+y+'" aria-label="'+esc(node.label)+'"><title>'+esc(node.label)+'</title>'+
      '<circle cx="'+x+'" cy="'+y+'" r="20" fill="transparent"/>'+nodeShape(node,x,y)+'<text x="'+x+'" y="'+(y+26)+'" text-anchor="middle" font-size="13" font-family="PingFang SC, Microsoft YaHei, sans-serif" stroke="#fffdf9" stroke-width="4" paint-order="stroke" fill="#283845">'+esc(short(node.label,15))+'</text></a>').join('')+'</g></svg>';
}

function graphControls(){
  return '<div class="actions atlas-canvas-tools">'+button('放大','atlas-zoom','zoom-in','','1.2')+button('缩小','atlas-zoom','zoom-out','','0.833333')+
    button('复位','atlas-zoom','scan','','reset')+button('全屏','atlas-fullscreen','maximize')+'</div>';
}

function explore(s,t,graph,current){
  const root=current.kind==='project';
  const related=adjacent(graph,current.id);
  let next=root?[...graph.nodes.values()].filter(n=>n.layer===0):related.map(e=>e.node);
  if(s.graphKind)next=next.filter(n=>String(n.layer)===s.graphKind);
  next=[...new Map(next.map(n=>[n.id,n])).values()];
  const last=Math.max(0,Math.ceil(next.length/18)-1), i=Math.min(s.graphPage||0,last);
  const selected=[current,...next.slice(i*18,i*18+18)];
  const visibleEdges=graph.edges.filter(e=>selected.some(n=>n.id===e.from)&&selected.some(n=>n.id===e.to));
  return '<section class="card atlas-canvas">'+graphControls()+
    '<div class="atlas-visual" data-atlas-interactive>'+graphSVG(forcePoints(selected,visibleEdges,current.id,s.atlasCluster),visibleEdges,'研究关系探索图')+'</div>'+
    '<div class="card-head"><p class="small muted">点击节点展开关系。拖动空白处平移，拖动节点重新排布。</p>'+(!root?link('收起到样本总览','#graph'):'')+
    (last?'<div class="actions graph-pager">'+(i?button('上一页','graph-page','','','-1'):'')+stamp((i+1)+' / '+(last+1))+(i<last?button('下一页','graph-page','','','1'):'')+'</div>':'')+'</div></section>';
}

export function atlasMatrixInput(s,t){
  const unit=s.atlasUnit||'整书级', group=s.atlasGroup||'category';
  const manuals=t.all('manual').filter(row=>row.unit===unit);
  const variables=manuals.filter(row=>!s.atlasVariable||row.id===s.atlasVariable);
  const filters=Object.fromEntries(groupFields.map(([key])=>[key,s['atlasFilter_'+key]||'']));
  const groups=s.atlasGroups||[];
  return {manuals,unit,group,filters,variables,groups};
}

function matrixPage(s,t){
  const {unit,group,variables,groups:chosen,filters}=atlasMatrixInput(s,t);
  const groups=codingMatrix({books:t.all('book'),records:t.rows,reviewed:s.data.reviewedValues||{}},group,variables,chosen,filters);
  const q=new URLSearchParams({unit,group});
  if(s.atlasVariable)q.set('variable',s.atlasVariable);
  for(const value of chosen)q.append('groupValue',value);
  for(const [key,value] of Object.entries(filters))if(value)q.set('filter:'+key,value);
  const list=groups.flatMap(group=>group.series.flatMap(series=>[...series.values.keys()].map(value=>[series.variable.id,value])));
  const values=[...new Map(list.map(row=>[JSON.stringify(row),row])).values()];
  const reviewed=groups.some(g=>g.series.some(row=>row.valid));
  const rows=values.map(([id,value])=>[esc(t.get(id)?.name||id),esc(value),...groups.map(g=>{
    const row=g.series.find(item=>item.variable.id===id), units=row?.values.get(value)||[];
    if(!row?.valid)return '<span class="muted">暂无</span>';
    const record=units[0]?.records[0];
    const share=units.length/row.valid;
    return '<div class="atlas-cell" style="--share:'+share*100+'%">'+(record?button(units.length+'/'+row.valid+' · '+(share*100).toFixed(1)+'%','atlas-stat-cell','','ghost',JSON.stringify({group:g.label,id,value})):
      '0/'+row.valid+' · 0%')+'</div>';
  })]);
  const coverage=groups.flatMap(g=>g.series.map(row=>[esc(g.label),esc(row.variable.name),String(g.books.length),String(row.denominator),String(row.valid),String(row.denominator-row.valid-row.inapplicable),String(row.inapplicable)]));
  const base=t.api+'/export/atlas-matrix?'+q;
  const signals=values.flatMap(([id,value])=>{
    const observed=groups.map(g=>({group:g.label,row:g.series.find(item=>item.variable.id===id)})).filter(x=>x.row?.valid);
    if(observed.length<2)return [];
    const measures=observed.map(x=>({label:x.group,n:x.row.values.get(value)?.length||0,d:x.row.valid}));
    const present=measures.filter(x=>x.n>0).length;
    if(!present)return [];
    return ['<li>'+esc((present===measures.length?'本次各组均观察到':'本次组间有差异')+' · '+t.get(id)?.name+' / '+value+' · '+measures.map(x=>x.label+' '+x.n+'/'+x.d).join('；'))+'</li>'];
  });
  const cooccur=groups.flatMap(g=>{
    const units=new Map();
    for(const row of g.series)for(const item of row.items){
      const current=units.get(item.key)||[];
      current.push(...item.codes.map(code=>({id:row.variable.id,label:row.variable.name+'＝'+code})));
      units.set(item.key,current);
    }
    const pairs=new Map();
    const commonUnits=[...units.values()].filter(tokens=>new Set(tokens.map(token=>token.id)).size>=2);
    for(const tokens of commonUnits)for(let i=0;i<tokens.length;i++)for(let j=i+1;j<tokens.length;j++){
      if(tokens[i].id===tokens[j].id)continue;
      const pair=[tokens[i].label,tokens[j].label].sort().join(' × ');
      pairs.set(pair,(pairs.get(pair)||0)+1);
    }
    return [...pairs].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([label,count])=>[g.label,label,count+'/'+commonUnits.length]);
  });
  return '<section class="card atlas-canvas"><div class="card-head"><h2>视觉语言组间比较</h2><div class="actions">'+link('CSV',base,'download')+link('Excel',base+'&format=xlsx','download')+'</div></div>'+
    '<p class="small muted">仅纳入当前手册版本、通过独立复核的正式编码。分母为该组该变量的有效'+esc(unit)+'记录。同一分析单元去重，冲突与不适用单列。</p>'+
    (reviewed?table(['变量','编码值',...groups.map(g=>g.label+' · '+g.books.length+' 本')],rows):
      '<div class="statusline">当前筛选下没有可比较的已复核正式编码。</div>')+
    (reviewed?'<details><summary>比例条形图</summary><div class="atlas-visual">'+matrixSVG(groups,values,t)+'</div></details>':'')+
    (coverage.length?'<details open><summary>分母、缺失和不适用</summary>'+table(['组别','变量','图书数','已登记单元或图书总数','有效分母','缺失或待处理','不适用'],coverage)+'</details>':'')+
    (signals.length?'<details open><summary>可供核验的组间观察</summary><ul class="atlas-signals">'+signals.join('')+'</ul></details>':'')+
    (cooccur.length?'<details><summary>共同编码单元中的变量组合</summary>'+table(['组别','编码组合','共现数 / 至少两个变量有效的单元'],cooccur.map(row=>row.map(esc)))+'</details>':'')+
    '</section>';
}

function matrixSVG(groups,values,t){
  const lines=values.flatMap(([id,value])=>groups.flatMap(g=>{
    const row=g.series.find(item=>item.variable.id===id);
    return row?.valid?[[g.label,t.get(id)?.name||id,value,row.values.get(value)?.length||0,row.valid]]:[];
  }));
  const shown=lines.slice(0,60);
  const height=110+shown.length*27, width=800;
  return '<svg xmlns="http://www.w3.org/2000/svg" class="atlas-svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'" aria-label="正式复核编码比例图"><rect width="100%" height="100%" fill="#ffffff"/>'+
    '<g font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="13" fill="#283845"><text x="25" y="35" font-size="22">视觉语言组间比较</text><text x="25" y="61">已复核正式编码 · 每组每变量按有效单元计'+(lines.length>shown.length?' · 图中前 60 条，完整数据见 CSV':'')+'</text>'+
    shown.map(([group,variable,value,n,d],i)=>{
      const y=85+i*27, length=n/d*250;
      return '<text x="25" y="'+y+'">'+esc(short([group,variable,value].join(' · '),32))+'</text><rect x="410" y="'+(y-10)+'" width="250" height="9" rx="3" fill="#e7eef3"/><rect x="410" y="'+(y-10)+'" width="'+length+'" height="9" rx="3" fill="#395e7c"/><text x="674" y="'+y+'">'+n+'/'+d+' · '+(n/d*100).toFixed(1)+'%</text>';
    }).join('')+'</g></svg>';
}

export function atlasStatCell(s,t,selection){
  const {unit,group,variables,groups,filters}=atlasMatrixInput(s,t);
  const groupStats=codingMatrix({books:t.all('book'),records:t.rows,reviewed:s.data.reviewedValues||{}},group,variables,groups,filters).find(g=>g.label===selection.group);
  const row=groupStats?.series.find(x=>x.variable.id===selection.id);
  if(!row)return '';
  const matching=row.values.get(selection.value)||[];
  const same=new Set(matching.map(x=>x.key));
  const listing=items=>items.length?items.map(item=>'<div class="section"><strong>'+esc(t.bookName(item.book))+'</strong> · '+esc(item.unit)+' · '+esc(item.codes.join('、'))+t.refs(item.records)+'</div>').join(''):'<p class="muted">暂无。</p>';
  return '<p class="statusline">'+esc(selection.group+' · '+selection.value+' · '+matching.length+' / '+row.valid+' '+unit+'有效单元')+'</p><h3 class="section">支持观察的记录</h3>'+listing(matching)+
    '<h3 class="section">同组其他已复核取值</h3>'+listing(row.items.filter(item=>!same.has(item.key)))+
    (row.missing.length?'<h3 class="section">待复核或冲突</h3>'+t.refs(row.missing.flatMap(item=>item.entries.map(r=>r.id))):'');
}

function sequence(s,t){
  const books=t.all('book');
  const a=t.get(s.atlasBook)||books.find(b=>b.code==='J03')||books[0];
  const b=t.get(s.atlasVersion);
  const chosen=[a,b].filter((book,i,list)=>book?.kind==='book'&&list.indexOf(book)===i);
  const columns=chosen.map(book=>{
    const assets=t.assets(book.id);
    const sequenced=(book.study?.sequence||[]).map(item=>({...item,image:t.get(item.asset)})).filter(item=>item.image);
    const slots=orderedParts.map(type=>{
      const matched=assets.filter(asset=>asset.category===type);
      const explicit=sequenced.filter(item=>item.image.category===type);
      if(['章首页','跨页','内页'].includes(type)){
        if(explicit.length)return {type,rows:explicit};
        return {type,rows:matched.slice().sort((x,y)=>Number.parseInt(x.page)-Number.parseInt(y.page)).map(image=>({image}))};
      }
      return {type,rows:matched.map(image=>({image}))};
    });
    const front=slots.slice(0,7), remainder=slots.slice(7);
    const runs=sequenced.length?[...front,{type:'正文取样序列',rows:sequenced},...remainder.filter(slot=>!['章首页','跨页','内页'].includes(slot.type)||
      !sequenced.some(item=>item.image.category===slot.type))]:slots;
    const alignment=s.atlasAlignment;
    return '<article class="atlas-sequence-book"><header><h3>'+esc(t.bookName(book.id))+'</h3><p class="small muted">'+esc([book.year,book.publisher,book.isbn].filter(Boolean).join(' · '))+'</p></header>'+
      (sequenced.length?'':'<p class="statusline">暂无人工确认的正文序列。已收录材料按部位列出。</p>')+
      '<div class="atlas-timeline">'+runs.map(({type,rows})=>{
        const shown=alignment?rows.filter(row=>row.alignment===alignment):rows;
        if(alignment&&type!=='正文取样序列'&&!shown.length)return '';
        return '<section class="atlas-step"><h4>'+esc(type)+'</h4>'+(shown.length?'<div class="atlas-page-strip">'+shown.map(({image,chapter,alignment,reason,role})=>
          '<figure><button data-act="view" data-value="'+esc(image.id)+'"><img loading="lazy" src="'+t.file(image.id,'?thumb')+'" alt="'+esc(t.assetName(image))+'"></button><figcaption>'+esc([image.category,image.page?'p. '+image.page:'页码待录',chapter,role,alignment].filter(Boolean).join(' · '))+
          (reason?'<p>'+esc(reason)+'</p>':'')+'</figcaption></figure>').join('')+'</div>':'<p class="small muted">缺少本部位的原图或已对齐页面。</p>')+'</section>';
      }).join('')+'</div></article>';
  });
  const alignments=[...new Set(chosen.flatMap(book=>(book.study?.sequence||[]).map(row=>row.alignment).filter(Boolean)))];
  const options=books.map(book=>[book.id,t.bookName(book.id)]);
  return '<section class="card atlas-canvas"><div class="card-head"><h2>阅读序列</h2>'+button('对照《骡子和金子》两版','atlas-pair','columns-2')+'</div><div class="atlas-sequence-tools">'+
    field('book','研究样本',a?.id,{list:options,extra:'data-filter="atlasBook"'})+
    field('version','并列对照',b?.id,{list:[['','单本'],...options.filter(([id])=>id!==a?.id)],extra:'data-filter="atlasVersion"'})+
    (alignments.length?field('alignment','相同章节或情节',s.atlasAlignment,{list:[['','全部'],...alignments],extra:'data-filter="atlasAlignment"'}):'')+
    '</div><p class="small muted">以书中定位和已排序的正文取样为依据。序列只涵盖已采集材料。</p><div class="atlas-sequence-grid">'+columns.join('')+'</div></section>';
}

function chainView(s,t,graph,current,findingsMode){
  const choice=findingsMode?'':s.atlasMechanism;
  const fieldNodes=[...graph.nodes.values()].filter(node=>(findingsMode?node.kind==='finding':node.layer>=4)&&
    (!s.atlasStatus||node.record?.status===s.atlasStatus)&&(!choice||node.record?.mechanismKey===choice||node.layer===5&&node.label===choice));
  const focus=fieldNodes.find(node=>node.id===current.id)||fieldNodes.find(node=>node.kind==='finding')||fieldNodes[0];
  const grouped=layers.map((name,layer)=>({name,layer,nodes:[]}));
  const evidence=[];
  if(focus){
    const seen=new Set([focus.id]), queue=[{node:focus,depth:0}];
    while(queue.length&&seen.size<=140){
      const {node,depth}=queue.shift();
      if(node.layer>=0)grouped[node.layer].nodes.push(node);
      else if(node.kind!=='project')evidence.push(node);
      if(depth>=3||node.kind==='book'&&node.id!==focus.id)continue;
      for(const edge of adjacent(graph,node.id)){
        if(seen.has(edge.node.id)||edge.node.kind==='project')continue;
        seen.add(edge.node.id);
        queue.push({node:edge.node,depth:depth+1});
      }
    }
  }
  const displayed=grouped.filter(item=>item.nodes.length);
  const positions=new Map();
  const width=Math.max(760,displayed.length*155+60);
  displayed.forEach((stage,index)=>stage.nodes.slice(0,5).forEach((node,j,list)=>positions.set(node.id,{node,x:(index+.5)*width/displayed.length,y:80+(j+1)*350/(list.length+1)})));
  const mechanismDescriptions={
    '符号表征':'色彩、文字和符号怎样参与主题识别与意义表达。',
    '历史见证':'史料图像、出处和图注怎样进入书籍的阅读结构。',
    '叙事组织':'人物、事件、章节和图文编排怎样形成阅读次序。',
    '情感表达':'景别、构图、媒介及阅读节奏提供了怎样的情感线索。'
  };
  const logic=['出版属性与历史内容','编辑选择与设计转译','视觉语言组合','视觉叙事方式','视觉表达机制','政党形象表达','主题出版设计策略'];
  const proposed='<div class="atlas-frame"><div class="mechanism-stages">'+logic.map(label=>'<span>'+esc(label)+'</span>').join('')+'</div>'+
    '<div class="actions section" aria-label="候选机制">'+mechanisms.map(name=>button(name,'atlas-mechanism','',choice===name?'primary':'ghost',name)).join('')+'</div>'+
    (choice?'<p>'+esc(mechanismDescriptions[choice])+'</p>'+(!s.atlasPresentation?button('为此方向登记证据路径','atlas-mechanism-add','plus','',choice):''):'')+
    '<p class="small muted">候选形象维度 '+expressions.join('、')+'。归入机制需要真实材料与人工审核。</p></div>';
  const findingList=findingsMode&&fieldNodes.length?'<div class="atlas-finding-list">'+fieldNodes.map(node=>'<article class="card"><div class="card-head"><h3>'+esc(node.label)+'</h3>'+stamp(node.record.status)+'</div>'+
    '<p class="small muted">'+esc(node.record.question||'研究问题待填写')+'</p><p>'+esc(short(node.record.claim||'',95))+'</p><div class="actions section">'+link('打开证据链',route(node.id))+
    (!s.atlasPresentation?openNode(node,t):'')+'</div></article>').join('')+'</div>':'';
  return '<section class="card atlas-canvas"><div class="card-head"><h2>'+(findingsMode?'发现的证据链':'分层解释路径')+'</h2><div class="actions">'+(s.atlasPresentation?'':button('新增发现','finding','plus')+button('新增节点','atlas-node','git-branch'))+'</div></div>'+
    (!findingsMode?proposed:'')+findingList+
    (fieldNodes.length?field('focus','定位研究发现或解释节点',focus.id,{list:fieldNodes.map(node=>[node.id,node.label]),extra:'data-route-select="graph"'}):'')+
    (focus?'<p class="small muted">连接线表示已记录的关系，统一线宽。点选节点回看相关材料。</p>'+
      '<div class="atlas-track-head">'+displayed.map(row=>'<span>'+esc(row.name)+'</span>').join('')+'</div>'+
      '<div class="atlas-visual">'+graphSVG(positions,graph.edges,'证据关系路径',width,500)+'</div>'+
      '<div class="atlas-chain-list">'+displayed.map(row=>'<details><summary>'+esc(row.name)+' · '+row.nodes.length+'</summary><div class="actions">'+row.nodes.map(node=>link(node.label,route(node.id))).join('')+'</div></details>').join('')+'</div>'+
      (evidence.length?'<h3 class="section">原图与理论依据</h3>'+t.refs(evidence.map(node=>node.id)):'')+
      proof(graph,focus.id,t)+(findingsMode&&confirmed(focus.record)&&focus.kind==='finding'?'<div class="actions section">'+link('导出论文分析段落',t.api+'/export/report?id='+encodeURIComponent(focus.id),'download')+'</div>':''):
      '<div class="statusline">'+(s.atlasPresentation?'暂无已确认的研究发现或解释节点。':'尚未登记研究发现或关联机制。可先建立研究假设，再关联原始案例与理论依据。')+'</div>')+
    '</section>';
}

function controls(s,t,mode,key){
  const books=t.all('book');
  const matrix=atlasMatrixInput(s,t);
  const options=key=>[...new Set(books.map(book=>bookAttribute(book,key)||'未著录'))].sort((a,b)=>String(a).localeCompare(String(b),'zh-CN'));
  const filterControl=(name,label,value,list)=>field(name,label,value,{list,extra:'data-filter="'+name+'"'});
  return '<aside class="atlas-sidebar card"><h2>分析模式</h2><nav aria-label="图谱分析模式">'+modeList.map(([key,label,ico])=>
    '<button type="button" aria-pressed="'+(key===mode)+'" data-act="atlas-mode" data-value="'+key+'">'+icon(ico)+esc(label)+'</button>').join('')+'</nav>'+
    (mode==='cross'?crossControls(s,t,key):'')+'<div class="atlas-filters">'+(mode==='explore'?filterControl('graphKind','展开层级',s.graphKind,[['','全部层级'],...layers.map((label,i)=>[String(i),label])])+
      button(s.atlasCluster?'按层聚类 · 开':'按层聚类','atlas-cluster','layers'):'')+
    (mode==='matrix'?filterControl('atlasGroup','分组依据',matrix.group,groupFields)+
      filterControl('atlasUnit','分析单位',matrix.unit,['整书级','封面级','页面级','跨页级','图像级'])+
      filterControl('atlasVariable','编码变量',s.atlasVariable,[['','当前单位的所有变量'],...matrix.manuals.map(row=>[row.id,row.name])])+
      '<form data-form="atlas-groups"><details open><summary>选择对照组</summary>'+checks('group',options(matrix.group).map(label=>[label,label]),matrix.groups)+'</details><button class="button" type="submit">应用组别</button></form>'+
      '<details><summary>组合筛选</summary>'+groupFields.map(([key,label])=>filterControl('atlasFilter_'+key,label,matrix.filters[key],[['','不限'],...options(key).filter(value=>value!=='未著录')])).join('')+'</details>':'')+
    ((mode==='findings'||mode==='path')?filterControl('atlasStatus','研究状态',s.atlasStatus,[['','全部状态'],'研究假设','待补充证据','待人工审核','已确认','已否定']):'')+
    '</div></aside>';
}

export function knowledgeView(s,t,key){
  const mode=key==='cases'?'cross':s.atlasMode||'explore';
  const cross=mode==='cross'?crossView(s,t,key):null;
  const graph=knowledgeData(t,s);
  const current=graph.nodes.get(graph.resolve(key))||graph.nodes.get(t.p.id);
  const query=(s.atlasQuery||'').trim().toLowerCase();
  const choices=[...graph.nodes.values()].filter(node=>node.id===current.id||[node.label,node.record?.filename].join(' ').toLowerCase().includes(query)).slice(0,400);
  const related=adjacent(graph,current.id);
  const content=cross?cross.content:mode==='matrix'?matrixPage(s,t):mode==='sequence'?sequence(s,t):
    mode==='path'||mode==='findings'?chainView(s,t,graph,current,mode==='findings'):explore(s,t,graph,current);
  const side=cross?cross.side:mode==='matrix' ? '<h2>统计口径</h2><p>比例按当前分析单位及变量计算。未著录属性单列，多选变量的比例可相加超过 100%。</p><p>“未观察到”限于有有效编码的单元。组间观察须结合反例与编码一致性复核。</p>'
    : '<h2>'+esc(current.label)+'</h2>'+stamp(layers[current.layer]||labels[current.kind]||'证据')+(current.record?.status?stamp(current.record.status):'')+
      '<div class="actions section">'+openNode(current,t)+'</div>'+proof(graph,current.id,t)+
      (related.length?'<h3 class="section">直接关系 · '+related.length+'</h3><ul>'+related.map(edge=>'<li><span>'+esc(edge.label)+'</span><a href="'+esc(route(edge.node.id))+'">'+esc(edge.node.label)+'</a></li>').join('')+'</ul>':'');
  const output=t.api+'/export/';
  const exportActions=cross&&!cross.demo&&cross.result.samples.length?button('矩阵 CSV','cross-export','download','','csv')+
    button('矩阵 SVG','cross-export','download','','svg')+button('矩阵 PNG','cross-export','image-down','','png')+
    (content.includes('cross-network')?button('关系图 SVG','atlas-export','download','','svg')+button('关系图 PNG','atlas-export','image-down','','png'):''):
    !cross&&mode!=='sequence'&&content.includes('class="atlas-svg"')?button('SVG','atlas-export','download','','svg')+button('PNG','atlas-export','image-down','','png')+button('PDF','atlas-export','printer','','pdf'):'';
  const actual=t.all('book'), total=actual.length, collected=new Set(t.all('asset').map(a=>a.book));
  const coding=t.all('coding'), reviewed=s.data.reviewedValues||{}, coded=new Set(coding.filter(row=>Object.hasOwn(reviewed,row.id)&&row.phase==='正式编码').map(row=>row.book));
  const progress=[['已有图版',collected.size+' / '+total+' 本'],['归档原图',t.all('asset').length+' 张'],
    ['已有正式复核编码',coded.size+' / '+total+' 本'],['待审核发现',t.all('finding').filter(r=>r.status==='待人工审核').length+' 条'],['已确认发现',t.all('finding').filter(confirmed).length+' 条']];
  const globe=link('球形特征图谱','/globe.html?project='+encodeURIComponent(t.p.id)+(cross?.demo?'&source=demo':''),'globe')+
    link('真实封面比较','/cover-study.html','book-open');
  return '<div class="atlas-workbench">'+page('Research Atlas','视觉知识图谱与研究发现','从设计证据、复核编码到研究解释。',globe+(cross?.demo?'':button(s.atlasPresentation?'切回研究模式':'成果展示','atlas-presentation','presentation')+
    (s.atlasPresentation?'':button('节点管理','atlas-registry','layers')+button('AI 辅助发现','ai','sparkles','','theory'))+button('重新读取数据','refresh-graph','refresh-cw')))+
    (!s.atlasPresentation&&!cross?.demo?'<div class="atlas-progress">'+progress.map(([label,value])=>'<div><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>').join('')+'</div>':'')+
    (!s.atlasPresentation&&!cross?'<div class="atlas-overview">'+layers.map((label,i)=>{
      const n=[...graph.nodes.values()].filter(node=>node.layer===i).length;
      return '<div style="--level:'+layerColors[i]+'"><span>'+esc(label)+'</span><strong>'+n+'</strong></div>';
    }).join('')+'</div>':'')+
    '<div class="atlas-layout">'+controls(s,t,mode,key)+'<div class="atlas-middle">'+
    ((mode==='explore'||mode==='path'||mode==='findings')?'<div class="atlas-search card">'+field('query','搜索图谱节点',s.atlasQuery||'',{placeholder:'输入书名、变量或档案名称',extra:'data-filter="atlasQuery"'})+
      field('node','定位节点',current.id,{list:choices.map(node=>[node.id,node.label]),extra:'data-route-select="graph"'})+'</div>':'')+
    content+(cross?.demo?'':'<details class="card atlas-outputs"><summary>论文与研究数据导出</summary><div class="actions section">'+
    exportActions+link('样本分类 Excel',output+'atlas-samples?format=xlsx','download')+link('样本分类 CSV',output+'atlas-samples')+
    link('已复核编码 Excel',output+'coding?format=xlsx','download')+link('已复核编码 CSV',output+'coding')+
    link('已确认发现与策略 Excel',output+'atlas-findings?format=xlsx','download')+link('已确认发现与策略 CSV',output+'atlas-findings')+link('项目证据与版本备份',output+'backup','archive')+'</div></details>')+
    '</div><aside class="card atlas-details" tabindex="-1">'+side+'</aside></div></div>';
}
