import {statusDefinitions} from './conditions.mjs';
import {ATTRIBUTES} from './dice.mjs';
import {escape,t} from './rolls.mjs';

export const configuredEffects=item=>item.system.configuredEffects??[];
const branches={base:'BaseAttribute',attack:'Attack',defense:'Defense'};
const isVision=id=>['darkvision','blindsight'].includes(id);

export function configuredEffectData(item,entries,trigger){
 const changes=[],statuses=[],vision={darkvision:null,blindsight:null};
 for(const entry of entries){
  if(entry.kind==='status'){
   statuses.push(entry.status);
   if(isVision(entry.status))vision[entry.status]=Math.max(vision[entry.status]??0,entry.distance);
  }else{
   const path=entry.branch==='base'?'attributes':entry.branch+'Bonuses';
   changes.push({key:`system.${path}.${entry.attribute}`,type:'add',value:entry.bonus,phase:'initial',priority:20});
  }
 }
 const names=entries.map(entry=>entry.name?.trim()).filter(Boolean);
 return {name:names.length?names.join(' / '):item.name,img:item.img,origin:item.uuid,statuses:[...new Set(statuses)],system:{changes},
  flags:{vitruviy:{itemEffect:true,configuredTrigger:trigger,sourceItemUuid:item.uuid,vision}}};
}

export async function syncConfiguredEffects(item,actor,entries,trigger){
 const existing=actor.effects.find(effect=>effect.origin===item.uuid&&effect.getFlag('vitruviy','configuredTrigger')===trigger);
 if(!entries.length){if(existing)await existing.delete();return;}
 const data=configuredEffectData(item,entries,trigger);
 if(existing)await existing.update({...data,disabled:false});
 else await actor.createEmbeddedDocuments('ActiveEffect',[data]);
}

export async function editConfiguredEffect(item,index){
 const entries=configuredEffects(item);
 const old=entries[index]??{kind:'bonus',trigger:'action',target:'self',branch:'attack',attribute:'combat',bonus:1,distance:1};
 const select=(key,choices)=>`<select name="${key}">${choices.map(([id,label])=>`<option value="${escape(id)}" ${old[key]===id?'selected':''}>${escape(label)}</option>`).join('')}</select>`;
 const field=(label,html)=>`<label>${t(label)}${html}</label>`;
 const statuses=statusDefinitions();
 const values=await foundry.applications.api.DialogV2.prompt({
  window:{title:t('ConfiguredEffect')},classes:['vitruviy','vit-dialog'],rejectClose:false,
  content:`<div class="vit-roll-form">${field('EffectName',`<input name="name" maxlength="80" value="${escape(old.name??'')}">`)}
  ${field('ConfiguredEffectKind',select('kind',[['bonus',t('EffectBonus')],['status',t('ConfiguredStatus')]]))}
  ${field('ConfiguredTrigger',select('trigger',[['action',t('ApplyConfiguredEffect')],['prepared',t('Prepared')]]))}
  ${field('EffectRecipient',select('target',[['self',t('EffectSelf')],['target',t('EffectTarget')]]))}
  <section data-effect-kind="bonus">${field('EffectBranch',select('branch',Object.entries(branches).map(([id,label])=>[id,t(label)])))}
  ${field('Attribute',select('attribute',ATTRIBUTES.map(id=>[id,t(id)])))}
  ${field('EffectBonus',`<input name="bonus" type="number" step="1" min="-6" max="6" value="${old.bonus??1}">`)}</section>
  <section data-effect-kind="status">${field('ConfiguredStatus',select('status',statuses.map(s=>[s.id,game.i18n.localize(s.name??s.id)])))}
  <label data-effect-distance>${t('VisionDistanceFactor')}<input name="distance" type="number" min="0" max="100" step="any" value="${old.distance??1}"></label></section></div>`,
  render:(_event,dialog)=>{
   const root=dialog.element,kind=root.querySelector('[name="kind"]'),trigger=root.querySelector('[name="trigger"]'),target=root.querySelector('[name="target"]'),status=root.querySelector('[name="status"]');
   const refresh=()=>{
    for(const section of root.querySelectorAll('[data-effect-kind]'))section.hidden=section.dataset.effectKind!==kind.value;
    root.querySelector('[data-effect-distance]').hidden=!isVision(status.value);
    target.disabled=trigger.value==='prepared';
   };
   for(const input of [kind,trigger,status])input.addEventListener('change',refresh);
   refresh();
  },
  ok:{label:t('Save'),callback:(_event,button)=>Object.fromEntries(new FormData(button.form))}
 });
 if(!values)return;
 const {kind,trigger,branch,attribute,status}=values;
 const target=trigger==='prepared'?'self':values.target;
 if(!['action','prepared'].includes(trigger)||!['self','target'].includes(target))throw Error(t('InvalidCheck'));
 const name=String(values.name??'').trim();
 if(name.length>80)throw Error(t('InvalidCheck'));
 let entry;
 if(kind==='bonus'){
  const bonus=Number(values.bonus);
  if(!Object.hasOwn(branches,branch)||!ATTRIBUTES.includes(attribute)||!Number.isInteger(bonus)||!bonus||Math.abs(bonus)>6)throw Error(t('InvalidCheck'));
  entry={kind,trigger,target,branch,attribute,bonus};
 }else{
  const distance=Number(values.distance);
  if(kind!=='status'||!statuses.some(s=>s.id===status)||!Number.isFinite(distance)||distance<0||distance>100)throw Error(t('InvalidCheck'));
  entry={kind,trigger,target,status,distance};
 }
 const next=[...configuredEffects(item)];
 if(index===undefined)next.push({...entry,name});else if(next[index]===entries[index]&&next[index])next[index]={...entry,name};else return;
 await item.update({'system.configuredEffects':next});
}

export function configuredEffectViews(item){
 return configuredEffects(item).map((entry,index)=>({
  index,name:entry.name,trigger:t(entry.trigger==='prepared'?'Prepared':'ApplyConfiguredEffect'),
  label:entry.kind==='bonus'?`${t(entry.attribute)} · ${t(branches[entry.branch])} ${entry.bonus>0?'+':''}${entry.bonus}`:
   game.i18n.localize(statusDefinitions().find(status=>status.id===entry.status)?.name??entry.status)
 }));
}

export function registerPreparedEffects(){
 const pending=new Map();
 function schedule(item,userId,deleted=false){
  if(userId!==game.user.id||!item.actor?.isOwner)return;
  const key=item.uuid;
  const work=(pending.get(key)??Promise.resolve()).catch(()=>{}).then(()=>{
   const entries=!deleted&&item.system.prepared?configuredEffects(item).filter(entry=>entry.trigger==='prepared'):[];
   return syncConfiguredEffects(item,item.actor,entries,'prepared');
  });
  pending.set(key,work);
  work.catch(error=>ui.notifications.error(error.message)).finally(()=>{if(pending.get(key)===work)pending.delete(key);});
 }
 Hooks.on('createItem',(item,_options,userId)=>schedule(item,userId));
 Hooks.on('updateItem',(item,changes,_options,userId)=>{
  if(changes.system&&['configuredEffects','prepared'].some(key=>Object.hasOwn(changes.system,key)))schedule(item,userId);
 });
 Hooks.on('deleteItem',(item,_options,userId)=>schedule(item,userId,true));
}
