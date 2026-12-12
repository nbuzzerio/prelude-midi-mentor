import { afterEach, describe, expect, it, vi } from "vitest";
import { initial, type Setup } from "./exercise";
import { archive, readCalibration, recover, save, saveCalibration } from "./history";
import { eventLimit, prepare, recorder, type PerformanceRecord } from "./performance";
import { claimInput } from "./pulse";

const input = { id:"piano", name:"Studio" };
function message(sequence: number, bytes: number[], source: number | null = sequence * 100) {
  return { provenance:"browser-midi-message", sequence, input, dataStatus:"available", bytes, sourceTimeStampMs:source, receivedAtMs:sequence*100 } as const;
}
const make = (overrides: Partial<Setup> = {}) => prepare({...initial, ...overrides},input,null,{held:new Set(),pedals:new Set()},50,null);
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear(); });

describe("transport and local history", () => {
  it("uses the corrected audio boundary for preparation, including the full 50 ms anticipation window", () => {
    const c = recorder(input, 0, new Set([48]), new Set([0]));
    c.receive(message(1,[128,48,0],85), -45);
    c.receive(message(2,[176,64,0],185), -40);
    c.receive(message(3,[145,48,72],289), -40);
    c.receive(message(4,[144,48,74],390), -40);
    c.receive(message(5,[129,48,0]), 50);
    c.receive(message(6,[144,48,0]), 140);
    c.receive(message(7,[144,48,76]), 155);
    c.receive(message(8,[128,48,0]), 300);
    expect(c.details()).toEqual({held:[176],pedalDown:false,pedal:false,unmatched:0});
    expect(c.evidence.map(e=>e.at)).toEqual([-50,50,140,155,300]);
    expect(c.attacks.map(a=>a.release)).toEqual([140,300]);
  });
  it("tracks late count-in and pedal events without credit, then withholds timing on stale or regressing onsets", () => {
    const c = recorder(input, 0, new Set());
    c.receive(message(1,[144,48,80],25), 20);
    c.receive(message(2,[177,64,127]), -80);
    c.receive(message(3,[176,64,0]), -70);
    c.receive(message(4,[128,48,0]), -45);
    c.receive(message(5,[144,48,80]), 0);
    c.receive(message(6,[144,50,80],501), 190);
    c.receive(message(7,[144,52,80]), 180);
    c.receive(message(8,[144,53,80]), 180);
    expect(c.details()).toMatchObject({held:[48],pedalDown:true,unmatched:0});
    expect(c.attacks.map(a=>a.reliable)).toEqual([true,false,false,false]);
  });
  it("distinguishes traversal from accuracy after a wrong pitch", () => {
    const t = make();
    t.prescription.pitches.forEach((midi,i)=>t.capture.receive(message(i+1,[144,i===1 ? 51 : midi,72])));
    const record = t.finish("Finished");
    expect(record.completed).toBe(true);
    expect(record.result.rows[1]).toMatchObject({pitch:"wrong",dynamic:"within"});
  });
  it("pairs note-off and zero velocity without using pedal as key evidence", () => {
    const t = make({articulation:"Legato"});
    [[144,48,52],[176,64,127],[144,50,62],[128,48,50],[144,50,0],[176,64,0],[128,47,0]]
      .forEach((bytes,i)=>t.capture.receive(message(i+1,bytes)));
    const r = t.finish("Stopped");
    expect(r.attacks.map(a=>a.release)).toEqual([350,450]);
    expect(r.result.rows[0].ratio).toBe(1.5);
    expect(r.result.rows[1].ratio).toBeNull();
    expect(r).toMatchObject({pedal:true,unmatched:1,completed:false});
  });
  it("excludes ambiguous repeated attacks, missing releases and wrong channels", () => {
    const t = make();
    [[144,48,64],[144,48,65],[128,48,0],[128,48,0],[144,50,55],[129,50,0],[144,52,77]]
      .forEach((b,i)=>t.capture.receive(message(i+1,b)));
    expect(t.capture.attacks.slice(0,2).every(a=>a.ambiguous)).toBe(true);
    expect(t.report().rows.every(row=>row.ratio===null)).toBe(true);
    expect(t.finish("Input disconnected").unmatched).toBe(1);
  });
  it("ignores pre-start events, replays, malformed bytes, count-in and a different input", () => {
    const c = recorder(input,150,new Set([60]));
    const play = [144,60,64];
    c.receive(message(1,play));
    c.receive(message(2,play,149));
    c.receive({...message(3,play),input:{...input,id:"other"}});
    c.receive(message(4,[144,60,255]));
    c.receive(message(5,play),-100);
    c.receive(message(6,play,null));
    c.receive(message(6,play));
    expect(c.attacks).toEqual([{midi:60,velocity:64,at:450,reliable:false,ambiguous:true}]);
  });
  it("does not inherit a queued pre-restart attack in the new take", () => {
    const c = recorder(input, 150, new Set());
    c.receive(message(2,[144,48,50],149));
    c.receive(message(3,[144,48,61]));
    c.receive(message(4,[128,48,0]));
    expect(c.details().held).toEqual([]);
    expect(c.attacks).toMatchObject([{midi:48,velocity:61,release:250}]);
  });
  it("preserves each timed attack on the scheduled audio clock", () => {
    const c = recorder(input,100,new Set());
    c.receive(message(2,[144,60,44],185),105);
    c.receive(message(3,[144,62,60],205),180);
    expect(c.attacks.map(a=>[a.at,a.reliable])).toEqual([[90,true],[180,false]]);
  });
  it("bounds control traffic", () => {
    const c = recorder(input,0,new Set());
    for (let i=1;i<=eventLimit;i++) c.receive(message(i,[176,64,0]));
    expect(c.receive(message(eventLimit+1,[144,60,80]))).toBe("full");
    expect(c.evidence).toHaveLength(eventLimit);
  });
  it("requires both traversal and explicit Finish, and holds a frozen performance identity", () => {
    const t = make();
    t.prescription.pitches.forEach((midi,i)=>t.capture.receive(message(i+1,[144,midi,70])));
    expect(t.finish("Finished").completed).toBe(true);
    expect(t.finish("Stopped").completed).toBe(false);
    expect(t.finish("Restarted").id).toBe(t.finish("Stopped").id);
    expect(make().finish("Finished").completed).toBe(false);
  });
  it("saves personalized anchors per port", () => {
    saveCalibration({input:"piano",date:1,soft:30,medium:60,loud:100});
    expect(readCalibration("piano")?.medium).toBe(60);
    expect(readCalibration("other")).toBeNull();
  });
  it("keeps the saved calibration and objectives through retry and subsequent recalibration", async () => {
    const calibration = {input:"piano",date:1,soft:22,medium:60,loud:92};
    const t = prepare({...initial,dynamic:"rise"},input,calibration,{held:new Set(),pedals:new Set()},0,null);
    t.capture.receive(message(1,[144,48,72]));
    const record = t.finish("Stopped");
    const put = vi.spyOn(archive,"put").mockRejectedValueOnce(Error("quota")).mockResolvedValue(undefined);
    await save(record);
    saveCalibration({...calibration,medium:70});
    expect(await recover()).toBe("saved");
    expect(put.mock.calls[1][0].prescription).toEqual(record.prescription);
    expect(put.mock.calls[1][0].prescription.calibration?.medium).toBe(60);
  });
  it("rejects malformed pending evidence and never replaces the in-memory take with a conflicting copy", async () => {
    const put = vi.spyOn(archive,"put").mockRejectedValueOnce(Error("quota")).mockResolvedValue(undefined);
    const t = make();
    t.capture.receive(message(1,[144,48,72]));
    const record = t.finish("Left practice");
    const key = "prelude-technique-v1-pending-" + record.id;
    await save(record);
    const conflict = JSON.stringify({...record,reason:"Stopped"});
    localStorage.setItem(key,conflict);
    expect(await recover()).toBe("unreadable");
    expect(put.mock.calls[1][0]).toEqual(record);
    expect(localStorage.getItem(key)).toBe(conflict);
    for (const invalid of [{reason:{}},{attacks:[null]},{held:[-1]},{evidence:[{}]},
      {result:{...record.result,rows:[{...record.result.rows[0],dynamic:{}}]}},
      {prescription:{...record.prescription,assessed:false}}]) {
      localStorage.setItem(key, JSON.stringify({...record,...invalid}));
      expect(await recover()).toBe("unreadable");
    }
    expect(put).toHaveBeenCalledTimes(2);
  });
  it("recovers failed concurrent saves without replacing a sibling or duplicating a take", async () => {
    const records = new Map<string,PerformanceRecord>();
    const put = vi.spyOn(archive,"put").mockRejectedValue(Error("quota"));
    const a = make().finish("Stopped");
    const b = make().finish("Restarted");
    expect(await Promise.all([save(a),save(b)])).toEqual(["pending","pending"]);
    expect(localStorage.length).toBe(2);
    put.mockImplementation(async r => { records.set(r.id,r); });
    expect(await recover()).toBe("saved");
    await save(a);
    expect(records.size).toBe(2);
    expect(localStorage.length).toBe(0);
    expect(records.get(a.id)).toEqual(a);
  });
  it("reports failed recovery storage and keeps an in-memory retry", async () => {
    const put = vi.spyOn(archive,"put").mockRejectedValue(Error("quota"));
    const write = vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw Error("quota");});
    expect(await save(make().finish("Left practice"))).toBe("memory");
    write.mockRestore();
    put.mockResolvedValue(undefined);
    expect(await recover()).toBe("saved");
    expect(put).toHaveBeenCalledTimes(2);
  });
  it("refuses a competing capture for the same input", async () => {
    vi.stubGlobal("navigator",{locks:{request:async (_:string,options:LockOptions,cb:(v:null)=>void)=>{
      expect(options.ifAvailable).toBe(true); cb(null);
    }}});
    await expect(claimInput("piano")).rejects.toThrow("another");
  });
  it.each(["scale","crawl"] as const)("measures every prefix of an extended %s", family => {
    const t = make({family, register:2, octaves:4, shifts:21});
    const durations:number[]=[];
    for (const [i,midi] of t.prescription.pitches.entries()) {
      t.capture.receive(message(i+1,[144,midi,72]));
      const before = performance.now();
      const r = t.report();
      durations.push(performance.now()-before);
      expect(r.end).toBe(i+1);
    }
    durations.sort((a,b)=>a-b);
    console.info(family, durations.length, "attacks, p95 ms", durations[Math.floor(durations.length*0.95)].toFixed(3));
    expect(t.finish("Finished").result.rows.every(row=>row.pitch==="correct")).toBe(true);
  });
});
