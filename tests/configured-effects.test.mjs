import test from 'node:test';
import assert from 'node:assert/strict';
import {configuredEffectData,syncConfiguredEffects} from '../system/scripts/configured-effects.mjs';
import {statusVisionRanges} from '../system/scripts/status-vision.mjs';

const item={uuid:'Actor.test.Item.test',name:'Equipment'};
const entries=[
 {kind:'bonus',branch:'attack',attribute:'combat',bonus:1},
 {kind:'bonus',branch:'defense',attribute:'combat',bonus:-1},
 {kind:'status',status:'blindsight',distance:2}
];

test('independent bonuses and a status coexist, and unpreparing removes only the prepared effect',async()=>{
 const data=configuredEffectData(item,entries,'prepared');
 assert.deepEqual(data.system.changes.map(({key,value})=>[key,value]),[['system.attackBonuses.combat',1],['system.defenseBonuses.combat',-1]]);
 assert.deepEqual(data.statuses,['blindsight']);
 const removed=[];
 const effect=trigger=>({origin:item.uuid,getFlag:()=>trigger,delete:async()=>removed.push(trigger)});
 const actor={effects:[effect('action'),effect('prepared')]};
 await syncConfiguredEffects(item,actor,[],'prepared');
 assert.deepEqual(removed,['prepared']);
});

test('vision distance follows current Attention, strongest effect and the catalog default',()=>{
 const effect=(factor,disabled=false)=>({disabled,statuses:new Set(['blindsight']),getFlag:()=>({blindsight:factor})});
 const actor={system:{attributes:{attention:3}},statuses:new Set(['blindsight','darkvision']),effects:[effect(1),effect(2),effect(9,true)]};
 const catalog=[{getFlag:()=> 'darkvision',system:{visionDistanceFactor:4}}];
 assert.deepEqual(statusVisionRanges(actor,catalog),{darkvision:12,blindsight:6});
 actor.system.attributes.attention=2;
 assert.deepEqual(statusVisionRanges(actor,catalog),{darkvision:8,blindsight:4});
 actor.statuses.delete('blindsight');
 assert.deepEqual(statusVisionRanges(actor,catalog),{darkvision:8});
});
