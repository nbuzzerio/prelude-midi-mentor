import { describe, expect, it } from "vitest";
import { align, maxAttacks } from "./alignment";
import { assess, calibrate, envelope, type Attack, type Objectives, type Prescription } from "./assessment";

const objectives: Objectives = {dynamic:"mf", velocity:true, rhythm:true, articulation:"Legato", from:"pp", to:"ff"};
const pitches = [60,62,64,65,67,65,64,62,60];
const positions = [0,0.25,0.5,0.75,1,0.75,0.5,0.25,0];
const p: Prescription = {pitches, targets:envelope(objectives,positions,null), objectives, calibration:null, intervalMs:null, assessed:true};
function play(notes = pitches, gap = 300, ratio = 1): Attack[] {
  return notes.map((midi, i) => ({midi, velocity:72, at:i*gap, reliable:true, release:(i+ratio)*gap}));
}

describe("continuous alignment", () => {
  it("keeps a provisional cursor but waits for evidence across equally good prefixes", () => {
    const fragment = [60,62,65];
    const result = assess({...p, intervalMs:300}, play(fragment));
    expect(result.end).toBe(4);
    expect(result.rows[2]).toMatchObject({pitch:"uncertain",steady:"unknown",dynamic:"unknown",rhythm:"unknown"});
    expect(result.rows[1].ratio).toBeNull();
    const continued = assess(p, play([...fragment,67,65]));
    expect(continued.rows[2]).toMatchObject({index:3,pitch:"correct",dynamic:"within"});
    expect(continued.end).toBe(6);
  });
  it("scores touch independently on a confirmed substitution and bounds a partial trend by the last reached note", () => {
    const notes = play([60,61,64,65,67,65,64,62]);
    const settings = {...objectives,dynamic:"fall"} as const;
    const targets = envelope(settings,positions,null);
    const result = assess({...p,objectives:settings,targets},notes.map((a,i)=>({...a,velocity:targets[i]!})));
    expect(result.rows[1]).toMatchObject({pitch:"wrong",dynamic:"within"});
    expect(result.end).toBe(8);
    expect(result.changes).toMatchObject([{first:0,last:7,direction:"falling"}]);
  });
  it("credits a complete run and leaves an interrupted suffix unobserved", () => {
    expect(assess(p,play()).rows.every(r => r.pitch === "correct")).toBe(true);
    expect(assess(p,play().slice(0,4)).end).toBe(4);
    expect(assess(p,[])).toEqual({end:0,rows:[],changes:[]});
  });
  it.each([
    [[60,61,64,65,67,65,64,62,60], "wrong",1],
    [[60,61,62,64,65,67,65,64,62,60], "extra",1],
    [[60,64,65,67,65,64,62,60], "correct",1],
    [[60,62,64,65,67,67,65,64,62,60],"uncertain",4],
  ] as const)("recovers after %j", (input, outcome, index) => {
    const result = assess(p, play([...input]));
    expect(result.rows[index].pitch).toBe(outcome);
    expect(result.end).toBe(9);
    expect(result.rows.slice(-3).map(r => r.index)).toEqual([6,7,8]);
    expect(result.rows.slice(-3).every(r => r.pitch === "correct")).toBe(true);
    if (outcome === "uncertain") expect(result.rows[index].dynamic).toBe("unknown");
    if (input.length === 8) expect(result.rows[0].ratio).toBeNull();
  });
  it("bounds work and suppresses every score for unassessed practice", () => {
    expect(() => align(pitches,Array(maxAttacks+1).fill(60))).toThrow(RangeError);
    expect(assess({...p,assessed:false},play())).toEqual({end:9,rows:[],changes:[]});
  });
});
describe("independent evidence", () => {
  it("tolerates local variation and follows the target, including descending first", () => {
    const target = (dynamic: Objectives["dynamic"]) => envelope({...objectives,dynamic},positions,null);
    expect(target("rise")).toEqual([...target("fall")].reverse());
    expect(target("arch")).toEqual(target("contour"));
    expect(envelope({...objectives,dynamic:"contour"},positions.map(x=>1-x),null)).toEqual(target("valley"));
    expect(target("stairs")).toEqual([30,30,44,58,58,72,86,86,100]);
    expect(target("alternate")).toEqual([30,30,30,30,100,100,100,100,30]);
    for (const dynamic of ["rise","fall","arch","valley","stairs","alternate"] as const) {
      const targets = target(dynamic);
      const a = play().map((note,i)=>({...note,velocity:targets[i]! + (i % 2 ? 3 : -3)}));
      const result = assess({...p,targets},a);
      expect(result.rows.every(r=>r.dynamic==="within")).toBe(true);
      expect(result.rows.slice(2).every(r=>r.steady==="within")).toBe(true);
    }
  });
  it("distinguishes a flat phrase inside overlapping level bands from a genuine rise", () => {
    const settings = { ...objectives, dynamic:"rise", from:"mp", to:"mf" } as const;
    const targets = envelope(settings,positions,null);
    const notes = play().map(a => ({...a,velocity:65}));
    const flat = assess({...p,targets,objectives:settings},notes);
    expect(flat.rows.every(row => row.dynamic === "within")).toBe(true);
    expect(flat.changes).toMatchObject([{direction:"level",observed:0}]);
    const rising = notes.map((a,i) => ({...a,velocity:targets[i]!}));
    expect(assess({...p,targets},rising).changes[0].direction).toBe("rising");
    expect(assess({...p,targets},rising.slice(0,5)).changes).toEqual([]);
    const arch = [...targets,...targets.slice(0,-1).reverse()];
    const phrase = [...rising,...rising.slice(0,-1).reverse()];
    expect(assess({...p,targets:arch,pitches:phrase.map(a=>a.midi)},phrase).changes.map(t=>t.direction)).toEqual(["rising","falling"]);
  });
  it("anchors personalized targets to comfortable medians, rejecting ambiguous calibration", () => {
    const c = calibrate("piano",1,[1,21,20,64,60,63,96,98,127]);
    expect(c).toEqual({input:"piano",date:1,soft:20,medium:63,loud:98});
    expect(envelope({...objectives,dynamic:"rise"},[0,0.5,1],c)).toEqual([20,63,98]);
    for (const bad of [[],Array(9).fill(75),[0,2,3,10,11,12,80,90,99],[20,20,20,27,27,27,91,92,93]])
      expect(calibrate("x",0,bad)).toBeNull();
  });
  it("measures connection and separation in fractions at very different tempos", () => {
    for (const gap of [90,1000]) {
      const legato = assess(p,play(pitches,gap,1.08));
      expect(legato.rows.slice(0,-1).every(r=>r.articulation==="within")).toBe(true);
      expect(legato.rows.at(-1)?.articulation).toBe("unknown");
      const staccato = assess({...p,objectives:{...objectives,articulation:"Staccato"}},play(pitches,gap,0.35));
      expect(staccato.rows[0].articulation).toBe("within");
      expect(staccato.rows[0].ratio).toBeCloseTo(0.35);
    }
  });
  it("keeps correct pitch through erratic velocity, late onsets and short releases", () => {
    const notes = play();
    notes[4] = {...notes[4], at:1310, release:1330, velocity:10};
    expect(assess(p,notes).rows[4]).toMatchObject({pitch:"correct",steady:"outside",dynamic:"outside",articulation:"outside",rhythm:"outside"});
    expect(assess(p,notes).end).toBe(pitches.length);
    expect(assess(p,notes).rows[7]).toMatchObject({steady:"within",rhythm:"within"});
  });
  it("distinguishes evolving pace, pauses, missing releases and unreliable clocks", () => {
    const gradual = play().map((a,i)=>({...a,at:i*300 + 3*i*i}));
    expect(assess(p,gradual).rows.slice(3).every(r=>r.rhythm==="within")).toBe(true);
    const a = play();
    delete a[0].release;
    a[4].reliable=false;
    a[8].at+=2000;
    const result = assess(p,a);
    expect(result.rows[0].ratio).toBeNull();
    expect(result.rows[4]).toMatchObject({rhythm:"unknown",dynamic:"within",articulation:"unknown"});
    expect(result.rows[5].rhythm).toBe("unknown");
    expect(result.rows[8].pause).toBe(true);
    expect(assess({...p,intervalMs:300},a).rows[5].rhythm).toBe("within");
    expect(assess({...p,intervalMs:150},a).rows[2].offset).toBe(300);
  });
});
