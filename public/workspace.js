import {esc,icon,button,link,table,categories,coverage,categoryColors} from './ui.js';
import {comparisonDimension,comparisonDimensions} from './comparison-dimensions.js';
import {alignmentAssets} from './book-study.js';
import {groupBy} from './atlas-data.js';

const labels='WKRJQ';
const surfaces=['#82493d','#576756','#9e6e50','#565970','#856849'];

function shelfBook(book,t,index,bookHref){
  const cover=t.assets(book.id).find(image=>image.category==='封面');
  const position=categories.indexOf(book.category);
  const content=cover?'<img src="'+t.file(cover.id,'?thumb')+'" alt="" loading="lazy">':
    '<div class="index-face"><span class="cover-code">'+esc(book.code||'档案')+'</span><span class="cover-title">'+esc(book.title)+'</span><span class="cover-year">'+esc(book.year||'')+'</span></div>';
  return '<a class="shelf-book" href="'+esc(bookHref(book))+'" title="'+esc(book.title)+'" aria-label="'+esc([book.code,book.title,cover?'已归档封面':'档案书册'].filter(Boolean).join('，'))+'" style="--book:'+surfaces[Math.max(0,position)]+';--slope:'+(index%3===0?-15:-11)+'deg"><div class="book-object"><div class="book-fore"></div><div class="book-spine"></div><div class="book-front">'+content+'</div></div><div class="shelf-caption"><strong>'+esc(book.title)+'</strong><span>'+esc([book.code,book.year].filter(Boolean).join(' · '))+(book.pilotEnabled?' <span class="pilot-indicator" title="预编码" aria-label="预编码"></span>':'')+'</span></div></a>';
}

export function archiveShelf(books,t,bookHref=book=>'#archive/'+encodeURIComponent(book.id)){
  const groups=groupBy(books,b=>b.category||'未分类');
  return '<div class="shelf-gallery">'+[...groups].map(([category,group])=>{
    const index=categories.indexOf(category);
    const color=categoryColors[Math.max(0,index)];
    return '<section class="shelf-row" style="--section-color:'+color+'" aria-label="'+esc(category)+'"><div class="shelf-row-label"><span class="catalog-letter">'+esc(labels[index]||'·')+'</span><div><h2>'+esc(category)+'</h2><p>'+group.length+' 本</p></div></div><div class="shelf-run">'+group.map((book,i)=>shelfBook(book,t,i,bookHref)).join('')+'</div></section>';
  }).join('')+'</div>';
}

export function archiveWall(books,t,focused,{
  bookHref=book=>'#archive/'+encodeURIComponent(book.id),
  graphHref=book=>'#graph/'+encodeURIComponent(book.id),
  placeholder='封面待采集',
  galleryLabel='按类别浏览封面'
}={}){
  const active=books.find(book=>book.id===focused)||books.find(book=>t.assets(book.id).some(asset=>asset.category==='封面'))||books[0];
  const cover=t.assets(active.id).find(asset=>asset.category==='封面');
  const index=books.indexOf(active);
  const start=(index-Math.floor(books.length/2)+books.length)%books.length;
  const ordered=[...books.slice(start),...books.slice(0,start)];
  const cloth=book=>surfaces[Math.max(0,categories.indexOf(book.category))];
  const bookTitle=book=>esc([book.code,book.title].filter(Boolean).join(' · '));
  const stageBook=book=>{
    if(book!==active)return '<button type="button" class="stage-spine" data-act="wall-book" data-value="'+esc(book.id)+'" title="'+esc(book.title)+'" aria-label="'+bookTitle(book)+'" style="--cloth:'+cloth(book)+'"><span>'+esc(book.title)+'</span><small>'+esc(book.code||'')+'</small></button>';
    const face=cover?'<img src="'+t.file(cover.id,'?thumb')+'" alt="'+esc(active.title+'封面')+'">':
      '<span class="stage-placeholder"><small>'+esc(placeholder)+'</small><b>'+esc(active.title)+'</b></span>';
    return '<a class="stage-book" href="'+esc(bookHref(book))+'" aria-label="'+esc('打开 '+book.title)+'" style="--cloth:'+cloth(book)+'"><span class="stage-volume"><span class="stage-front">'+face+'</span><span class="stage-pages" aria-hidden="true"></span><span class="stage-binding" aria-hidden="true"></span></span></a>';
  };
  return '<section class="catalog-stage ribbon-surface" aria-label="立体样本书架"><div class="catalog-stage-top"><span>'+esc(active.category||'未分类')+'</span><span>'+String(index+1).padStart(2,'0')+' / '+String(books.length).padStart(2,'0')+'</span></div>'+
    '<div class="stage-scroller" aria-label="按书脊选书" tabindex="0"><div class="catalog-books">'+ordered.map(stageBook).join('')+'</div></div>'+
    '<div class="catalog-focus"><div class="catalog-turn">'+(books.length>1?button('上一本','wall-book','chevron-left','',books[(index+books.length-1)%books.length].id):'')+'</div>'+
    '<div class="catalog-caption" aria-live="polite"><div class="caption-title"><h2>'+esc(active.title)+'</h2></div><p>'+esc([active.code,active.year,active.publisher].filter(Boolean).join(' · '))+'</p>'+
    '<div class="actions">'+link('打开图书档案',bookHref(active),'book-open','primary')+link('查看图谱',graphHref(active),'network')+'</div></div>'+
    '<div class="catalog-turn">'+(books.length>1?button('下一本','wall-book','chevron-right','',books[(index+1)%books.length].id):'')+'</div></div></section>'+
    '<details class="section grouped-shelf"><summary>'+esc(galleryLabel)+'</summary>'+archiveShelf(books,t,bookHref)+'</details>';
}

export function selectedVisualAssets(state,t){
  const dimension=comparisonDimension(state.compareDimension||'color');
  return state.compareBooks.map(book=>{
    const available=state.compareAlignment?alignmentAssets(book,state.compareAlignment,t):t.assets(book);
    const images=available.filter(image=>!state.compareType||image.category===state.compareType);
    return images.find(image=>image.id===state.compareAssets[dimension.id+':'+book])||
      dimension.pages.map(category=>images.find(image=>image.category===category)).find(Boolean)||images[0];
  });
}

export function comparisonObservations(state,t){
  const draft=state.compareDrafts?.[state.compareReport||''];
  return draft||t.get(state.compareReport)?.observations||[];
}

const matrixKey=[
  {label:'已观察',glyph:'●',className:'observed',fill:'#466247'},
  {label:'证据不足',glyph:'◐',className:'gap',fill:'#a3332d'},
  {label:'不适用',glyph:'—',className:'na',fill:'#71675a'},
  {label:'未记录',glyph:'·',className:'unrecorded',fill:'#817971'}
];
const matrixStatus=entry=>matrixKey.find(key=>key.label===entry?.status)||matrixKey.at(-1);
function comparisonMatrixData(state,t){
  const books=state.compareBooks.map(t.get).filter(book=>book?.kind==='book');
  const entries=new Map(comparisonObservations(state,t).map(entry=>[entry.dimension+':'+entry.book,entry]));
  return {books,rows:comparisonDimensions.map(dimension=>({
    dimension,cells:books.map(book=>entries.get(dimension.id+':'+book.id))
  }))};
}

export function comparisonMatrix(state,t){
  const {books,rows}=comparisonMatrixData(state,t);
  if(books.length<2)return '';
  const report=t.get(state.compareReport);
  return '<figure class="card comparison-matrix"><div class="card-head"><div><h2>视觉表达比较矩阵</h2><p class="small muted">'+
    esc((report?.title||'当前对照')+' · '+books.length+' 本 · '+rows.length+' 个维度')+'</p></div>'+
    '<div class="actions">'+button('下载 SVG','matrix-export','download','','svg')+button('下载 PNG','matrix-export','image-down','','png')+'</div></div>'+
    '<div class="matrix-legend">'+matrixKey.map(key=>'<span class="matrix-status '+key.className+'">'+key.glyph+' '+key.label+'</span>').join('')+'</div>'+
    '<div class="table-wrap"><table><thead><tr><th scope="col">比较维度</th>'+
    books.map(book=>'<th scope="col"><a href="#archive/'+esc(book.id)+'" aria-label="'+esc(t.bookName(book.id))+'" title="'+esc(book.title)+'">'+esc(book.code||book.title)+'</a></th>').join('')+
    '</tr></thead><tbody>'+rows.map(({dimension,cells})=>'<tr><th scope="row">'+esc(dimension.title)+'</th>'+cells.map((entry,index)=>{
        const key=matrixStatus(entry);
        const label=[dimension.title,t.bookName(books[index].id),key.label,entry?.evidence?.length?entry.evidence.length+' 张原图':''].filter(Boolean).join(' · ');
        return '<td>'+(entry?'<button type="button" class="matrix-status '+key.className+'" data-act="matrix-cell" data-value="'+esc(dimension.id+':'+books[index].id)+'" title="'+esc(label)+'" aria-label="'+esc(label)+'">'+key.glyph+'</button>':
          '<span class="matrix-status unrecorded" title="'+esc(label)+'" aria-label="'+esc(label)+'">'+key.glyph+'</span>')+'</td>';
      }).join('')+'</tr>').join('')+'</tbody></table></div>'+
    '<figcaption class="small muted">每格对应一个图书版本和一个比较维度，显示人工记录状态。点击已记录的格子查看原始观察和证据。</figcaption></figure>';
}

export function comparisonMatrixSVG(state,t){
  const {books,rows}=comparisonMatrixData(state,t);
  if(books.length<2)return null;
  const side=40,first=250,cell=82,row=32,top=119;
  const width=Math.max(700,side*2+first+books.length*cell), height=top+(rows.length+1)*row+54;
  const label=(x,y,value,extra='')=>'<text x="'+x+'" y="'+y+'" '+extra+'>'+esc(value)+'</text>';
  const headers=books.map((book,i)=>'<title>'+esc(book.title)+'</title>'+label(side+first+(i+.5)*cell,top,book.code||[...book.title].slice(0,4).join(''),'text-anchor="middle"')).map(header=>'<g>'+header+'</g>').join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'"><rect width="100%" height="100%" fill="#fffcf4"/><g font-family="PingFang SC, Noto Sans CJK SC, Arial, sans-serif" fill="#262421" font-size="14">'+
    label(side,46,'视觉表达比较矩阵','font-size="28"')+label(side,72,books.length+' 本图书 · '+rows.length+' 个比较维度 · 人工记录状态')+
    label(side,top,'比较维度','font-weight="600"')+headers+
    rows.map(({dimension,cells},i)=>{
      const y=top+(i+1)*row;
      return '<path d="M'+side+' '+(y-21)+'H'+(width-side)+'" stroke="#ddd8cf"/>'+label(side,y,dimension.title)+cells.map((entry,j)=>{
        const key=matrixStatus(entry), x=side+first+j*cell;
        return '<g><title>'+esc([dimension.title,books[j].title,key.label].join(' · '))+'</title>'+
          label(x+cell/2,y,key.glyph,'text-anchor="middle" fill="'+key.fill+'" font-size="18"')+'</g>';
      }).join('');
    }).join('')+
    matrixKey.map((key,i)=>label(side+i*112,height-24,key.glyph+' '+key.label,'fill="'+key.fill+'"')).join('')+'</g></svg>';
}

export function chartMeasurements(state,t){
  return (state.visualMeasurements||[]).map(t.get).filter(row=>row?.kind==='measurement'&&row.type==='colors'&&t.get(row.asset));
}
const percent=(n)=>new Intl.NumberFormat('zh-CN',{style:'percent',maximumFractionDigits:1}).format(n);
const safeColor=hex=>/^#[\da-f]{6}$/i.test(hex)?hex:'#c9c4b8';
function portions(result){
  const entries=result.palette.map(item=>({name:safeColor(item.hex).toUpperCase(),fill:safeColor(item.hex),share:item.share}));
  const remainder=Math.max(0,1-entries.reduce((sum,x)=>sum+x.share,0));
  if(remainder>0.00001)entries.push({name:'其余颜色',fill:'#d9d7ce',share:remainder});
  return entries;
}
function figureRow(record,t){
  const image=t.get(record.asset), book=t.get(image.book), result=record.result;
  const label=[image.category,image.page?'p. '+image.page:null].filter(Boolean).join(' · ');
  return '<div class="visual-chart-row"><div class="visual-chart-name">'+button((book?.code?book.code+' · ':'')+(book?.title||'原始图像'),'view','image','ghost',image.id)+'<p class="small muted">'+esc(label)+' · '+result.pixels.toLocaleString()+' 采样像素</p></div><div><div class="visual-stacked-bar" aria-label="主色面积占比">'+portions(result).map(({name,fill,share})=>'<span style="--fill:'+fill+';--share:'+share*100+'%" title="'+esc(name+' '+percent(share))+'"></span>').join('')+'</div><div class="visual-legend">'+portions(result).map(({name,fill,share})=>'<span title="'+esc(name)+'"><i style="--fill:'+fill+'"></i>'+esc(name)+' <b>'+percent(share)+'</b></span>').join('')+'</div></div></div>';
}
const distributionOptions=[['saturation','饱和度'],['lightness','明度'],['hue','色相']];
const binLabels=kind=>kind==='hue'?Array.from({length:12},(_,i)=>i*30+'–'+(i+1)*30+'°'):Array.from({length:10},(_,i)=>i*10+'–'+(i+1)*10+'%');
function distribution(record,kind){
  const values=record.result[kind], total=values.reduce((a,b)=>a+b,0);
  return values.map(count=>total?count/total:0);
}
function distributionTable(records,kind,t){
  const rows=records.map(record=>{
    const asset=t.get(record.asset), proportions=distribution(record,kind);
    return [esc(t.get(asset.book)?.code||t.bookName(asset.book)),...proportions.map(p=>'<span class="heat-cell" style="--heat:'+p+'">'+percent(p)+'</span>')];
  });
  return table(['样本',...binLabels(kind)],rows);
}

export function visualFigure(state,t){
  const records=chartMeasurements(state,t);
  if(records.length<2) return '<section class="figure-empty">'+icon('chart-column-big')+'<div><h2>生成一张视觉对比图</h2><p class="muted">在比较研究中选取至少两本书的对照页，即可生成主色面积与色彩分布图。</p></div>'+link('选择对照页','#comparison','columns-2','primary')+'</section>';
  const kind=state.visualDistribution||'saturation';
  const pages=new Set(records.map(row=>t.get(row.asset).category));
  return '<figure class="card visual-figure"><div class="card-head"><div><h2>对照页的主色面积</h2><p class="small muted">'+records.length+' 本 · '+(pages.size===1?esc([...pages][0]):'混合页面类别')+'</p></div><div class="actions">'+button('下载 SVG','visual-export','download','','svg')+button('下载 PNG','visual-export','image-down','','png')+'</div></div>'+
    '<div class="visual-chart">'+records.map(r=>figureRow(r,t)).join('')+'</div>'+
    '<figcaption class="small muted">按原图的 sRGB 像素分箱估计面积。图中每行是单张对照页，拍摄光线、裁切与纸张边缘可能影响结果。</figcaption></figure>'+
    '<section class="card section"><div class="card-head"><h2>色彩分布矩阵</h2><div class="actions">'+distributionOptions.map(([value,label])=>button(label,'visual-distribution','',value===kind?'primary':'ghost',value)).join('')+'</div></div>'+
    distributionTable(records,kind,t)+'<p class="small muted section">'+(kind==='hue'?'色相按有效彩色像素分组，排除饱和度低于 5% 的像素。':'各档占该对照页有效采样像素的比例。')+'</p></section>';
}

export function collectionOverview(t){
  const books=t.all('book');
  const groups=groupBy(books,b=>b.category||'未分类');
  return '<section class="card section collection-chart"><div class="card-head"><h2>样本归类与采集进度</h2><span class="small muted">按图书版本计</span></div>'+
    (books.length?[...groups].map(([category,group])=>{
      const archived=group.filter(b=>t.assets(b.id).length).length;
      return '<div class="collection-row"><span>'+esc(category)+'</span><div class="collection-bar" aria-label="'+archived+' 本已有原图，共 '+group.length+' 本"><span style="--available:'+archived/group.length*100+'%"></span></div><strong>'+archived+' / '+group.length+'</strong></div>';
    }).join(''):'<p class="muted">导入图书后展示分类分布。</p>')+'<p class="small muted section">已归档至少一张原图的版本数 / 该类别样本数</p></section>';
}

export function visualSVG(state,t){
  const records=chartMeasurements(state,t);
  if(records.length<2)return null;
  const width=1240, left=344, barWidth=850, rowHeight=105, kind=state.visualDistribution||'saturation';
  const bins=binLabels(kind), heatTop=155+records.length*rowHeight, height=heatTop+104+records.length*37;
  const formatText=(x,y,text,size=16,fill='#262421')=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+fill+'">'+esc(text)+'</text>';
  const rows=records.map((r,i)=>{
    const a=t.get(r.asset), book=t.get(a.book), y=107+i*rowHeight;
    const title=[book?.code,book?.title].filter(Boolean).join(' · ');
    const lines=[...title];
    const titleElements=formatText(45,y+17,lines.slice(0,17).join(''),17)+(lines.length>17?formatText(45,y+38,lines.slice(17,34).join(''),16):'');
    let x=left;
    const parts=portions(r.result);
    const bars=parts.map(({fill,share})=>{const w=barWidth*share;const rect='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="23" fill="'+fill+'"/>';x+=w;return rect;}).join('');
    const keys=parts.map((p,j)=>{
      const pos=left+(j%5)*170, top=y+46+Math.floor(j/5)*21;
      return '<rect x="'+pos+'" y="'+(top-11)+'" width="11" height="11" fill="'+p.fill+'"/>'+formatText(pos+17,top,p.name+' '+percent(p.share),13);
    }).join('');
    return '<path d="M45 '+(y-12)+'H1194" stroke="#ddd8cf"/>'+titleElements+formatText(45,y+64,[a.category,a.page&&'p. '+a.page,r.result.pixels+' 像素'].filter(Boolean).join(' · '),13,'#5e584e')+bars+keys;
  }).join('');
  const cellWidth=barWidth/bins.length;
  const distributionRows=records.map((r,i)=>{
    const a=t.get(r.asset), y=heatTop+56+i*37;
    return formatText(45,y+20,t.get(a.book)?.code||t.bookName(a.book).slice(0,16),14)+distribution(r,kind).map((value,j)=>{
      const x=left+j*cellWidth;
      return '<rect x="'+x+'" y="'+y+'" width="'+(cellWidth-3)+'" height="30" fill="#a3332d" fill-opacity="'+(0.04+value*.65)+'"/>'+formatText(x+5,y+19,percent(value),12);
    }).join('');
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'"><rect width="100%" height="100%" fill="#fffcf4"/><g font-family="PingFang SC, Noto Sans CJK SC, Arial, sans-serif">'+
    formatText(45,51,'对照页色彩表达',30)+formatText(45,78,'ScholarSpace · '+records.length+' 本图书 · 原图像素取样',14,'#635a50')+
    rows+formatText(45,heatTop,distributionOptions.find(x=>x[0]===kind)[1]+'分布矩阵',22)+
    bins.map((label,i)=>formatText(left+i*cellWidth+4,heatTop+41,label,12)).join('')+distributionRows+
    formatText(45,height-19,'按原图 sRGB 像素分箱估计。每行代表单张对照页。',13,'#635a50')+'</g></svg>';
}

export function coverageMatrix(t){
  const books=t.all('book');
  if(!books.length)return '';
  return '<details class="section"><summary>查看基础图片类别覆盖矩阵</summary>'+table(['样本',...coverage],books.map(b=>{
    const owned=t.assets(b.id);
    return ['<a href="#archive/'+esc(b.id)+'">'+esc(b.code||b.title)+'</a>',...coverage.map(type=>owned.some(a=>a.category===type)?'<span class="coverage-present" aria-label="已收录">●</span>':'<span class="muted" aria-label="缺失">·</span>')];
  }))+'</details>';
}
