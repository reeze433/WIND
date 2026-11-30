const memory=new Map();
export function dialogChoices(dialog){
 return memory.get(dialog)??{};
}
export function rememberChoices(dialog,values,fields){
 memory.set(dialog,Object.fromEntries(fields.filter(key=>typeof values[key]==='string').map(key=>[key,values[key]])));
}
