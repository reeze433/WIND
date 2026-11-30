const senses=['darkvision','blindsight'];

export function statusVisionRanges(actor,catalog=[]){
 const ranges={};
 if(!actor)return ranges;
 const attention=Math.max(0,Number(actor.system?.attributes?.attention)||0);
 for(const id of senses){
  if(!actor.statuses?.has(id))continue;
  const effects=Array.from(actor.effects??[]).filter(effect=>!effect.disabled&&effect.statuses?.has(id));
  const fallback=catalog.find(item=>item.getFlag('vitruviy','statusId')===id)?.system.visionDistanceFactor??1;
  const factors=effects.map(effect=>effect.getFlag('vitruviy','vision')?.[id]??fallback);
  const factor=Math.max(...(factors.length?factors:[fallback]));
  if(Number.isFinite(factor)&&factor>0&&attention>0)ranges[id]=attention*factor;
 }
 return ranges;
}

export function registerStatusVision(){
 const Base=CONFIG.Token.documentClass;
 CONFIG.Token.documentClass=class WindTokenDocument extends Base{
  prepareDerivedData(){
   super.prepareDerivedData();
   const ranges=statusVisionRanges(this.actor,globalThis.game?.items??[]);
   if(!ranges.darkvision&&!ranges.blindsight)return;
   this.sight.enabled=true;
   this._prepareDetectionModes();
   if(ranges.darkvision){
    this.sight.visionMode='darkvision';
    this.sight.range=ranges.darkvision;
    this.detectionModes.basicSight={enabled:true,range:ranges.darkvision};
   }
   if(ranges.blindsight)this.detectionModes.senseAll={enabled:true,range:ranges.blindsight};
  }
 };
 const refresh=tokens=>{
  for(const token of tokens){
   token.document.reset();
   token.initializeVisionSource();
  }
 };
 const activeTokens=()=>globalThis.canvas?.ready?canvas.tokens.placeables:[];
 for(const operation of ['create','update','delete']){
  Hooks.on(operation+'ActiveEffect',effect=>{
   const actor=effect.parent;
   if(actor?.documentName!=='Actor')return;
   if(!senses.some(id=>effect.statuses.has(id)||actor.statuses?.has(id))&&!effect.getFlag('vitruviy','configuredTrigger'))return;
   refresh(activeTokens().filter(token=>token.actor?.uuid===actor.uuid));
  });
 }
 Hooks.on('updateActor',(actor,changes)=>{
  if(changes.system?.attributes?.attention===undefined)return;
  refresh(activeTokens().filter(token=>token.actor?.uuid===actor.uuid&&senses.some(id=>token.actor.statuses.has(id))));
 });
 Hooks.on('updateItem',(item,changes)=>{
  const id=item.getFlag('vitruviy','statusId');
  if(senses.includes(id)&&changes.system?.visionDistanceFactor!==undefined)refresh(activeTokens().filter(token=>token.actor?.statuses.has(id)));
 });
}
