import {describe,expect,it} from 'vitest';
import {maskAlpha,personShare} from './cutout';
describe('studio cutout mask',()=>{
 it('turns confidence into a soft edge',()=>{const a=maskAlpha(new Float32Array([0,.5,.65,.8,1]));expect([a[3],a[7],a[15],a[19]]).toEqual([0,0,255,255]);expect(Math.abs(a[11]-128)).toBeLessThan(3);});
 it('measures how much of the photo is the player',()=>{expect(personShare(new Float32Array([.9,.9,.1,.1]))).toBe(.5);expect(personShare(new Float32Array([]))).toBe(0);});
});
import {alphaBox} from './coverCrop';
describe('cutout trim',()=>{it('boxes the player with padding',()=>{const w=100,h=100,a=new Uint8ClampedArray(w*h*4);for(let y=40;y<60;y++)for(let x=30;x<50;x++)a[(y*w+x)*4+3]=255;expect(alphaBox(a,w,h)).toEqual({x:27,y:37,w:26,h:26});expect(alphaBox(new Uint8ClampedArray(16),2,2)).toEqual({x:0,y:0,w:2,h:2});});});
