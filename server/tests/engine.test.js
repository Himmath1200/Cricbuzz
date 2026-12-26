import { describe, expect, it } from 'vitest';
import { nextDelivery, overs, runRate, seededRandom, weightedOutcome } from '../src/simulator/engine.js';

const state={innings:1,runs:0,wickets:0,legalBalls:5,striker:0,partnership:0,batters:['A','B'],lineup:['A','B','C'],batterIndex:0,bowlers:['X','Y']};
describe('cricket engine',()=>{
 it('formats legal balls as cricket overs',()=>expect(overs(43)).toBe('7.1'));
 it('counts extras on an illegal delivery without consuming a legal ball',()=>{const next=nextDelivery(state,{legal:false,batRuns:0,extras:1},1);expect(next.legalBalls).toBe(5);expect(next.runs).toBe(1);});
 it('rotates strike on runs and at the end of an over',()=>{const next=nextDelivery(state,{legal:true,batRuns:1,extras:0},1);expect(next.legalBalls).toBe(6);expect(next.striker).toBe(1);expect(next.bowlerIndex).toBe(1);});
 it('introduces the next batter after a wicket and tracks the last wicket',()=>{const next=nextDelivery(state,{legal:true,batRuns:0,extras:0,wicket:true,wicketType:'bowled'},1);expect(next.wickets).toBe(1);expect(next.batters[0]).toBe('C');expect(next.lastWicket.batter).toBe('A');});
 it('calculates run rates using legal deliveries',()=>expect(runRate(10,6)).toBe(10));
 it('supports deterministic weighted outcomes',()=>{const random=seededRandom(42);expect(weightedOutcome(random)).toEqual(weightedOutcome(seededRandom(42)));});
});
