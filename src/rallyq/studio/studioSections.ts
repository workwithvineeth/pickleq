export type StudioSection='home'|'events'|'practice'|'club'|'sharing';
/** Old saved links remain useful after the four-tab Studio replaces the six feature tabs. */
export function studioSection(section=''):StudioSection{
 if(section==='sharing'||section.includes('privacy'))return'sharing';
 if(section==='club')return'club';
 if(/^(events|matches|stats)(\.|$)/.test(section))return'events';
 if(/^(practice|log|train|coach|diary|goals|compare)(\.|$)/.test(section))return'practice';
 return'home';
}
/** Extract a prototype feature while retaining its nested form conditions and exact field bindings. */
export function studioFeatureSource(source:string,feature:string){
 const open=`<sc-if value="{{is.${feature}}}"`;const start=source.indexOf(open);if(start<0)throw new Error('Missing Studio feature '+feature);
 const content=start+source.slice(start).indexOf('>')+1;let depth=1;const tags=/<\/?sc-if\b[^>]*>/g;tags.lastIndex=content;
 for(let match=tags.exec(source);match;match=tags.exec(source)){depth+=match[0].startsWith('</')?-1:1;if(depth===0)return'<x-dc><div class="{{rqCls}}"><section class="studio-legacy-panel">'+source.slice(content,match.index)+'</section></div></x-dc>';}
 throw new Error('Unclosed Studio feature '+feature);
}
