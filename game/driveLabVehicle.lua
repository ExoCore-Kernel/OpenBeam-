-- Vehicle Lua. Only reads values already computed by the running vehicle.
local M={}
function M.sample(run,t,includeLayout)
  local pos,vel=obj:getPosition(),obj:getVelocity()
  local values=electrics and electrics.values or {}
  local r={t=t,origin={pos.x,pos.y,pos.z},p={},broken={},speed=vel:length()*3.6,
           rpm=values.rpm or 0,gear=values.gearIndex or 0,wheels={}}
  local data=v and v.data or {}
  if includeLayout then r.links={} r.names={} end
  for i=0,obj:getNodeCount()-1 do
    local q=obj:getNodePosition(i)
    local n=#r.p
    r.p[n+1],r.p[n+2],r.p[n+3]=q.x,q.y,q.z
    if includeLayout then
      local node=data.nodes and data.nodes[i]
      r.names[i+1]=node and node.name or ("node_"..i)
    end
  end
  for i=0,obj:getBeamCount()-1 do
    if obj:beamIsBroken(i) then r.broken[#r.broken+1]=i end
    if includeLayout then
      local b=data.beams and data.beams[i]
      if b and b.id1 and b.id2 then r.links[#r.links+1]={b.id1,b.id2,i} end
    end
  end
  for _,w in pairs(wheels and wheels.wheels or {}) do
    r.wheels[#r.wheels+1]={name=w.name or "",omega=w.angularVelocity or 0,
        brake=w.brakingTorque or 0,drive=w.propulsionTorque or 0,load=w.downForce or 0}
  end
  obj:queueGameEngineLua(string.format("extensions.driveLab.receive(%d,%d,%q)",obj:getID(),run,jsonEncode(r)))
end
return M
