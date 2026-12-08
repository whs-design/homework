// Collection status describes whether the plate is ready for its first coding record.
export function codedPlates(records) {
  return new Set(records.filter(record=>record.kind==='coding').flatMap(record=>record.assets||[]));
}

export function plateStatus(asset,coded) {
  if(coded.has(asset.id))return '已有编码';
  return asset.cataloguedAt?'待编码':'待核对';
}

export function plateLocation(asset) {
  return [asset.category,asset.page].filter(Boolean).join(' · ');
}

export function savedPlanState(plan,groupFields) {
  return {crossBooks:plan.books, crossPart:plan.part, crossPhase:plan.phase, crossDimension:plan.dimension,
    crossFeature:plan.feature, crossPanel:plan.panel, crossAxis:plan.axis, crossDemo:false, crossFocus:null, crossPage:0,
    crossAssets:{}, ...Object.fromEntries(groupFields.map(([key])=>['crossFilter_'+key,plan.filters?.[key]||'']))};
}
