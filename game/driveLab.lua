-- Game Engine Lua. Explicit commands only, no change on load.
local M = {}
local recording, elapsed, nextFrame, requested, deadline
local function component(s)
  return type(s) == "string" and #s > 0 and not s:find("[/\\:%c]") and not s:find("..",1,true)
end
function M.spawn(model, pc)
  if not model then
    local settings = jsonReadFile("/settings/driveLabSelection.json")
    assert(settings and settings.model, "Specify a model or use a DriveLab selection ZIP")
    model,pc = settings.model,settings.pc
  end
  assert(component(model),"Invalid vehicle folder")
  local opt = {}
  if pc and pc ~= "" then
    assert(component(pc),"Expected just the configuration filename")
    if pc:sub(-3):lower() ~= ".pc" then pc = pc .. ".pc" end
    opt.config = "vehicles/" .. model .. "/" .. pc
    assert(FS:fileExists("/"..opt.config) or FS:fileExists(opt.config),
      "Configuration not mounted. Enable the original vehicle mod and its dependencies.")
  end
  assert(FS:directoryExists("/vehicles/"..model) or FS:directoryExists("vehicles/"..model),"Vehicle not mounted")
  return core_vehicles.spawnNewVehicle(model, opt)
end
local function current()
  return assert(be:getPlayerVehicle(0),"Select a vehicle in freeroam first")
end
function M.controls(throttle,steering,brake,handbrake)
  local function bound(x,low) return math.min(1,math.max(low,tonumber(x) or 0)) end
  current():queueLuaCommand(string.format(
    "input.event('throttle',%.7f,1) input.event('steering',%.7f,1) input.event('brake',%.7f,1) input.event('parkingbrake',%.7f,1)",
    bound(throttle,0),bound(steering,-1),bound(brake,0),bound(handbrake,0)))
end
function M.release() M.controls(0,0,0,0) end
local serial=0
function M.record(seconds, rate)
  assert(not recording, "Already recording")
  local v=current()
  serial=serial+1
  local id=v:getID()
  recording={format="DriveLabCapture1",car=id,run=serial,frames={},model=v:getJBeamFilename(),config=v:getField("partConfig","")}
  elapsed, nextFrame, requested, deadline=0,0,false,0
  recording.duration=math.max(.1,math.min(15,tonumber(seconds) or 5))
  recording.rate=math.max(1,math.min(30,tonumber(rate) or 15))
  v:queueLuaCommand("extensions.load('driveLabVehicle')")
  log("I","driveLab","Recording the selected player vehicle")
end
function M.stop()
  if not recording then return end
  local r=recording
  recording=nil
  if #r.frames==0 then log("E","driveLab","No samples returned. Check the vehicle Lua log.") return end
  local name=string.format("/driveLab-%d-%d.json",os.time(),r.run)
  if jsonWriteFile(name,r,false)==false then
    log("E","driveLab","Could not write "..name)
  else log("I","driveLab","Saved "..#r.frames.." frames to "..name) end
end
function M.receive(id,run,raw)
  if not recording or recording.car~=id or recording.run~=run then return end
  local frame=jsonDecode(raw)
  if not frame or not frame.p then M.stop() return end
  if frame.links then recording.links=frame.links frame.links=nil end
  if frame.names then recording.names=frame.names frame.names=nil end
  recording.frames[#recording.frames+1]=frame
  requested=false
  if elapsed>=recording.duration or #recording.frames>=450 then M.stop() end
end
function M.onUpdate(dtReal,dtSim)
  if not recording then return end
  local v=be:getPlayerVehicle(0)
  if not v or v:getID()~=recording.car then M.stop() return end
  elapsed=elapsed+math.max(0,dtSim or 0)
  if requested then
    deadline=deadline+(dtReal or 0)
    if deadline>3 then log("E","driveLab","Vehicle sample timed out") M.stop() end
    return
  end
  if elapsed>=nextFrame then
    deadline=0
    requested=true
    nextFrame=elapsed+1/recording.rate
    v:queueLuaCommand(string.format("extensions.driveLabVehicle.sample(%d,%.9f,%s)",recording.run,elapsed,tostring(#recording.frames==0)))
  end
end
M.onExtensionUnloaded=M.stop
return M
