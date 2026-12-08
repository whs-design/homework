export const layers=[
  '研究样本','出版属性','书籍整体设计','视觉编码','研究发现','视觉表达机制','政党形象表达','设计策略与论文结论'
];
export const mechanisms=['符号表征','历史见证','叙事组织','情感表达'];
export const expressions=['理想信念','组织行动','人民立场','历史传承'];
export const subjects=['政党主体','国家主体','革命群体','其他历史主体','待辨析'];
export const groupFields=[
  ['audience','目标受众'],['theme','主要主题'],['genre','出版体裁'],
  ['year','出版年份'],['medium','主要图像媒介'],['version','版本／对照组'],['category','样本分类']
];

export function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

export function bookAttribute(book,key){
  const profile=book.study?.profile||{};
  if(key==='audience')return profile.audience||book.readers||'';
  if(key==='version')return profile.version||book.edition||book.group||'';
  return profile[key]||book[key]||'';
}

export function codingMatrix({books, records, reviewed}, groupKey, variables, selectedGroups=[], filters={}){
  const allowed=new Set(variables.map(variable=>variable.id));
  const scope=books.filter(book=>Object.entries(filters).every(([key,value])=>!value||bookAttribute(book,key)===value));
  const groups=groupBy(scope,book=>bookAttribute(book,groupKey)||'未著录');
  const formal=records.filter(row=>row.kind==='coding'&&row.phase==='正式编码'&&allowed.has(row.manual));
  const groupsInScope=[...groups].filter(([label])=>!selectedGroups.length||selectedGroups.includes(label));
  return groupsInScope.map(([label,members])=>{
    const bookIds=new Set(members.map(book=>book.id));
    const series=variables.map(variable=>{
      const rows=formal.filter(row=>row.manual===variable.id&&bookIds.has(row.book));
      const units=groupBy(rows,row=>JSON.stringify([row.book,variable.unit==='整书级'?'':row.unitLabel.trim()]));
      const values=new Map(), items=[], missing=[];
      let inapplicable=0;
      for(const [key,entries] of units){
        const eligible=entries.filter(row=>Object.hasOwn(reviewed,row.id)&&typeof reviewed[row.id]==='string').map(row=>{
          const value=reviewed[row.id];
          return {row, codes:variable.valueType==='多选'&&value!=='不适用'?[...new Set(value.split(/[,，\n]/).map(v=>v.trim()).filter(Boolean))].sort():[value]};
        });
        const distinct=new Set(eligible.map(item=>JSON.stringify(item.codes)));
        const own=eligible[0];
        if(!own||distinct.size!==1){missing.push({key,entries,conflict:distinct.size>1});continue;}
        if(own.codes[0]==='不适用'){inapplicable++;continue;}
        const item={book:own.row.book,unit:own.row.unitLabel,key,records:eligible.map(x=>x.row.id),codes:own.codes};
        items.push(item);
        for(const value of own.codes){
          if(!values.has(value))values.set(value,[]);
          values.get(value).push(item);
        }
      }
      const denominator=variable.unit==='整书级'?members.length:units.size;
      return {variable,values,items,missing,inapplicable,denominator,valid:items.length};
    });
    return {label,books:members,series};
  });
}

export function chartRows(groups){
  const result=[['组别','组内图书数','变量','分析单位','手册版本','值','出现数','已复核有效分母','已登记单元或图书总数','缺失或待处理','不适用','证据编码 ID']];
  for(const group of groups)for(const row of group.series){
    const entries=row.values.size?[...row.values]:[['',[]]];
    for(const [value,units] of entries)result.push([group.label,group.books.length,row.variable.name,row.variable.unit,row.variable.version,value,units.length,row.valid,row.denominator,
      row.denominator-row.valid-row.inapplicable,row.inapplicable,units.flatMap(x=>x.records).join(' / ')]);
  }
  return result;
}
