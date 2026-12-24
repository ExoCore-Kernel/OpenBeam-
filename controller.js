'use strict';
// This VM is used only when a user explicitly loads their own controller.
// ZIP scripts are never executed. Only text and a small numeric API cross the boundary.
const lua=require('fengari/src/lua.js'), lib=require('fengari/src/lauxlib.js');
const {to_luastring:S,to_jsstring:J}=require('fengari/src/fengaricore.js');
function controller(code){
  if(code.length>65536)throw Error('Use a controller under 64 KiB');
  const L=lib.luaL_newstate();
  for(const [key,open] of [['_G',require('fengari/src/lbaselib.js').luaopen_base],['math',require('fengari/src/lmathlib.js').luaopen_math]]){
    lib.luaL_requiref(L,S(key),open,1);lua.lua_pop(L,1);
  }
  for(const key of ['load','dofile','loadfile','print','collectgarbage','pcall','xpcall','setmetatable','getmetatable','rawget','rawset']){
    lua.lua_pushnil(L);lua.lua_setglobal(L,S(key));
  }
  const err=()=>{let msg=lua.lua_tostring(L,-1);throw Error(msg?J(msg):'Lua controller error')};
  function limit(){lua.lua_sethook(L,ls=>lib.luaL_error(ls,S('Controller instruction limit')),lua.LUA_MASKCOUNT,40000)}
  limit();let bytes=S(code);
  if(lib.luaL_loadbufferx(L,bytes,bytes.length,S('driver.lua'),S('t'))||lua.lua_pcall(L,0,1,0))err();
  if(lua.lua_istable(L,-1))lua.lua_getfield(L,-1,S('update'));
  else if(!lua.lua_isfunction(L,-1))lua.lua_getglobal(L,S('update'));
  if(!lua.lua_isfunction(L,-1))throw Error('Return a function or define update(dt, car, input)');
  const table=data=>{
    lua.lua_newtable(L);
    for(const [k,v] of Object.entries(data)){lua.lua_pushnumber(L,+v);lua.lua_setfield(L,-2,S(k))}
  };
  return (dt,sim,input)=>{
    let s=sim.status();
    lua.lua_pushvalue(L,-1);lua.lua_pushnumber(L,dt);
    table({time:s[0],x:s[1],y:s[2],z:s[3],vx:s[4],vy:s[5],vz:s[6],speed:s[7],rpm:s[8],gear:s[9],broken:s[10],
      wheel1Omega:s[32]||0,wheel1Pressure:s[33]||0,wheel1Load:s[35]||0});
    table(input);limit();
    if(lua.lua_pcall(L,3,1,0))err();
    if(!lua.lua_istable(L,-1))throw Error('update must return an input table');
    const next={...input};
    for(let k of ['throttle','steering','brake','park','gear']){
      lua.lua_getfield(L,-1,S(k));
      if(lua.lua_isnumber(L,-1)){const v=lua.lua_tonumber(L,-1);if(Number.isFinite(v))next[k]=v}
      lua.lua_pop(L,1)
    }
    lua.lua_pop(L,1);return next
  }
}
module.exports={controller};
