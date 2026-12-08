import {bookAttribute, codingMatrix, groupBy, groupFields} from './atlas-data.js';

export const caseTags=['典型案例','差异案例','反例','待验证发现'];
export const caseDimensions=[
  ['theme','主题分类'],['audience','目标受众'],['genre','出版体裁'],
  ['color','色彩',/色彩|色调|配色/],['type','字体',/字体|字形|字阶|字号/],
  ['layout','版式',/版式|排版|信息层级/],['subject','图像内容',/图像内容|题材|画面内容/],
  ['medium','图像形式',/摄影|手绘|媒介|插图|图像形式|图像类型/],
  ['text','图文关系',/图文|图注/],['figures','人物构图与视觉距离',/构图|人物|视角|景别|距离/],
  ['narrative','视觉叙事',/叙事|节奏/],['binding','装帧形态',/装帧|工艺|材料|纸张/],['other','其他编码变量']
];
export const codeDimension=manual=>caseDimensions.find(([, ,pattern])=>pattern?.test(manual.name))?.[0]||'other';

export function crossCaseConfig(s){
  return {ids:s.crossBooks||[],part:s.crossPart||'',phase:s.crossPhase||'正式编码',dimension:s.crossDimension||'',
    feature:s.crossFeature||'',filters:Object.fromEntries(groupFields.map(([key])=>[key,s['crossFilter_'+key]||'']))};
}
const normal=(value)=>typeof value==='string'?value.trim():'';

export function compareCases({books,records,reviewed},options){
  const byId=new Map(records.map(row=>[row.id,row]));
  const set=new Set(options.ids);
  const samples=books.filter(book=>set.has(book.id)&&Object.entries(options.filters||{}).every(([key,value])=>!value||String(bookAttribute(book,key))===value));
  const manuals=records.filter(row=>row.kind==='manual'&&(!options.dimension||codeDimension(row)===options.dimension));
  const versions=new Map(manuals.map(row=>[row.id,row.version]));
  const sampledIds=new Set(samples.map(book=>book.id));
  const applicableAssets=records.filter(row=>row.kind==='asset'&&sampledIds.has(row.book)&&(!options.part||row.category===options.part)).sort((a,b)=>(a.order??0)-(b.order??0));
  const selectedAssets=new Set(applicableAssets.map(row=>row.id));
  const pictures=groupBy(applicableAssets,asset=>asset.book);
  const phase=options.phase||'正式编码';
  const coding=records.filter(row=>row.kind==='coding'&&row.phase===phase&&sampledIds.has(row.book)&&versions.has(row.manual)&&
    (!options.part||row.assets?.length&&row.assets.every(id=>selectedAssets.has(id))));
  // codingMatrix uses a single phase at a time. The remapping is local and preserves the original records.
  const reviewedGroups=codingMatrix({books:samples.map(book=>({...book,crossCaseId:book.id})),records:coding.map(row=>({...row,phase:'正式编码'})),
    reviewed:Object.fromEntries(coding.filter(row=>row.manualVersion===versions.get(row.manual)&&Object.hasOwn(reviewed,row.id)).map(row=>[row.id,reviewed[row.id]]))},
    'crossCaseId',manuals);
  const report=reviewedGroups.map(g=>{
    const book=samples.find(row=>row.id===g.label);
    const assets=pictures.get(book.id)||[];
    const series=g.series.map(row=>{
      const entries=coding.filter(entry=>entry.book===book.id&&entry.manual===row.variable.id);
      const drafts=entries.filter(entry=>entry.manualVersion===row.variable.version&&!Object.hasOwn(reviewed,entry.id));
      let status='未编码';
      if(entries.length)status='待复核／冲突';
      if(row.inapplicable&&!row.valid&&row.inapplicable===row.denominator)status='不适用';
      if(row.valid)status='已有复核值';
      if(!entries.length&&!assets.length)status='未采集';
      return {...row,status,entries,drafts};
    });
    return {book,assets,series};
  });
  const map=new Map();
  for(const {book,series} of report)for(const row of series){
    const pack=(value,ids,state)=>{
      if(!value||value==='不适用'||options.feature&&!value.toLowerCase().includes(options.feature.toLowerCase()))return;
      const key=JSON.stringify([row.variable.id,value]);
      if(!map.has(key))map.set(key,{key,manual:row.variable,value,links:new Map()});
      const node=map.get(key);
      const existing=node.links.get(book.id)||{book:book.id,confirmed:[],pending:[]};
      existing[state].push(...ids);
      node.links.set(book.id,existing);
    };
    for(const [value,items] of row.values)pack(value,items.flatMap(item=>item.records),'confirmed');
    for(const draft of row.drafts){
      const values=row.variable.valueType==='多选'?normal(draft.value).split(/[,，\n]/):[draft.value];
      for(const value of values)pack(normal(value),[draft.id],'pending');
    }
  }
  const features=[...map.values()].map(item=>{
    const links=[...item.links.values()].map(link=>({...link,confirmed:[...new Set(link.confirmed)],pending:[...new Set(link.pending)]}));
    const n=links.filter(link=>link.confirmed.length).length;
    // A comparison is bounded by recorded, applicable, reviewed units for this variable.
    const covered=report.filter(g=>{
      const row=g.series.find(series=>series.variable.id===item.manual.id);
      return row.valid>0&&row.valid===row.denominator-row.inapplicable;
    });
    const own=n===1&&report.length>1&&covered.length===report.length;
    const status=n>=2?'已观察共性':own?'本次仅一例':n?'待比较':'待验证';
    return {...item,links,count:n,covered:covered.length,status};
  }).sort((a,b)=>b.count-a.count||b.links.length-a.links.length||a.manual.name.localeCompare(b.manual.name,'zh-CN')||a.value.localeCompare(b.value,'zh-CN'));
  return {samples,manuals,report,features,phase,byId};
}

export function comparisonCSV(result){
  const row=[['样本','部位范围内原图数','变量','分析单位','阶段','记录状态','视觉取值','出现单元','有效分母','已登记或整书单元','证据编码 ID']];
  for(const {book,assets,series} of result.report)for(const item of series){
    const values=item.values.size?[...item.values]:[['',[]]];
    for(const [value,units] of values)row.push([book.code+' '+book.title,assets.length,item.variable.name,item.variable.unit,result.phase,
      item.status,value,units.length,item.valid,item.denominator,(units.length?units.flatMap(unit=>unit.records):item.entries.map(entry=>entry.id)).join(' / ')]);
  }
  return row;
}

export function casesForFeature(result,feature){
  return result.report.map(group=>{
    const cell=group.series.find(row=>row.variable.id===feature.manual.id);
    return {...group,cell,presence:feature.links.find(link=>link.book===group.book.id)};
  });
}

// Link only variables reviewed on the same analysis unit and the same source plates.
export function cooccurrences(result){
  const totals=new Map(), pairs=new Map();
  for(const {book,series} of result.report){
    const byUnit=new Map();
    for(const {variable,items} of series)for(const item of items){
      const assets=[...new Set(item.records.flatMap(id=>result.byId.get(id)?.assets||[]))].sort();
      if(variable.unit!=='整书级'&&!assets.length)continue;
      const key=JSON.stringify([variable.unit,variable.unit==='整书级'?'':item.key,variable.unit==='整书级'?[]:assets]);
      if(!byUnit.has(key))byUnit.set(key,[]);
      byUnit.get(key).push({variable,item});
    }
    for(const entries of byUnit.values()){
      entries.sort((a,b)=>a.variable.id.localeCompare(b.variable.id));
      for(const [index,left] of entries.entries())for(const right of entries.slice(index+1)){
        const scope=JSON.stringify([left.variable.id,right.variable.id]);
        totals.set(scope,(totals.get(scope)||0)+1);
        for(const a of left.item.codes)for(const b of right.item.codes){
          const key=JSON.stringify([scope,a,b]);
          if(!pairs.has(key))pairs.set(key,{key,scope,left:left.variable.name+' · '+a,right:right.variable.name+' · '+b,
            unit:left.variable.unit,books:new Set(),records:new Set(),count:0});
          const pair=pairs.get(key);
          pair.books.add(book.id);
          for(const id of [...left.item.records,...right.item.records])pair.records.add(id);
          pair.count++;
        }
      }
    }
  }
  return [...pairs.values()].map(pair=>({...pair,denominator:totals.get(pair.scope)})).sort((a,b)=>b.count-a.count);
}
