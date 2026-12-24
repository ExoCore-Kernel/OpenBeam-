"""Offline check for both Lua modules using small host substitutes. Requires lupa."""
from pathlib import Path
from lupa import LuaRuntime
root=Path(__file__).resolve().parent.parent
L=LuaRuntime(unpack_returned_tuples=True)
L.execute("""
local fake = {}
function fake:getID() return 88 end
function fake:getField() return "vehicles/supercar/config.pc" end
function fake:getJBeamFilename() return "supercar" end
function fake:queueLuaCommand(s) cmd=s end
be={getPlayerVehicle=function()return fake end}
FS={fileExists=function()return true end,directoryExists=function()return true end}
core_vehicles={spawnNewVehicle=function(name,settings) return name,settings.config end}
log=function()end
jsonReadFile=function()return {model='supercar',pc='config.pc'}end
jsonWriteFile=function(n,o) saved=o return true end
jsonEncode=function(r) last=r return "record" end
jsonDecode=function()return last end
local vec={x=1,y=2,z=3,length=function()return 4 end}
obj={getID=fake.getID,getNodeCount=function()return 2 end,getBeamCount=function()return 1 end,
  getVelocity=function()return vec end,getPosition=function()return vec end,
  getNodePosition=function()return vec end,beamIsBroken=function()return false end,
  queueGameEngineLua=function(_,s) response=s end}
electrics={values={rpm=3000,gearIndex=2}}
v={data={nodes={[0]={name="a"},[1]={name="b"}},beams={[0]={id1=0,id2=1}}}}
extensions={load=function()end}
""")
for name in ('driveLab','driveLabVehicle'):
    L.globals().extensions[name]=L.execute((root/'game'/(name+'.lua')).read_text())
L.execute("""
local ge=extensions.driveLab
local name,path=ge.spawn()
assert(name=="supercar" and path=="vehicles/supercar/config.pc")
ge.controls(1,.5,0,0)
assert(cmd:find("steering"))
ge.record(.5,12)
for i=1,5 do ge.onUpdate(.1,.1) assert(load(cmd))() assert(load(response))() end
assert(saved and saved.frames[1].rpm==3000 and saved.links[1][2]==1 and #saved.frames==5)
""")
print("PASS Lua spawn, input, node and beam capture, telemetry, save with simulated game callbacks")
