import {describe,expect,it} from 'vitest';
import type {OfficialMatch} from '../../club/playerStudio';
import type {Rally} from '../arena/rallies';
import {eventChapters,featuredMoment,matchMoment,replayScore,scoringRun,studioScore,turningPoint} from './studioMoments';
const match:OfficialMatch={id:'one',tournamentId:'event',tournament:'Cedar Open',club:'Cedar',kind:'singles',stage:'pool',playedOn:'2026-11-28',format:{pointsTo:11,bestOf:1,scoring:'rally'},games:[{a:2,b:11}],winner:'B',mySide:'B',me:'p',sideA:[{id:'other',name:'Rowan Sample'}],sideB:[{id:'p',name:'Alex Sample'}]};
const rally=(winner:'A'|'B',outcome:Rally['outcome']='point',n=1):Rally=>({n,winner,outcome,before:'0-0',after:'0-0',serverNo:null,serverTeam:null});
describe('Studio moments use recorded history and explicit format scope',()=>{
 it('keeps the player perspective when the player is on side B',()=>{expect(studioScore(match)).toBe('11–2');expect(replayScore([rally('A'),rally('B'),rally('B')],3,'B')).toBe('2–1');});
 it('does not turn final scores into made-up rally sequences or runs',()=>{const moment=matchMoment(match);expect(moment.rallies).toEqual([]);expect(moment.run).toBe(0);expect(moment.line).toContain('Won 11–2');});
 it('counts only scoring points, preserving the distinction from serve handoffs',()=>{const r=[rally('B'),rally('A','side_out'),rally('B'),rally('A'),rally('B')];expect(scoringRun(r,'B')).toBe(2);expect(replayScore(r,3,'B')).toBe('2–0');});
 it('separates singles and doubles editions from the same event',()=>{const all=[match,{...match,id:'double',kind:'doubles' as const,mySide:'A' as const}];expect(eventChapters(all)).toHaveLength(2);expect(featuredMoment(all,'singles')?.match.id).toBe('one');expect(featuredMoment(all,'doubles')?.match.id).toBe('double');});
 it('turning-point navigation uses the deepest recorded deficit in player order',()=>{expect(turningPoint([rally('A'),rally('A'),rally('B')],'B')).toBe(2);});
});
