import {button,checks,esc,field,formatDate,htmlUrl,link,stamp,table,types} from './ui.js';
import {bookAttribute,groupBy,groupFields} from './atlas-data.js';
import {caseDimensions,caseTags,casesForFeature,codeDimension,cooccurrences,compareCases,crossCaseConfig} from './cross-case-data.js';
import {demoCaseData,demoImage} from './cross-case-demo.js';

const ink={common:'#257467',unique:'#315f8f',pending:'#946116',counter:'#a34e44'};
const short=(s,n)=>[...s].length>n?[...s].slice(0,n-1).join('')+'…':s;
const order=(result)=>result.map(row=>row.book.code).join('、');
const dataValue=value=>esc(JSON.stringify(value));

export function crossCaseInput(s,t,key){
  if(s.crossDemo){
    const defaults=s.crossDemoBooks??demoCaseData.books.map(book=>book.id);
    const config=crossCaseConfig({...s,crossBooks:defaults,crossPart:s.crossDemoPart??'跨页',crossPhase:'正式编码',
      crossDimension:s.crossDemoDimension||'',crossFeature:s.crossDemoFeature||'',...Object.fromEntries(groupFields.map(([id])=>['crossFilter_'+id,'']))});
    return {...demoCaseData,config,demo:true};
  }
  const fallback=t.get(key)?.kind==='book'?[key]:[];
  return {books:t.all('book'),records:t.rows,reviewed:s.data?.reviewedValues||{},config:crossCaseConfig({...s,crossBooks:s.crossBooks??fallback})};
}

export function crossControls(s,t,key){
  const {books,config,demo}=crossCaseInput(s,t,key);
  return '<div class="atlas-filters cross-controls">'+
    '<form data-form="cross-select"><details open><summary>选择图书 · '+config.ids.length+' 本</summary>'+checks('books',books.map(b=>[b.id,[b.code,b.title].filter(Boolean).join(' · ')]),config.ids)+'</details>'+
    '<button type="submit" class="button primary">载入样本</button></form>'+
    (demo?'':button('打开《骡子和金子》两版','cross-pair','columns-2'))+
    field('part','同类图版',config.part,{list:[['','不限部位'],...types],extra:'data-filter="'+(demo?'crossDemoPart':'crossPart')+'"'})+
    field('dim','研究维度',config.dimension,{list:[['','全部维度'],...caseDimensions.map(([id,label])=>[id,label])],extra:'data-filter="'+(demo?'crossDemoDimension':'crossDimension')+'"'})+
    (demo?'':field('phase','编码阶段',config.phase,{list:['正式编码','预编码'],extra:'data-filter="crossPhase"'})+
      '<details><summary>出版属性筛选</summary>'+groupFields.map(([id,label])=>{
        const options=[...new Set(books.map(b=>String(bookAttribute(b,id))).filter(Boolean))];
        return field(id,label,config.filters[id],{list:[['','不限'],...options],extra:'data-filter="crossFilter_'+id+'"'});
      }).join('')+'</details>')+
    '<form data-form="cross-feature">'+field('feature','查找视觉取值',config.feature,{placeholder:'如 红灰对比'})+'<button type="submit" class="button">筛选取值</button></form>'+
    button(demo?'退出模拟演示':'模拟演示','cross-demo','flask-conical',demo?'primary':'')+'</div>';
}

const imageURL=(t,asset,demo,thumb=true)=>demo?demoImage(asset):t.file(asset.id,thumb?'?thumb':'');
function picture(asset,t,demo,annotations=false){
  if(!asset)return '<div class="cross-image-missing">暂无该部位的原图</div>';
  const image='<img src="'+esc(imageURL(t,asset,demo))+'" alt="'+esc(t.assetName(asset))+'" loading="lazy">';
  const marks=annotations?(asset.annotations||[]).filter(mark=>[mark.x,mark.y,mark.w,mark.h].every(Number.isFinite))
    .map(mark=>'<i class="cross-roi" title="'+esc(mark.note)+'" style="left:'+mark.x*100+'%;top:'+mark.y*100+'%;width:'+mark.w*100+'%;height:'+mark.h*100+'%"></i>').join(''):'';
  return demo?'<div class="cross-photo">'+image+'</div>':'<button class="cross-photo" data-act="view" data-value="'+esc(asset.id)+'" aria-label="'+esc('放大 '+t.assetName(asset))+'">'+image+marks+'</button>';
}

function photoPanels(result,s,t,demo){
  return '<div class="card cross-card"><div class="card-head"><h2>同类原图对照</h2><div class="actions">'+
    '<label class="field cross-zoom-label">同步缩放<input type="range" min="70" max="240" value="'+(s.crossZoom||100)+'" data-zoom="cross"></label>'+
    (!demo?button(s.crossMarks?'隐藏原图标注':'显示原图标注','cross-marks','scan-line'):'')+'</div></div>'+
    '<div class="cross-scroll"><div class="cross-panes" style="--zoom:'+(s.crossZoom||100)+'%">'+result.report.map(({book,assets})=>{
      const current=assets.find(a=>a.id===s.crossAssets?.[book.id])||assets[0];
      const profile=['theme','audience','genre'].map(id=>bookAttribute(book,id)).filter(Boolean);
      return '<article class="cross-book"><h3>'+esc([book.code,book.title].filter(Boolean).join(' · '))+'</h3><p class="small muted">'+esc([book.publisher,book.year,book.isbn].filter(Boolean).join(' · '))+'</p>'+
        '<p class="small">'+esc([...profile,book.position].filter(Boolean).join(' · ')||'出版定位待登记')+'</p>'+
        '<div class="cross-tags">'+(book.caseTags||[]).map(tag=>stamp(tag,tag==='反例'?'accent':'')).join('')+'</div>'+
        '<div class="cross-view">'+picture(current,t,demo,s.crossMarks)+'</div>'+
        (current?field('asset','本书对照图',current.id,{list:assets.map(a=>[a.id,t.assetName(a)]),extra:'data-cross-asset="'+esc(book.id)+'"'}):'')+
        (!demo?'<div class="actions section">'+link('查看档案','#archive/'+book.id)+button('案例标签','cross-tags','tags','',book.id)+'</div>':'')+'</article>';
    }).join('')+'</div></div></div>';
}

function network(result,s,demo){
  const dual=result.samples.length===2;
  const clustered=[...result.samples].sort((a,b)=>s.crossCluster?(a.category||'').localeCompare(b.category||'','zh-CN'):0);
  const M=14,at=Math.min(s.crossPage||0,Math.max(0,Math.ceil(result.features.length/M)-1));
  const features=result.features.slice(at*M,at*M+M);
  const height=Math.max(285,84+Math.max(features.length,dual?4:clustered.length)*29),width=850;
  const xy=new Map(clustered.map((book,i)=>[book.id,{x:dual&&i===1?728:122,y:dual?height/2:55+i*29}]));
  const focus=s.crossFocus?.type==='feature'?s.crossFocus.key:'';
  const focusFeature=result.features.find(node=>node.key===focus);
  const active=new Set(focusFeature?.links.map(row=>row.book)||[]);
  const colored=feature=>feature.status==='已观察共性'?ink.common:feature.status==='本次仅一例'?ink.unique:ink.pending;
  const focusAttr=key=>' data-act="cross-focus" data-value="'+dataValue(key)+'"';
  const {features:all}=result;
  return '<section class="card cross-card"><div class="card-head"><div><h2>视觉语言关联网络</h2><p class="small muted">'+
    (dual?'共同取值居中，其他取值靠近其记录所属样本。':'样本与视觉取值并列，同一取值连接采用该语言的样本。')+'</p></div>'+
    '<div class="actions">'+(dual?'':button(s.crossCluster?'取消按类别聚类':'按类别聚类','cross-cluster','layers'))+
    (all.length?button('缩小网络','cross-network-zoom','zoom-out','ghost','-20')+button('放大网络','cross-network-zoom','zoom-in','ghost','20')+
      button('复位','cross-network-zoom','rotate-ccw','ghost','0'):'')+'</div></div>'+
    (!all.length?'<div class="statusline">所选范围暂无该维度的编码。已采集图版仍可对照。</div>':
      '<div class="cross-scroll"><svg class="atlas-svg cross-network" style="--cross-graph-zoom:'+(s.crossNetworkZoom||100)+'%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'" width="'+width+'" height="'+height+'" aria-label="跨案例视觉网络">'+
      '<rect width="100%" height="100%" fill="#fff"/><g font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="13" fill="#263b49">'+
      features.map((feature,i)=>{
        const y=53+i*29;
        const only=feature.links.length===1;
        const x=dual?(only?(feature.links[0].book===clustered[0].id?305:545):425):623;
        const color=colored(feature),payload={type:'feature',key:feature.key};
        const alpha=focus&&focus!==feature.key?.toString()?'.35':'1';
        return '<g opacity="'+alpha+'">'+feature.links.map(rel=>{
          const b=xy.get(rel.book),d='M'+b.x+' '+b.y+' C'+((x+b.x)/2)+' '+b.y+' '+((x+b.x)/2)+' '+y+' '+x+' '+y;
          const stroke=clustered.find(row=>row.id===rel.book)?.caseTags?.includes('反例')?ink.counter:rel.confirmed.length?color:ink.pending;
          return '<a href="#graph"'+focusAttr({type:'edge',key:feature.key,book:rel.book})+' aria-label="'+esc('查看关系证据 '+feature.value+' · '+rel.book)+'"><title>'+esc(rel.confirmed.length?'已复核编码':'待复核编码')+'</title>'+
            '<path d="'+d+'" fill="none" stroke="transparent" stroke-width="12"/><path d="'+d+'" fill="none" stroke="'+stroke+'" stroke-width="'+(focus===feature.key?3:1.5)+'" '+(rel.confirmed.length?'':'stroke-dasharray="5 4"')+'/></a>';
        }).join('')+
        '<a href="#graph"'+focusAttr(payload)+' aria-label="'+esc(feature.manual.name+' · '+feature.value)+'"><title>'+esc(feature.manual.name+' · '+feature.value+' · '+feature.status)+'</title>'+
        (feature.count>=2?'<circle cx="'+x+'" cy="'+y+'" r="7" fill="'+color+'"/>':feature.count?'<rect x="'+(x-6)+'" y="'+(y-6)+'" width="12" height="12" rx="2" fill="'+color+'"/>':
          '<path d="M'+x+' '+(y-8)+'l8 8 -8 8 -8 -8Z" fill="#fff" stroke="'+color+'" stroke-width="2"/>')+
        '<text x="'+(dual?x:x+15)+'" y="'+(dual?y-9:y+4)+'" text-anchor="'+(dual?'middle':'start')+'" stroke="#fff" stroke-width="4" paint-order="stroke">'+esc(short(feature.value,dual?15:17))+'</text></a></g>';
      }).join('')+
      clustered.map(book=>{
        const {x,y}=xy.get(book.id), counter=(book.caseTags||[]).includes('反例');
        return '<a href="#graph"'+focusAttr({type:'book',book:book.id})+' aria-label="'+esc(book.code+' '+book.title)+'"><title>'+esc(book.title+' · '+(book.category||''))+'</title>'+
          '<rect x="'+(x-43)+'" y="'+(y-12)+'" rx="9" width="86" height="24" fill="'+(counter?ink.counter:active.has(book.id)?ink.common:ink.unique)+'"/>'+
          '<text x="'+x+'" y="'+(y+4)+'" text-anchor="middle" fill="#fff">'+esc(book.code||short(book.title,5))+'</text></a>';
      }).join('')+'</g></svg></div>')+
      '<div class="cross-legend"><span style="--legend:'+ink.common+'">● 多书已观察</span><span style="--legend:'+ink.unique+'">■ 单书已观察</span><span style="--legend:'+ink.pending+'">◇ 待验证／待比较，待复核连线为虚线</span><span style="--legend:'+ink.counter+'">■ 研究者标注的反例</span></div>'+
      (all.length>M?'<div class="actions">'+(at?button('上一批节点','cross-page','','','-1'):'')+stamp((at+1)+' / '+Math.ceil(all.length/M))+(at<Math.ceil(all.length/M)-1?button('下一批节点','cross-page','','','1'):'')+'</div>':'')+'</section>';
}

function absence(cell,feature){
  if(!cell)return '未编码';
  const ref=cell.values.get(feature.value);
  if(ref?.length)return ref.length+'/'+cell.valid+' · 已观察';
  if(cell.drafts.some(row=>(cell.variable.valueType==='多选'?String(row.value??'').split(/[,，\n]/):[String(row.value??'')]).some(value=>value.trim()===feature.value)))return '待复核';
  if(cell.valid>0&&cell.valid===cell.denominator-cell.inapplicable)return '已复核单元中未出现';
  return cell.valid?'有效记录不足':cell.status;
}

function groupCases(result,s){
  if(s.crossAxis!=='category')return result.report.map(g=>({label:g.book.code||g.book.title,rows:[g]}));
  return [...groupBy(result.report,g=>g.book.category||'未著录')].map(([label,rows])=>({label,rows}));
}

function conflate(groups,states){
  if(states.length===1)return states[0];
  if(states.every(state=>state===states[0]))return states[0];
  const reviewed=states.filter(state=>state.startsWith('已有复核')||state.includes(' · 已观察')).length;
  return reviewed?reviewed+'/'+groups.length+' 本有该项已复核记录':'各样本状态不同';
}

function matrix(result,s,t,demo){
  const groups=groupCases(result,s);
  const label=(g)=>g.label+' · '+g.rows.length+' 本';
  const cellButton=(text,data,heat=0)=>'<div class="cross-matrix-cell" style="--heat:'+heat+'">'+button(text,'cross-focus','','ghost',JSON.stringify(data))+'</div>';
  const headers=['编码维度／取值',...groups.map(label)];
  const rows=[];
  for(const [id,name] of caseDimensions){
    if(s.crossDimension&&id!==s.crossDimension)continue;
    if(['theme','audience','genre'].includes(id)){
      rows.push([esc(name),...groups.map(g=>cellButton([...new Set(g.rows.map(r=>bookAttribute(r.book,id)||'未著录'))].join('、'),
        {type:'property',dimension:id,ids:g.rows.map(r=>r.book.id)}))]);
      continue;
    }
    const variables=result.manuals.filter(manual=>codeDimension(manual)===id);
    if(!variables.length){
      if(id==='other')continue;
      rows.push([esc(name),...groups.map(g=>cellButton(g.rows.some(r=>r.assets.length)?'未编码':'未采集',{type:'cell',dimension:id,ids:g.rows.map(r=>r.book.id)}))]);
      continue;
    }
    for(const manual of variables){
      const features=result.features.filter(f=>f.manual.id===manual.id);
      const title=name+' · '+manual.name+'（'+manual.unit+'）';
      if(!features.length)rows.push([esc(title),...groups.map(g=>cellButton(conflate(g.rows,g.rows.map(r=>r.series.find(item=>item.variable.id===manual.id).status)),
        {type:'cell',manual:manual.id,ids:g.rows.map(r=>r.book.id)}))]);
      for(const feature of features){
        rows.push([esc(title+' / '+feature.value),...groups.map(g=>{
          const cells=g.rows.map(r=>r.series.find(row=>row.variable.id===manual.id));
          const count=cells.reduce((n,row)=>n+(row.values.get(feature.value)?.length||0),0), valid=cells.reduce((n,row)=>n+row.valid,0);
          const text=count?count+'/'+valid+' · '+(100*count/valid).toFixed(1)+'%':conflate(g.rows,cells.map(row=>absence(row,feature)));
          const contents={type:'cell',manual:manual.id,feature:feature.key,ids:g.rows.map(r=>r.book.id)};
          return cellButton(text,contents,valid?count/valid:0);
        })]);
      }
    }
  }
  return '<section class="card cross-card"><div class="card-head"><h2>视觉差异矩阵</h2>'+field('axis','比较横轴',s.crossAxis||'book',{list:[['book','图书'],['category','图书类别']],extra:'data-filter="'+(demo?'crossDemoAxis':'crossAxis')+'"'})+'</div>'+
    '<p class="small muted">'+result.samples.length+' 本 · '+esc(result.phase)+'。比例为同一变量与分析单位的出现数／有效复核单元数。点单元格查看照片、页码及判断依据。</p>'+
    table(headers,rows)+'</section>';
}

function combinations(result,demo){
  const pairs=cooccurrences(result);
  return '<section class="card cross-card"><div class="card-head"><h2>视觉语言共现</h2>'+
    (pairs.length&&!demo?button('共现网络 SVG','cross-export','download','','pairs'):'')+'</div>'+
    '<p class="small muted">共现按同一分析单位和原图组统计。比例分母为两个变量均有有效复核值的单元数。</p>'+
    (pairs.length?table(['视觉语言 A','视觉语言 B','共现 / 有效单元','分析单位','证据'],pairs.slice(0,40).map(pair=>[
      esc(pair.left),esc(pair.right),pair.count+' / '+pair.denominator+' · '+pair.books.size+' 本',esc(pair.unit),
      button('查看共现证据','cross-focus','','ghost',JSON.stringify({type:'pairs',ids:[...pair.books],records:[...pair.records]}))
    ])):'<p class="muted">等待同一分析单元的多项复核编码。</p>')+'</section>';
}

function signals(result,t,demo){
  const shared=result.features.filter(f=>f.status==='已观察共性');
  const differences=result.features.filter(f=>f.status==='本次仅一例');
  const pending=result.features.filter(f=>['待验证','待比较'].includes(f.status));
  const tags=result.report.filter(g=>g.book.caseTags?.length);
  const items=(array)=>array.length?'<ul>'+array.slice(0,10).map(f=>'<li>'+button(f.manual.name+' · '+f.value+' · '+f.count+' 本已观察','cross-focus','','ghost',JSON.stringify({type:'feature',key:f.key}))+(!demo&&f.count>=1?button('拟为待验证发现','cross-draft','notebook-pen','ghost',f.key):'')+'</li>').join('')+'</ul>':'<p class="muted">当前证据条件下暂无记录。</p>';
  return '<section class="card cross-card"><h2>候选研究观察</h2><p class="small muted">同一取值在多本书被记录，只表示所选单元中的共同观察。单书特征须另外核对其他样本的采集和编码覆盖。</p>'+
    '<details open><summary>已观察共性 · '+shared.length+'</summary>'+items(shared)+'</details>'+
    '<details open><summary>有覆盖依据的差异 · '+differences.length+'</summary>'+items(differences)+'</details>'+
    '<details><summary>待比较或待验证 · '+pending.length+'</summary>'+items(pending)+'</details>'+
    (tags.length?'<details open><summary>研究者标注的典型、差异与反例</summary>'+(!demo&&tags.some(g=>g.assets.length)?button('打开案例与反例图版','cross-tagged-plate','layout-panel-top'):'')+table(['样本','案例标签','证据'],tags.map(g=>[esc(t.bookName(g.book.id)),esc(g.book.caseTags.join('、')),
      demo?'模拟图版':t.refs(g.assets.slice(0,4).map(asset=>asset.id))]))+'</details>':'')+'</section>';
}

function demoTools(t,input){
  const get=id=>input.records.find(row=>row.id===id);
  return {...t,get,bookName:id=>get(id)?.code+' · '+get(id)?.title,assetName:asset=>[asset.category,asset.page].join(' · '),refs:()=>''};
}

export function crossEvidence(s,t,result,demo){
  const focus=demo?s.crossDemoFocus:s.crossFocus;
  if(!focus)return '<h2>比较证据</h2><p class="muted">点选视觉节点、连线或矩阵单元格，可回看对应的编码及图版。</p>';
  const feature=result.features.find(item=>item.key===(focus.feature||focus.key));
  const matching=feature?casesForFeature(result,feature):result.report;
  const ids=focus.book?[focus.book]:focus.ids;
  const selected=matching.filter(row=>!ids||ids.includes(row.book.id));
  if(!selected.length)return '<h2>比较证据</h2><p class="muted">当前筛选范围内无此证据。</p>';
  return '<h2>'+esc(feature?feature.manual.name+' · '+feature.value:focus.type==='property'?'出版属性与图版':'样本与编码证据')+'</h2>'+
    (feature?'<p class="small muted">'+esc(feature.status)+' · '+feature.count+' 本观察到 · '+feature.covered+' 本该变量的已登记单元无复核缺口</p>':'')+
    selected.map(({book,assets,series,cell,presence})=>{
      const links=[...(presence?.confirmed||[]),...(presence?.pending||[])];
      const rows=focus.type==='pairs'?focus.records.map(t.get).filter(row=>row?.book===book.id):
        feature?(links.length?[...new Set(links)].map(t.get).filter(Boolean):focus.type==='cell'?cell.entries:[]):
        series.filter(row=>(!focus.manual||row.variable.id===focus.manual)&&(!focus.dimension||codeDimension(row.variable)===focus.dimension)).flatMap(row=>row.entries);
      const linked=[...new Set(rows.flatMap(row=>row.assets||[]))].map(t.get).filter(Boolean);
      const images=linked.length?linked:assets;
      return '<section class="cross-proof"><h3>'+esc(t.bookName(book.id))+'</h3>'+
        (feature?stamp(absence(cell,feature)):focus.type==='property'?stamp(bookAttribute(book,focus.dimension)||'未著录'):'')+
        (rows.length?rows.map(row=>{
          const raw=result.report.find(item=>item.book.id===book.id)?.series.find(item=>item.variable.id===row.manual);
          const packet=raw?.items.find(item=>item.records.includes(row.id));
          const value=packet?.codes.join('、')||row.value;
          return '<details><summary>'+esc([row.unitLabel,value,packet?'已复核':'待复核'].join(' · '))+'</summary>'+
            '<p>'+esc(row.basis)+'</p>'+(demo?'':t.refs([row.id]))+'</details>';
        }).join(''):'<p class="small muted">该取值范围内暂无对应编码。</p>')+
        (images.length?'<details open><summary>原始图版与页码 · '+images.length+' 张</summary>'+images.map(asset=>{
          const source=asset.origins?.find(origin=>origin.url);
          return '<figure>'+picture(asset,t,demo,s.crossMarks)+'<figcaption>'+esc(t.assetName(asset))+
            (source?' · <a href="'+htmlUrl(source.url)+'" target="_blank" rel="noopener noreferrer">'+esc(source.provider||'来源')+'</a>':
              !demo&&asset.source?' · '+esc(asset.source):'')+'</figcaption></figure>';
        }).join('')+'</details>':'<p class="small muted">未采集相应图版。</p>')+
        (!demo?'<div class="actions">'+link('查看档案','#archive/'+book.id)+'</div>':'')+'</section>';
    }).join('');
}

function comparisonPlans(s,t,result){
  const active=t.get(s.crossActivePlan);
  const plans=t.all('comparisonPlan').slice().reverse();
  const runs=t.all('comparisonRun').slice().reverse();
  const href=(kind,id)=>t.api+'/export/'+kind+'?id='+encodeURIComponent(id);
  return '<section class="card cross-card"><div class="card-head"><h2>比较方案</h2>'+
    (result.samples.length>=2?'<div class="actions">'+button('保存新方案','save-plan','bookmark','primary')+
      (active?button('更新 '+active.title,'save-plan','square-pen','',active.id):'')+'</div>':'')+'</div>'+
    '<p class="small muted">保存选书与筛选条件。每次重跑按当前复核数据计算，并另存一份结果快照。</p>'+
    (plans.length?table(['方案','比较范围','操作'],plans.map(plan=>[esc(plan.title),
      esc(plan.books.map(t.bookName).join(' / ')+' · '+(plan.part||'全部部位')+' · '+plan.phase),
      '<div class="actions">'+button('重跑 '+plan.title,'run-plan','rotate-ccw','',plan.id)+link('导出方案 JSON',href('comparison-plan',plan.id))+'</div>'])):'')+
    (runs.length?'<details open><summary>结果快照 · '+runs.length+' 次</summary>'+table(['运行时间','方案与样本','导出'],runs.map(run=>[
      esc(formatDate(run.created,true)),esc(run.title+' · '+run.books.length+' 本 · '+run.manuals.length+' 个变量'),
      '<div class="actions">'+link('结果 CSV',href('comparison-run',run.id)+'&format=csv')+link('结果 JSON',href('comparison-run',run.id))+'</div>'
    ]))+'</details>':'')+'</section>';
}

export function crossView(s,t,key){
  const input=crossCaseInput(s,t,key), result=compareCases(input,input.config);
  const tools=input.demo?demoTools(t,input):t;
  const displayState=input.demo?{...s,crossFocus:s.crossDemoFocus,crossDimension:s.crossDemoDimension,crossAxis:s.crossDemoAxis,crossPage:s.crossDemoPage}:s;
  const display=displayState.crossPanel||'network';
  const scope='<section class="card cross-card"><div class="card-head"><div><h2>跨案例比较</h2>'+
    '<p class="small muted">'+(result.samples.length?esc(order(result.report))+' · '+result.samples.length+' 本':'从左栏选择图书后载入对照')+'</p></div>'+
    '<div class="actions">'+button('关系网络','cross-panel','network',display==='network'?'primary':'ghost','network')+
    button('视觉差异矩阵','cross-panel','grid-3x3',display==='matrix'?'primary':'ghost','matrix')+'</div></div>'+
    (input.demo?'<div class="statusline">模拟演示 · 图书、图版与编码均为独立示例，不写入研究档案。</div>':'')+
    (result.samples.length===1?'<p class="small muted">单样本证据已展开。加入第二本后可检查共性与差异。</p>':'')+'</section>';
  const content=scope+(input.demo?'':comparisonPlans(s,t,result))+(result.samples.length?
    (display==='matrix'?matrix(result,displayState,tools,input.demo):network(result,displayState,input.demo))+
    photoPanels(result,displayState,tools,input.demo)+signals(result,tools,input.demo)+combinations(result,input.demo):'');
  return {content,side:crossEvidence(s,tools,result,input.demo),result,demo:input.demo};
}

export function crossMatrixSVG(result){
  const books=result.report;
  if(!books.length)return '';
  const rows=result.features.slice(0,36);
  const cell=102,left=365,width=Math.max(650,left+cell*books.length+20),height=130+34*rows.length;
  const text=(x,y,value,size=13)=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'">'+esc(value)+'</text>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'"><rect width="100%" height="100%" fill="#fff"/>'+
    '<g font-family="PingFang SC, Microsoft YaHei, sans-serif" fill="#283845">'+text(18,35,'跨案例视觉差异矩阵',22)+
    text(18,58,result.phase+' · 出现数／有效复核单元数 · 完整数据见 CSV')+
    books.map(({book},j)=>text(left+j*cell,85,short(book.code||book.title,8))).join('')+
    rows.map((feature,i)=>{
      const y=112+i*34;
      return text(18,y,short(feature.manual.name+' / '+feature.value+'（'+feature.manual.unit+'）',25))+books.map((g,j)=>{
        const item=g.series.find(row=>row.variable.id===feature.manual.id),n=item.values.get(feature.value)?.length||0,d=item.valid;
        const x=left+j*cell;
        const isObserved=n>0;
        const value=isObserved?n+' / '+d:absence(item,feature);
        return '<rect x="'+(x-4)+'" y="'+(y-17)+'" width="'+(cell-8)+'" height="26" rx="4" fill="'+(isObserved?'#d6ebe7':'#edf1f6')+'"/>'+text(x,y,short(value,8),11);
      }).join('');
    }).join('')+'</g></svg>';
}

export function cooccurrenceSVG(result){
  const pairs=cooccurrences(result).slice(0,30);
  const height=123+42*pairs.length;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="990" height="'+height+'" viewBox="0 0 990 '+height+'">'+
    '<rect width="100%" height="100%" fill="#fff"/><g font-family="PingFang SC, Microsoft YaHei, sans-serif" fill="#263b49">'+
    '<text x="24" y="36" font-size="23">视觉语言共现网络</text><text x="24" y="62" font-size="13">'+
      esc(result.phase)+' · '+result.samples.length+' 本 · 共现数 / 两个变量均有有效复核的同源单元数</text>'+
    pairs.map((pair,index)=>{
      const y=96+index*42;
      return '<g><title>'+esc(pair.left+' / '+pair.right)+'</title>'+
        '<path d="M 297 '+y+' H 693" stroke="#367a6f" stroke-width="'+(1+4*pair.count/pair.denominator)+'"/>'+
        '<rect x="336" y="'+(y-10)+'" width="318" height="20" fill="#fff"/>'+
        '<text x="495" y="'+(y+4)+'" text-anchor="middle" font-size="13">'+pair.count+' / '+pair.denominator+' · '+esc(pair.unit)+'</text>'+
        '<text x="25" y="'+(y+4)+'" font-size="13">'+esc(short(pair.left,21))+'</text>'+
        '<text x="708" y="'+(y+4)+'" font-size="13">'+esc(short(pair.right,20))+'</text></g>';
    }).join('')+'</g></svg>';
}
