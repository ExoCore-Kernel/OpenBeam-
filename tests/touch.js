const assert=require('node:assert/strict');
const {TouchInput}=require('../touch');
const t=new TouchInput();
t.press(1,'KeyW');t.slide(2,-.4);assert(t.steering<0&&t.steering>-.7);
t.slide(3,1);assert(t.steering<0);
t.press(4,'Space');assert(t.active('KeyW')&&t.active('Space'));
t.release(2);assert.equal(t.steering,0);assert(t.active('KeyW'));
t.slide(3,2);assert.equal(t.steering,1);
t.release(1);assert(!t.active('KeyW'));assert(t.active('Space'));assert.equal(t.steering,1);
t.clear();assert(!t.held.size&&t.steerId===null&&t.steering===0);
console.log('Independent throttle, steering, handbrake, release and cancellation passed')
