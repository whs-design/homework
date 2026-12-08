export const icon=(name)=>'<i data-lucide="'+name+'" class="ico" aria-hidden="true"></i>';
export const esc=value=>String(value??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
export const htmlUrl=value=>{try {const url=new URL(value); return ['http:','https:'].includes(url.protocol)?esc(url.href):'#';}catch{return '#';}};
export const stamp=(text,style='')=>'<span class="stamp '+style+'">'+esc(text)+'</span>';
export const button=(title,cmd,ico='',style='',value='')=>'<button type="button" class="button '+style+'" data-act="'+cmd+'" data-value="'+esc(value)+'">'+(ico?icon(ico):'')+esc(title)+'</button>';
export const link=(title,url,ico='',style='')=>'<a class="button '+style+'" href="'+esc(url)+'">'+(ico?icon(ico):'')+esc(title)+'</a>';
export const empty=(title,subtitle,ico='folder-open')=>'<div class="empty">'+icon(ico)+'<h3>'+esc(title)+'</h3><p>'+esc(subtitle)+'</p></div>';
export const page=(en,title,sub,actions='')=>'<header class="page-title"><div><p class="eyebrow">'+esc(en)+'</p><h1>'+esc(title)+'</h1>'+(sub?'<p>'+esc(sub)+'</p>':'')+'</div><div class="actions">'+actions+'</div></header>';
export const valueOf=(form)=>Object.fromEntries(new FormData(form));
export const options=(items,current)=>items.map(entry=>{const [value,label]=Array.isArray(entry)?entry:[entry,entry];return '<option value="'+esc(value)+'"'+(String(value)===String(current??'')?' selected':'')+'>'+esc(label)+'</option>';}).join('');
export function field(name,label,value='',opt={}){
  const {type='text',list,full=false,required=false,hint='',placeholder='',extra=''}=opt;
  const attrs=' name="'+name+'"'+(required?' required':'')+(placeholder?' placeholder="'+esc(placeholder)+'"':'')+' '+extra;
  const input=list?'<select'+attrs+'>'+options(list,value)+'</select>':type==='area'?'<textarea'+attrs+'>'+esc(value)+'</textarea>':'<input type="'+type+'"'+attrs+(type==='file'?'':' value="'+esc(value)+'"')+'>';
  return '<label class="field '+(full?'full':'')+'"><span>'+esc(label)+'</span>'+input+(hint?'<small>'+esc(hint)+'</small>':'')+'</label>';
}
export const checkbox=(name,label,checked=false,value='1')=>'<label class="check"><input type="checkbox" name="'+name+'" value="'+esc(value)+'" '+(checked?'checked':'')+'> <span>'+esc(label)+'</span></label>';
export const checks=(name,items,selected=[])=>'<div class="evidence-list">'+(items.length?items.map(([id,label])=>checkbox(name,label,selected.includes(id),id)).join(''):'<span class="small muted">暂无可引用记录</span>')+'</div>';
export const bar=(n)=>'<div class="bar" aria-hidden="true"><i style="--fill:'+Math.min(100,Math.max(0,n))+'%"></i></div>';
export const grid=(items)=>'<div class="grid-cards">'+items.join('')+'</div>';
export const table=(head,items)=>'<div class="table-wrap"><table><thead><tr>'+head.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+items.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
export const types=['封面','封底','书脊','环衬','扉页','版权页','目录','章首页','跨页','内页','插图','地图','文献','信息图','材料','装订','待分类'];
export const coverage=['封面','封底','书脊','扉页','版权页','目录','章首页','跨页'];
export const roles={discovery:'图书情报研究员',visual:'视觉设计研究专家',methods:'学术研究方法专家',compare:'比较研究专家',theory:'出版学理论研究专家',writing:'学术论文写作专家',review:'学术审稿专家',advisor:'科研顾问'};
export const roleDescriptions={discovery:'核验版本、ISBN 与资源权限',visual:'从观察、形式与叙事追溯原图',methods:'检查抽样、分析单元与变量定义',compare:'查找差异、反例与可比性边界',theory:'结合已定位文献阐释出版语境',writing:'以已选证据撰写可核验草稿',review:'检查概念边界、引文与论证',advisor:'根据真实进度梳理下一步任务'};
export const names={book:'图书',asset:'原图',resource:'检索资源',manual:'编码手册',coding:'编码',review:'复核',literature:'文献',finding:'研究发现',comparison:'比较报告',comparisonPlan:'比较方案',comparisonRun:'比较结果快照',chapter:'章节',analysis:'AI报告',measurement:'图像计算',job:'AI任务',output:'成果'};
export const statuses=['研究假设','待补充证据','待人工审核','已确认','已否定'];
export const resourceStatuses=['待核验线索','完整公开电子资源','部分试读或内页','封面及书目信息','书目信息','需要授权或登录','暂未找到','版本不匹配'];
export const bookFields=[['code','样本编号'],['title','书名'],['author','作者'],['publisher','出版社'],['year','出版年份'],['edition','版次／印次（如第2版）'],['isbn','ISBN'],['classCode','中图分类号'],['category','图书类型'],['position','内容定位'],['readers','目标读者'],['designer','设计师'],['format','开本'],['pages','页数'],['binding','装帧形式'],['role','论文角色','area'],['reason','入选理由','area'],['source','原始资料来源','area'],['verification','版本核验'],['progress','研究状态']];
export const projectFields=[['name','项目简称'],['title','论文题目','text',true],['target','样本计划','number'],['pilotTarget','预编码计划','number'],['background','研究背景','area'],['questions','研究问题','area'],['object','研究对象','area'],['scope','研究范围','area'],['method','研究方法','area'],['theory','理论框架','area'],['outline','论文目录','area'],['advisor','导师指导意见','area'],['plan','研究计划与比较组','area']];
export const categories=['文献-物证型','空间-路线型','人物-军民型','经典-版本-艺术型','青少年-分龄-互动型'];
export const categoryColors=['#8d4b42','#826c53','#5c705e','#5d596d','#a16a40'];
export const formatDate=(raw,full=false)=>raw?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',...(full?{year:'numeric',hour:'2-digit',minute:'2-digit'}:{})}).format(new Date(raw)):'';
export function formFields(fields,data={}){
  return fields.map(([name,label,type,full])=>field(name,label,data[name],{type:type||'text',full:full||type==='area',required:name==='title',extra:type==='number'?'min="0" step="1"':''})).join('');
}
